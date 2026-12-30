import type { SupabaseClient } from "@supabase/supabase-js"
import { z } from "zod"
import { exigirBibliotecaSinPausa } from "@/lib/datos/pausas"
import { Falla } from "@/lib/dominio/falla"
import type { Database } from "@/lib/supabase/database.types"
import { exigirConi } from "./biblioteca"
import type { DisparosDeBiblioteca } from "./disparos"
import { paraElRegistro } from "./registro"
import { aResultado, type Resultado } from "./resultado"

type Db = SupabaseClient<Database>

export interface DepsLotes {
  /** Coni's client: every function of the database checks `es_coni` again. */
  db: Db
  disparar: Pick<DisparosDeBiblioteca, "materialesDeLote">
  /** The attempt of the new runs: a fresh key, so a stopped run is never reused. */
  nuevoId: () => string
}

export const SobreLote = z.object({ loteId: z.uuid() })
export const CierreDeSubida = z.object({ loteId: z.uuid(), sinSubir: z.number().int().min(0) })

export const NO_PUDE_SEGUIR = "No pude iniciar el procesamiento. La carpeta quedó en pausa: toca Seguir en un rato."
const NADA_POR_REINTENTAR = "No queda nada por reintentar."

/** The refusals of the database, in her words. */
const NEGATIVAS: Record<string, string> = {
  lote_inexistente: "No encontré esa carpeta.",
  lote_no_pausable: "Esta carpeta ya no se puede pausar.",
  lote_no_pausado: "Esta carpeta no está en pausa.",
  lote_no_cancelable: "Esta carpeta ya no se puede cancelar.",
  lote_no_reintentable: "Esta carpeta está en pausa o cancelada. Recarga la página.",
  ya_no_se_puede_deshacer: "Ya borré esos materiales. Puedes subir la carpeta de nuevo.",
  material_repetido: "Ya subiste de nuevo parte de esa carpeta, así que no la puedo recuperar.",
}

function rechazar(que: string, loteId: string, error: { message: string }): never {
  const negativa = NEGATIVAS[error.message]
  if (negativa) throw new Falla(negativa)
  throw new Error(`No pude ${que} la carpeta ${loteId}: ${error.message}`, { cause: error })
}

/** Nothing new starts, and what is half done stops before its next paid step. */
export function pausarLote({ db }: Pick<DepsLotes, "db">, loteId: string): Promise<Resultado> {
  return aResultado("pausarLote", async () => {
    await exigirConi(db)
    const { error } = await db.rpc("pausar_lote", { p_lote: loteId })
    if (error) rechazar("pausar", loteId, error)
    return {}
  })
}

/**
 * Starts the runs of what the database just put back to work. If it cannot, the folder is paused again: one state she
 * already knows, and Seguir tries everything once more (a run that did start ends for free).
 */
async function iniciar({ db, disparar, nuevoId }: DepsLotes, loteId: string, ids: readonly string[]): Promise<void> {
  if (ids.length === 0) return
  try {
    await disparar.materialesDeLote(ids, nuevoId())
  } catch (error) {
    console.error(`No pude iniciar los materiales de la carpeta ${loteId}`, error)
    const { error: errorAlPausar } = await db.rpc("pausar_lote", { p_lote: loteId })
    // The rescue of runs that never started gives each material its reason later.
    if (errorAlPausar)
      console.error(`La carpeta ${loteId} quedó sin iniciar y sin pausa`, paraElRegistro(errorAlPausar))
    throw new Falla(NO_PUDE_SEGUIR)
  }
}

export function seguirLote(deps: DepsLotes, loteId: string): Promise<Resultado> {
  return aResultado("seguirLote", async () => {
    await exigirConi(deps.db)
    await exigirBibliotecaSinPausa(deps.db)
    const { data, error } = await deps.db.rpc("seguir_lote", { p_lote: loteId })
    if (error) rechazar("seguir", loteId, error)
    await iniciar(deps, loteId, data)
    return {}
  })
}

/** Everything that failed or stopped with a reason, in one tap. */
export function reintentarLote(deps: DepsLotes, loteId: string): Promise<Resultado> {
  return aResultado("reintentarLote", async () => {
    await exigirConi(deps.db)
    await exigirBibliotecaSinPausa(deps.db)
    const { data, error } = await deps.db.rpc("reintentar_lote", { p_lote: loteId })
    if (error) rechazar("reintentar", loteId, error)
    if (data.length === 0) throw new Falla(NADA_POR_REINTENTAR)
    await iniciar(deps, loteId, data)
    return {}
  })
}

/** What is ready stays; the rest is marked, and the maintenance deletes it a minute later. */
export function cancelarLote({ db }: Pick<DepsLotes, "db">, loteId: string): Promise<Resultado<{ borrados: number }>> {
  return aResultado("cancelarLote", async () => {
    await exigirConi(db)
    const { data, error } = await db.rpc("cancelar_lote", { p_lote: loteId })
    if (error) rechazar("cancelar", loteId, error)
    return { borrados: data }
  })
}

/** «Deshacer»: the materials come back paused, so nothing is spent until she taps Seguir. */
export function deshacerCancelacion({ db }: Pick<DepsLotes, "db">, loteId: string): Promise<Resultado> {
  return aResultado("deshacerCancelacion", async () => {
    await exigirConi(db)
    const { error } = await db.rpc("deshacer_cancelacion_de_lote", { p_lote: loteId })
    if (error) rechazar("recuperar", loteId, error)
    return {}
  })
}

/** The upload screen finished its loop: from here the folder can end. */
export function cerrarSubida(
  { db }: Pick<DepsLotes, "db">,
  { loteId, sinSubir }: z.output<typeof CierreDeSubida>,
): Promise<Resultado> {
  return aResultado("cerrarSubida", async () => {
    await exigirConi(db)
    const { error } = await db.rpc("cerrar_subida_de_lote", { p_lote: loteId, p_sin_subir: sinSubir })
    if (error) rechazar("cerrar la subida de", loteId, error)
    return {}
  })
}
