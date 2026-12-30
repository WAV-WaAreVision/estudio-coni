import { claveIdempotencia, hashTexto } from "@/lib/dominio/puertas"

/**
 * The background runs the app starts. The key makes a double tap, a retry or a second device start the work once
 * (Trigger.dev deduplicates by it with `scope: "global"`); the real implementation lives in `disparos-entorno.ts`.
 */
export interface Disparos {
  producir(piezaId: string, clave: string): Promise<void>
  /**
   * `intento`: the attempt the run is started for. The run ends without touching a piece that has moved on to another
   * one, such as a signature Coni undid. `retraso`: when to start, as Trigger.dev reads it ("10s"); the signature
   * waits out the undo window this way.
   */
  grabar(piezaId: string, clave: string, intento: number, retraso?: `${number}s`): Promise<void>
  /** `nueva`: Coni asked to record again, so an earlier take of the same text is not reused. */
  voz(piezaId: string, clave: string, nueva: boolean): Promise<void>
  /** One render of a carousel version (plan amendment 7). */
  armar(piezaId: string, clave: string): Promise<void>
}

interface FilaParaClave {
  id: string
  version: number
  intento: number
  puerta1_hash: string | null
}

/** One script round: `intento` changes when Coni asks for changes, `version` when a run left a reason on the piece. */
export function claveProducir(fila: FilaParaClave): string {
  return claveIdempotencia({
    piezaId: fila.id,
    paso: "producir",
    hash: hashTexto(`ronda:${fila.version}`),
    intento: fila.intento,
  })
}

/** One recording: the approved script (gate 1) and the attempt, which Regrabar and Reintentar bump. */
export function claveGrabar(fila: FilaParaClave): string {
  if (fila.puerta1_hash === null) {
    throw new Error(`La pieza ${fila.id} se manda a grabar sin guion aprobado.`)
  }
  return claveIdempotencia({ piezaId: fila.id, paso: "grabar", hash: fila.puerta1_hash, intento: fila.intento })
}

/**
 * One voice request: the piece and the attempt, which every "Preparar mi voz", "Grabar la voz de nuevo" and script
 * edit bumps. The voice comes before gate 1 (design 2026-10-15), so no approval is part of it.
 */
export function claveVoz(fila: FilaParaClave): string {
  return claveIdempotencia({ piezaId: fila.id, paso: "voz", hash: hashTexto("voz"), intento: fila.intento })
}

/** One render: the version (its own files) and the attempt, which Reintentar and a design change bump. */
export function claveArmar(piezaId: string, carruselId: string, intento: number): string {
  return claveIdempotencia({ piezaId, paso: "armar", hash: hashTexto(`carrusel:${carruselId}`), intento })
}

/**
 * The runs of the Biblioteca (change 29b): process a material, and the weekly engine by hand (used from batch 5).
 * Apart from `Disparos`, so the pieces' starters and their test doubles stay as they are.
 */
export interface DisparosDeBiblioteca {
  /** `intento`: Reintentar and Reprocesar each pass a new one, so a failed run is never reused. */
  material(materialId: string, intento?: string): Promise<void>
  /** The first run of a material of a folder, in the folders' own queue. */
  materialDeLote(materialId: string): Promise<void>
  /** Seguir and «Reintentar los que fallaron»: one run per material in that queue, all under one new attempt. */
  materialesDeLote(materialIds: readonly string[], intento: string): Promise<void>
  /** `intento`: the `creada_en` of the failed or stale run a retry replaces; none on a week with no run yet. */
  motor(semana: string, intento?: string): Promise<void>
  /** One attempt of one Taller round; `intento` is part of the key, so a retry is never answered with the failed run. */
  taller(rondaId: string, intento: number): Promise<void>
}

/** Ingesta's key (`lib/ingesta/disparo.ts`): ten minutes per material, plus the attempt when there is one. */
export function claveProcesarMaterial(materialId: string, intento?: string): string {
  return `procesar-material:${materialId}${intento ? `:${intento}` : ""}`
}

/**
 * "Proponer ahora": one run per week for ten minutes, plus the attempt when it retries a failed or stale run, so Trigger
 * never answers the retry with the run that failed. The engine itself answers a finished week with nothing to do.
 */
export function claveMotor(semana: string, intento?: string): string {
  return `motor:${semana}${intento ? `:${intento}` : ""}`
}

/** The Taller: one run per round and attempt. */
export function claveTaller(rondaId: string, intento: number): string {
  return `taller:${rondaId}:${intento}`
}
