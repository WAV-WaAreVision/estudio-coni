import { FallaDeConfiguracion } from "@/lib/dominio/falla"
import { PausaDeProveedor } from "@/lib/dominio/pausas"
import { cobroDeFalla, RechazoDeClaude, RespuestaCortada } from "@/lib/proveedores/anthropic"
import { RespuestaInservibleDeGemini } from "@/lib/proveedores/gemini"

/**
 * What the task's `catchError` hook answers to Trigger.dev. A configuration problem, a provider pause (payment, quota
 * or key), a refusal from Claude and an answer cut at `max_tokens` will not fix themselves between attempts (and each
 * attempt costs money), so they fail the run at once; every other error keeps the retry policy of the config.
 * The hook must return this: a throw inside `catchError` is reported as an internal error and may still be retried.
 */
export function decisionDeReintento(error: unknown): { skipRetrying: true } | undefined {
  const definitivo =
    error instanceof FallaDeConfiguracion ||
    error instanceof PausaDeProveedor ||
    error instanceof RechazoDeClaude ||
    error instanceof RespuestaCortada
  return definitivo ? { skipRetrying: true } : undefined
}

/**
 * The shared decision, plus any failure a provider billed (Claude's answer that breaks the schema, Gemini's answer that
 * cannot be used, change 5c): asking again would pay again for what is most likely the same answer, and the work can
 * be retried by hand. For the tasks whose retry repeats a paid call.
 */
export function decisionSinRepetirCobro(error: unknown): { skipRetrying: true } | undefined {
  const cobrada = cobroDeFalla(error) !== null || error instanceof RespuestaInservibleDeGemini
  return decisionDeReintento(error) ?? (cobrada ? { skipRetrying: true } : undefined)
}
