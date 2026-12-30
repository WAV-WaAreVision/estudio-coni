import type { SupabaseClient } from "@supabase/supabase-js"
import type { Database } from "@/lib/supabase/database.types"

type Db = SupabaseClient<Database>

/** The folder is paused (by Coni or by the brake): the run stops before paying anything more. Not an error. */
export class LoteDetenido extends Error {
  constructor() {
    super("La carpeta de este material está en pausa.")
    this.name = "LoteDetenido"
  }
}

function fallo(que: string, error: { message: string }): Error {
  return new Error(`No pude ${que} de una carpeta: ${error.message}`, { cause: error })
}

/** Whether the material's folder lets it go on. Asking also applies the brake: over the ceiling, it pauses. */
export async function loteEnMarcha(db: Db, materialId: string): Promise<boolean> {
  const { data, error } = await db.rpc("revisar_lote", { p_material: materialId })
  if (error) throw fallo("revisar un material", error)
  // «cancelado» too: its materials are marked, and whoever asks looks at the mark first.
  return data === "sigue"
}

/**
 * Releases the claim of a run that met the pause. False when Coni tapped Seguir meanwhile: the material is free and
 * without a reason, and somebody has to start it again.
 */
export async function soltarDeLote(db: Db, materialId: string, corrida: string): Promise<boolean> {
  const { data, error } = await db.rpc("soltar_material_de_lote", { p_material: materialId, p_corrida: corrida })
  if (error) throw fallo("soltar un material", error)
  return data !== "sigue"
}

/** Ends the folder when this was its last material. The maintenance asks again, so a run that died here loses nothing. */
export async function terminarLote(db: Db, loteId: string): Promise<void> {
  const { error } = await db.rpc("terminar_lote", { p_lote: loteId })
  if (error) throw fallo("revisar el final", error)
}
