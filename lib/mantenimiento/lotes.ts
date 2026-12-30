import type { SupabaseClient } from "@supabase/supabase-js"
import type { Notificador } from "@/lib/proveedores/avisos"
import type { Database } from "@/lib/supabase/database.types"

export const TEXTO_DEL_FRENO =
  "Dejé una carpeta en pausa porque ya costó más de lo estimado. Ábrela en tu Biblioteca y decide si sigo."

interface DepsLotesDeMantenimiento {
  /** A `service_role` client. */
  db: SupabaseClient<Database>
  avisos: Notificador
}

/**
 * Every ten minutes: closes the uploads of closed tabs, ends the folders their last run could not, and tells Coni about
 * each brake. The only sender of that notice: its key holds the pause's time, so each pause is told once.
 */
export async function atenderLotes({
  db,
  avisos,
}: DepsLotesDeMantenimiento): Promise<{ terminados: number; frenados: number }> {
  const { data: terminados, error } = await db.rpc("mantener_lotes")
  if (error) throw new Error(`No pude revisar las carpetas: ${error.message}`, { cause: error })
  const { data: frenados, error: errorDeFrenados } = await db
    .from("lotes")
    .select("id, pausado_en")
    .eq("motivo_pausa", "desvio")
  if (errorDeFrenados)
    throw new Error(`No pude leer las carpetas en pausa: ${errorDeFrenados.message}`, { cause: errorDeFrenados })
  for (const { id, pausado_en } of frenados) {
    await avisos.aConi(TEXTO_DEL_FRENO, true, { tipo: "lote_en_pausa", clave: `lote-desvio:${id}:${pausado_en}` })
  }
  return { terminados, frenados: frenados.length }
}
