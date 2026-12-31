import type { SupabaseClient } from "@supabase/supabase-js"
import type { Database } from "@/lib/supabase/database.types"

/**
 * How long a run may go without renewing its claim on a material before it counts as dead (issue 114). Every attempt
 * of `procesar-material` stamps `corrida_desde` when it takes the material and lasts at most 30 minutes, so two hours
 * only passes when Trigger.dev killed the run without `onFailure` (a hard timeout, a crash, a deploy).
 */
export const EDAD_DE_CORRIDA_MUERTA_MS = 2 * 60 * 60 * 1000

export const MOTIVO_CORRIDA_MUERTA = "El procesamiento se cortó antes de terminar. Toca Reintentar."

export interface DepsCorridasMuertas {
  /** A `service_role` client: any uploader's material can be left behind by a dead run. */
  db: SupabaseClient<Database>
  ahora: () => string
}

/**
 * Releases the materials a dead run left in `procesando`: without this Coni sees «Procesando» for ever and has no
 * button. The claim goes and a reason offers «Reintentar», as when she deletes a material mid-run. What Coni marked
 * to delete stays with the deferred deletion. Also a material a run handed to a chained run (change 5c: no
 * `corrida_id`, `corrida_desde` the time of the hand-off) that never started: its trigger expires after an hour, well
 * before this. A material with neither (never taken, or stopped by the month's limit) is left alone.
 */
export async function rescatarCorridasMuertas(deps: DepsCorridasMuertas): Promise<{ materiales: string[] }> {
  const corte = new Date(Date.parse(deps.ahora()) - EDAD_DE_CORRIDA_MUERTA_MS).toISOString()
  const { data, error } = await deps.db
    .from("materiales")
    .update({ motivo_fallo: MOTIVO_CORRIDA_MUERTA, corrida_id: null, corrida_desde: null })
    .eq("estado", "procesando")
    .lt("corrida_desde", corte)
    .is("borrar_desde", null)
    .select("id")
  if (error) throw new Error(`No pude rescatar los materiales de corridas muertas: ${error.message}`, { cause: error })
  return { materiales: data.map((fila) => fila.id) }
}

/** A confirmed material nobody took for a day: its run never reached the queue, or was lost there (8a-1). */
export const EDAD_SIN_CORRIDA_MS = 24 * 60 * 60 * 1000

/** However busy the queue of the folders is, what waited this long was lost. */
export const EDAD_PERDIDA_EN_FILA_MS = 72 * 60 * 60 * 1000

export const MOTIVO_SIN_CORRIDA = "No alcanzó a empezar. Toca Reintentar."

/**
 * Offers «Reintentar» for what the sweep of abandoned uploads no longer deletes. A big folder can keep its last
 * materials in the queue for more than a day: while any folder paid something in that time, the open ones wait, up to three days. If the lost run does start later, it
 * takes the material once and clears the reason: two runs never work on it together.
 */
export async function rescatarSinCorrida(deps: DepsCorridasMuertas): Promise<{ materiales: string[] }> {
  const corte = new Date(Date.parse(deps.ahora()) - EDAD_SIN_CORRIDA_MS).toISOString()
  const perdido = new Date(Date.parse(deps.ahora()) - EDAD_PERDIDA_EN_FILA_MS).toISOString()
  const enFila = await carpetasEnFila(deps.db, corte)
  const consulta = deps.db
    .from("materiales")
    .update({ motivo_fallo: MOTIVO_SIN_CORRIDA })
    .eq("estado", "procesando")
    .not("confirmado_en", "is", null)
    .is("corrida_id", null)
    .is("corrida_desde", null)
    .is("motivo_fallo", null)
    .is("borrar_desde", null)
    .lt("en_cola_desde", corte)
  const { data, error } = await (enFila.length === 0
    ? consulta
    : consulta.or(
        // What she reprocesses goes by the general queue.
        `lote_id.is.null,lote_id.not.in.(${enFila.join(",")}),reprocesado_en.not.is.null,en_cola_desde.lt."${perdido}"`,
      )
  ).select("id")
  if (error) throw new Error(`No pude rescatar los materiales sin corrida: ${error.message}`, { cause: error })
  return { materiales: data.map((fila) => fila.id) }
}

/** The open folders, while their queue moves: some folder paid a step after `corte`. */
async function carpetasEnFila(db: SupabaseClient<Database>, corte: string): Promise<string[]> {
  const { data: pagos, error } = await db
    .from("gastos")
    .select("id")
    .not("lote_id", "is", null)
    .gte("creado_en", corte)
    .limit(1)
  if (error) throw new Error(`No pude revisar la fila de las carpetas: ${error.message}`, { cause: error })
  if (pagos.length === 0) return []
  const { data: abiertas, error: errorDeCarpetas } = await db
    .from("lotes")
    .select("id")
    .is("terminado_en", null)
    .is("cancelado_en", null)
  if (errorDeCarpetas)
    throw new Error(`No pude leer las carpetas abiertas: ${errorDeCarpetas.message}`, { cause: errorDeCarpetas })
  return abiertas.map(({ id }) => id)
}
