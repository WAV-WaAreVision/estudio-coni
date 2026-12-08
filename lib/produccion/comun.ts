import type { SupabaseClient } from "@supabase/supabase-js"
import {
  actualizarPieza,
  confirmarGasto,
  type FilaDePieza,
  liberarGasto,
  reservarGastoFirmado,
} from "@/lib/datos/repositorio"
import { aCuatroDecimales } from "@/lib/dominio/estimados"
import { costoDeFallaDeClaude, quizaCobrada } from "@/lib/proveedores/anthropic"
import type { Database } from "@/lib/supabase/database.types"

// The estimates live in a pure module so client screens can price their buttons; the runs keep importing them here.
export {
  aCuatroDecimales,
  ESTIMADO_ACORTAR_CLAUDE_USD,
  ESTIMADO_CARRUSEL_CLAUDE_USD,
  ESTIMADO_GUION_CLAUDE_USD,
  ESTIMADO_POR_GUION_USD,
  estimarCostoVoz,
  MINIMO_USD,
} from "@/lib/dominio/estimados"

/** A plain Error: Trigger.dev retries the run, which reads the piece again and finds what changed. */
export function piezaCambio(): Error {
  return new Error("La pieza cambió mientras se producía.")
}

/** Writes only the explanation: the piece stays where it is and Coni reads why nothing happened. */
export async function explicar(
  deps: { db: SupabaseClient<Database> },
  fila: FilaDePieza,
  explicacion: string,
): Promise<void> {
  const guardada = await actualizarPieza(deps.db, fila.id, fila.version, { version: fila.version + 1, explicacion })
  if (!guardada) throw piezaCambio()
}

/**
 * What the calls of a round have cost so far: the round adds each answer as it comes, so a failure half way still knows
 * what was paid before it.
 */
export interface Gastado {
  usd: number
}

/**
 * What a failed round cost: what it paid before the failure plus the bill behind it. A call that timed out may have
 * been billed with no answer to prove it, so the round is counted at no less than its estimate (conservative).
 */
export function cobroDeRondaFallida(error: unknown, ronda: { gastadoUsd: number; estimadoUsd: number }): number {
  const cobrado = ronda.gastadoUsd + costoDeFallaDeClaude(error)
  return quizaCobrada(error) ? Math.max(cobrado, ronda.estimadoUsd) : cobrado
}

/**
 * Confirms what Claude billed for a failed round on a key of its own (`<clave>:falla:<uuid>`), so the month's limit
 * counts it while the round's own key says what comes next: released after a refusal («do not ask again»), and
 * released with `sin_cobro` after any other failure (`soltarParaReintentar`), billed or not. Reserved as signed work:
 * the money is already spent, the limit cannot stop it. A failure writing it is logged and never masks the one that
 * brought us here. Says whether the bill is counted (or there was none): when it is not, the caller leaves the round's
 * key reserved, so the sweep counts it.
 */
export async function confirmarCobroDeFalla(
  db: SupabaseClient<Database>,
  entrada: { piezaId: string; paso: string; clave: string; usd: number; ahora: string },
): Promise<boolean> {
  const usd = aCuatroDecimales(entrada.usd)
  if (usd <= 0) return true
  const clave = `${entrada.clave}:falla:${crypto.randomUUID()}`
  try {
    await reservarGastoFirmado(db, {
      piezaId: entrada.piezaId,
      proveedor: "anthropic",
      paso: entrada.paso,
      estimadoUsd: usd,
      clave,
      ahora: entrada.ahora,
    })
    await confirmarGasto(db, clave, usd)
    return true
  } catch (cierre) {
    console.error(
      `No pude confirmar lo que Claude cobró por la falla de ${entrada.clave} (US$ ${usd.toFixed(4)}): ${cierre instanceof Error ? cierre.message : String(cierre)}. Revísalo en la tabla gastos.`,
    )
    return false
  }
}

/**
 * Releases a round's key after any failure that was not a refusal. Whatever Claude billed is already confirmed on a key
 * of its own (none when she never answered), so the key itself charged nothing (`sin_cobro`): the sweep leaves it alone
 * instead of confirming its estimate, and the next attempt reopens it (`reabrir`) and asks Claude again. A refusal is
 * released without `sin_cobro` and never reopens. A run that dies before its catch leaves the key reserved: the sweep
 * confirms its estimate when the step is over, or releases it with `sin_cobro` after a day so the next run asks again.
 * `liberar_gasto` does not check who holds the key: this relies on one run at a time per task (`queue: {
 * concurrencyLimit: 1 }` of producir-pieza and armar-carrusel), so no other run of the round can be holding it. A
 * failure releasing it is logged and never masks the one that brought us here.
 */
export async function soltarParaReintentar(db: SupabaseClient<Database>, clave: string): Promise<void> {
  try {
    await liberarGasto(db, clave, { sinCobro: true })
  } catch (cierre) {
    console.error(
      `No pude liberar el gasto ${clave} tras una falla que no fue un rechazo: ${cierre instanceof Error ? cierre.message : String(cierre)}. Revísalo en la tabla gastos.`,
    )
  }
}
