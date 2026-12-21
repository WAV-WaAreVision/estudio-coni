import { MAXIMO_DEL_GUION } from "@/lib/dominio/revision"

/** `gastos.estimado_usd` must be positive, so a (hypothetical) empty estimate still reserves the minimum. */
export const MINIMO_USD = 0.0001

/** The precision of `gastos.estimado_usd` and `real_usd`. */
export function aCuatroDecimales(usd: number): number {
  return Math.round(usd * 10_000) / 10_000
}

/**
 * ASSUMPTION, to be replaced with the rate of Coni's plan: US$ 0.30 per 1,000 characters, the overage price of
 * ElevenLabs' Creator plan for Multilingual v2 at the time of writing. The API does not return a cost; the
 * confirmed amount is this same estimate until the plan reads the `character-cost` header.
 */
const USD_POR_CARACTER_ELEVENLABS = 0.0003

/** `gastos.estimado_usd` must be positive, so a (hypothetical) empty text still reserves the minimum. */
export function estimarCostoVoz(texto: string): number {
  return Math.max(MINIMO_USD, aCuatroDecimales(texto.length * USD_POR_CARACTER_ELEVENLABS))
}

/** What writing and reviewing one script reserves with Claude; the real cost is confirmed afterwards. */
export const ESTIMADO_GUION_CLAUDE_USD = 0.5
/** What writing and reviewing one carousel reserves with Claude (no voice); the real cost is confirmed afterwards. */
export const ESTIMADO_CARRUSEL_CLAUDE_USD = 0.5
/** What one automatic shortening of a carousel's slides reserves with Claude (plan 2026-10-27, amendment 3). */
export const ESTIMADO_ACORTAR_CLAUDE_USD = 0.2

/**
 * The most one script can hold against the limit: Claude's draft and review, then her voice of the longest script
 * allowed. The batch on Ideas checks the month with it before starting anything (decision 23, amendment A2).
 */
export const ESTIMADO_POR_GUION_USD = aCuatroDecimales(
  ESTIMADO_GUION_CLAUDE_USD + estimarCostoVoz("x".repeat(MAXIMO_DEL_GUION)),
)

/**
 * What Claude's review of a script she edited reserves (`revisar` in lib/acciones/guion.ts): one short call with the
 * guide cached; the real cost is confirmed afterwards.
 */
export const ESTIMADO_REVISION_USD = 0.1

/**
 * What Claude's proposal of pillar and alerts for her own idea reserves (lib/acciones/ideas.ts): classifying a hook
 * with the guide cached is a few thousand tokens; the real cost is confirmed afterwards.
 */
export const ESTIMADO_CLASIFICAR_USD = 0.1

/**
 * One round of the Taller (change 21a): one Opus call that writes 4 to 6 options. Provisional: staging has no Claude
 * key, so it is set from the first production rounds (real cost in `gastos` where paso = 'taller', plus 50%).
 */
export const ESTIMADO_COMBINAR_USD = 0.3

/**
 * What one search reserves with Voyage (change 1-A): the query's embedding plus a rerank of 50 claims, about 3,500
 * tokens of rerank-3 (US$ 0.0002). The real cost is confirmed afterwards.
 */
export const ESTIMADO_BUSQUEDA_USD = 0.0003
