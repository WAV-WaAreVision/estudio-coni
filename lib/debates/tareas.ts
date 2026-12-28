import type { SupabaseClient } from "@supabase/supabase-js"
import { PARES_POR_NOCHE } from "@/lib/dominio/debates"
import type { InformeDeDebates } from "@/lib/dominio/informe-de-debates"
import { falloDeBase, redondear } from "@/lib/ingesta/gasto-material"
import type { Database } from "@/lib/supabase/database.types"
import { leerInforme } from "./informe"
import { type DepsDebates, leerPendientes, prepararLotes, type ResultadoDeRevision, revisarLotes } from "./revisar"

export const TOPE_DE_LA_PRUEBA_USD = 1.5
export const TOPE_MAXIMO_USD = 3

export interface InformeDePrueba {
  /** What this run did; all zero when nothing was pending. */
  corrida: ResultadoDeRevision
  /** Everything saved so far, from this run or an earlier one. */
  informe: InformeDeDebates
}

/**
 * `probar-debates`: reviews the pending pairs (all of them without `limite`) and reports what is saved. It pays nothing
 * when the estimate of every batch together is over the cap, and nothing when no pair is pending.
 */
export async function probarDebates(
  deps: DepsDebates,
  entrada: { limite?: number | undefined; topeUsd: number },
): Promise<InformeDePrueba> {
  const lotes = await prepararLotes(deps.db, await leerPendientes(deps.db, entrada.limite ?? null))
  const estimado = lotes.reduce((suma, lote) => suma + lote.estimadoUsd, 0)
  if (estimado > entrada.topeUsd) {
    throw new Error(
      `El estimado (US$ ${redondear(estimado)}) supera el tope de US$ ${entrada.topeUsd}. No se pagó nada.`,
    )
  }
  const corrida = await revisarLotes(deps, lotes, entrada.topeUsd)
  return { corrida: { ...corrida, costoUsd: redondear(corrida.costoUsd) }, informe: await leerInforme(deps.db) }
}

/** The nightly step: the closest pending pairs, with no cap of its own besides the month's limit. */
export async function revisarDebatesDeLaNoche(deps: DepsDebates): Promise<ResultadoDeRevision> {
  const lotes = await prepararLotes(deps.db, await leerPendientes(deps.db, PARES_POR_NOCHE))
  const resultado = await revisarLotes(deps, lotes, null)
  return { ...resultado, costoUsd: redondear(resultado.costoUsd) }
}

/**
 * `borrar-pares-de-debate`: the pairs reviewed since `desde`, gone. They become pending again. Change 2b must keep the
 * ones Coni decided on.
 */
export async function borrarParesDeDebate(
  deps: { db: SupabaseClient<Database> },
  { desde }: { desde: string },
): Promise<{ borrados: number }> {
  const { count, error } = await deps.db.from("debate_pares").delete({ count: "exact" }).gte("revisado_en", desde)
  if (error) throw falloDeBase("No pude borrar las comparaciones", error)
  return { borrados: count ?? 0 }
}
