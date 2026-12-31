import { esperaASuCarpeta, sePuedeReintentar } from "@/lib/dominio/biblioteca/estado"

export const RUTA_DE_CARPETAS = "/biblioteca/carpetas"
export const rutaDeCarpeta = (id: string): string => `${RUTA_DE_CARPETAS}/${id}`

export interface FechasDeLote {
  subida_cerrada_en: string | null
  pausado_en: string | null
  cancelado_en: string | null
  terminado_en: string | null
}

export type EstadoDeLote = "cancelado" | "pausado" | "terminado" | "subiendo" | "procesando"
export type MotivoDePausaDeLote = "coni" | "desvio"

export function estadoDeLote(lote: FechasDeLote): EstadoDeLote {
  if (lote.cancelado_en !== null) return "cancelado"
  if (lote.pausado_en !== null) return "pausado"
  if (lote.terminado_en !== null) return "terminado"
  return lote.subida_cerrada_en === null ? "subiendo" : "procesando"
}

/** Neither paused nor over: something may still change on its own. */
export const estaEnMarcha = (estado: EstadoDeLote): boolean => estado === "subiendo" || estado === "procesando"

export interface AvanceDeMaterial {
  estado: string
  motivo_fallo: string | null
  /** When a run took it, or handed it to the next one: null while it waits in the queue. */
  corrida_desde: string | null
}

export interface Avance {
  listos: number
  enProceso: number
  enEspera: number
  /** Failed, or stopped with a reason that is not the folder's pause: what «Reintentar» takes. */
  conProblemas: number
  total: number
}

export function tieneProblema(material: AvanceDeMaterial): boolean {
  return sePuedeReintentar(material)
}

export function contarAvance(materiales: readonly AvanceDeMaterial[]): Avance {
  const avance: Avance = { listos: 0, enProceso: 0, enEspera: 0, conProblemas: 0, total: materiales.length }
  for (const material of materiales) {
    if (material.estado === "listo") avance.listos++
    else if (tieneProblema(material)) avance.conProblemas++
    else if (material.corrida_desde !== null && !esperaASuCarpeta(material)) avance.enProceso++
    else avance.enEspera++
  }
  return avance
}

/** How many are in a step that a pause lets end: what she reprocesses goes on whatever the folder does. */
export const contarPorTerminar = (materiales: readonly (AvanceDeMaterial & { reprocesado_en: string | null })[]) =>
  contarAvance(materiales.filter(({ reprocesado_en }) => reprocesado_en === null)).enProceso

/** How many «Cancelar» would delete: a ready one stays, and so does one she is reprocessing. */
export const contarPorBorrar = (materiales: readonly { estado: string; reprocesado_en: string | null }[]): number =>
  materiales.filter(({ estado, reprocesado_en }) => estado !== "listo" && reprocesado_en === null).length

export interface AccionesDeLote {
  pausar: boolean
  seguir: boolean
  cancelar: boolean
  reintentar: boolean
}

/** What the database would accept in each state, so no button is drawn to be refused. */
export function accionesDeLote(estado: EstadoDeLote, conProblemas: number): AccionesDeLote {
  const enMarcha = estaEnMarcha(estado)
  return {
    pausar: enMarcha,
    seguir: estado === "pausado",
    cancelar: enMarcha || estado === "pausado",
    reintentar: conProblemas > 0 && (enMarcha || estado === "terminado"),
  }
}

/** Where the brake asks again after «Seguir»: the same sum as `seguir_lote`. */
export const siguienteTope = (gastado: number, max: number): number => gastado + Math.max(max * 0.2, 1)
