import type { Contexto } from "@/lib/ingesta/gasto-material"

/** The `maxDuration` of `procesar-material`: past it the run is TIMED_OUT, which Trigger.dev never retries. */
export const DURACION_DE_CORRIDA_MS = 1800 * 1000

// What the end of a run needs after its last paid step: embeddings, topics and the database writes.
const MARGEN_FINAL_MS = 5 * 60 * 1000

/**
 * The longest one Claude call can take: the 120 s timeout of the real client, twice (the SDK retries once), plus a
 * minute for the schema repair and the store.
 */
export const LLAMADA_A_CLAUDE_MS = 5 * 60 * 1000

/** Hearing a file: taking its sound out, and the 15 minutes the real client waits for the transcription. */
export const TRANSCRIPCION_MS = 20 * 60 * 1000

/** Reading a video's screen: taking its frames out, comparing them, and at least one group of them read. */
export const PANTALLA_DE_VIDEO_MS = 20 * 60 * 1000

/** The run handed the material to a new one (change 5c); what it paid stays in the store for that run to reuse. */
export class SigueEnOtraCorrida extends Error {
  constructor() {
    super("El material sigue en otra corrida.")
    this.name = "SigueEnOtraCorrida"
  }
}

/**
 * Throws `SigueEnOtraCorrida` when a step that may take up to `pasoMs` could end past the run's useful time, counted
 * from when this run took the material. A fresh run always fits one step (no step bound exceeds 25 minutes), so the
 * chain always moves forward.
 */
export function exigirTiempo(ctx: Contexto, pasoMs: number): void {
  const ahora = Date.parse(ctx.deps.ahora())
  const desde = Date.parse(ctx.material.corrida_desde ?? ctx.deps.ahora())
  if (ahora - desde + pasoMs > DURACION_DE_CORRIDA_MS - MARGEN_FINAL_MS) throw new SigueEnOtraCorrida()
}
