import type { SupabaseClient } from "@supabase/supabase-js"
import { type Momento, momentosDe } from "@/lib/dominio/escuchar"
import type { AfirmacionDeRespaldo, Respaldo } from "@/lib/dominio/respaldo"
import type { Database } from "@/lib/supabase/database.types"

type Db = SupabaseClient<Database>

/**
 * Change 5d-1: where each claim of a frozen backing is said, through Coni's session. Only the location and the
 * material are read now; the author stays the backing's, the one she signs. A claim deleted since has no row.
 */
export async function momentosDelRespaldo(
  db: Db,
  afirmaciones: readonly Pick<AfirmacionDeRespaldo, "id" | "autor">[],
): Promise<Momento[]> {
  if (afirmaciones.length === 0) return []
  const { data, error } = await db
    .from("afirmaciones")
    .select("id, ubicacion, materiales ( id, tipo, origen_url, archivo_clave, borrar_desde )")
    .in(
      "id",
      afirmaciones.map((afirmacion) => afirmacion.id),
    )
  if (error) {
    throw new Error(`No pude leer dónde se dice cada afirmación del respaldo: ${error.message}`, { cause: error })
  }
  return momentosDe(
    afirmaciones,
    data.map((fila) => ({ id: fila.id, ubicacion: fila.ubicacion, material: fila.materiales })),
  )
}

/** Gate 1 opens even when this read fails: the failure is logged and the block is not shown. */
export async function leerMomentosParaLaPuerta(db: Db, respaldo: Respaldo | null): Promise<Momento[]> {
  if (respaldo === null) return []
  try {
    return await momentosDelRespaldo(db, respaldo.afirmaciones)
  } catch (error) {
    console.error("No pude leer los momentos del respaldo para la puerta 1", error)
    return []
  }
}
