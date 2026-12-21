import type { SupabaseClient } from "@supabase/supabase-js"
import type { AnotarBorrado } from "@/lib/datos-personales/borrados"
import { REGLAS_DE_BORRADO } from "@/lib/datos-personales/reglas"
import type { Database } from "@/lib/supabase/database.types"

export interface DepsBusquedas {
  /** A `service_role` client: Coni's role cannot delete her log. */
  db: SupabaseClient<Database>
  ahora: () => string
  anotarBorrado: AnotarBorrado
}

const MS_POR_DIA = 86_400_000

/**
 * Change 1-A, decision 4: what Coni searched and opened is kept 12 months (results and events go with their search).
 * A cached phrase unused for as long goes too. One register entry counts both.
 */
export async function borrarBusquedasViejas(deps: DepsBusquedas): Promise<{ busquedas: number; terminos: number }> {
  const corte = new Date(Date.parse(deps.ahora()) - REGLAS_DE_BORRADO.busquedas * MS_POR_DIA).toISOString()
  const viejas = await deps.db.from("busquedas").delete({ count: "exact" }).lt("creada_en", corte)
  if (viejas.error) {
    throw new Error(`No pude borrar las búsquedas viejas: ${viejas.error.message}`, { cause: viejas.error })
  }
  const terminos = await deps.db.from("busqueda_terminos").delete({ count: "exact" }).lt("usado_en", corte)
  if (terminos.error) {
    throw new Error(`No pude borrar las frases guardadas viejas: ${terminos.error.message}`, { cause: terminos.error })
  }
  const resultado = { busquedas: viejas.count ?? 0, terminos: terminos.count ?? 0 }
  const total = resultado.busquedas + resultado.terminos
  if (total > 0) await deps.anotarBorrado("busquedas", total)
  return resultado
}
