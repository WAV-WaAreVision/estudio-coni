import type { SupabaseClient } from "@supabase/supabase-js"
import type {
  ColeccionBreve,
  DetalleDeColeccion,
  EstadoDeGuardado,
  IdeaGuardada,
  ResumenDeColeccion,
} from "@/lib/dominio/colecciones"
import type { Database } from "@/lib/supabase/database.types"

type Db = SupabaseClient<Database>

// Every embed below is a left join on purpose: a saved idea can lose its author later (confirmar_voz with rol
// 'publico' sets autor_id null), and an inner join on autores would silently drop it from the collection.

/** Newest change first. The count leaves out ideas whose material is on its way out (deferred deletion). */
export async function listarColecciones(db: Db): Promise<ResumenDeColeccion[]> {
  const { data, error } = await db
    .from("colecciones")
    .select("id, nombre, actualizada_en, coleccion_afirmaciones ( afirmaciones ( materiales ( borrar_desde ) ) )")
    .order("actualizada_en", { ascending: false })
    .order("id")
  if (error) throw new Error(`No pude leer las colecciones: ${error.message}`, { cause: error })
  return data.map((c) => ({
    id: c.id,
    nombre: c.nombre,
    actualizadaEn: c.actualizada_en,
    ideas: c.coleccion_afirmaciones.filter((g) => g.afirmaciones.materiales.borrar_desde === null).length,
  }))
}

/** For the picker in Buscar: id and name only, in the list's order, so it does not read every saved idea to count. */
export async function listarColeccionesBreves(db: Db): Promise<ColeccionBreve[]> {
  const { data, error } = await db
    .from("colecciones")
    .select("id, nombre")
    .order("actualizada_en", { ascending: false })
    .order("id")
  if (error) throw new Error(`No pude leer los nombres de las colecciones: ${error.message}`, { cause: error })
  return data
}

/** One collection with its ideas newest first, or null when it is not hers or no longer exists. */
export async function leerColeccion(db: Db, id: string): Promise<DetalleDeColeccion | null> {
  const { data, error } = await db
    .from("colecciones")
    .select(
      "id, nombre, actualizada_en, coleccion_afirmaciones ( afirmacion_id, agregada_en, puente:temas ( id, nombre, fusionado_en ), afirmaciones ( texto, material_id, tema_id, excluida, materiales ( titulo, borrar_desde ), autores ( nombre, borrar_desde ), temas ( nombre ) ) )",
    )
    .eq("id", id)
    .maybeSingle()
  if (error) throw new Error(`No pude leer la colección ${id}: ${error.message}`, { cause: error })
  if (!data) return null
  const ganadores = await leerGanadores(
    db,
    data.coleccion_afirmaciones.flatMap((g) => (g.puente?.fusionado_en ? [g.puente.fusionado_en] : [])),
  )
  const ideas: IdeaGuardada[] = data.coleccion_afirmaciones
    .filter((g) => g.afirmaciones.materiales.borrar_desde === null)
    .map((g) => {
      const { afirmaciones: a, puente } = g
      return {
        afirmacionId: g.afirmacion_id,
        texto: a.texto,
        materialId: a.material_id,
        materialTitulo: a.materiales.titulo,
        autorNombre: a.autores && a.autores.borrar_desde === null ? a.autores.nombre : null,
        temaId: a.tema_id,
        temaNombre: a.temas ? a.temas.nombre : null,
        temaPuente: puente ? puenteVigente(puente, ganadores) : null,
        oculta: a.excluida,
        agregadaEn: g.agregada_en,
      }
    })
    .sort((a, b) => b.agregadaEn.localeCompare(a.agregadaEn) || porId(a.afirmacionId, b.afirmacionId))
  return { id: data.id, nombre: data.nombre, actualizadaEn: data.actualizada_en, ideas }
}

/** The order Postgres gives uuids, so a tie reads the same every time. */
function porId(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0
}

/**
 * A merged bridge stands for its winner (fusionar_par_de_temas keeps chains one level deep). Its name comes from a
 * second read: PostgREST embeds the self reference temas.fusionado_en as the one-to-many side.
 */
async function leerGanadores(db: Db, ids: readonly string[]): Promise<Map<string, ColeccionBreve>> {
  if (ids.length === 0) return new Map()
  const { data, error } = await db
    .from("temas")
    .select("id, nombre")
    .in("id", [...new Set(ids)])
  if (error) throw new Error(`No pude leer los temas que absorbieron un puente: ${error.message}`, { cause: error })
  return new Map(data.map((t) => [t.id, { id: t.id, nombre: t.nombre }]))
}

function puenteVigente(
  puente: { id: string; nombre: string; fusionado_en: string | null },
  ganadores: ReadonlyMap<string, ColeccionBreve>,
): ColeccionBreve {
  if (puente.fusionado_en === null) return { id: puente.id, nombre: puente.nombre }
  return ganadores.get(puente.fusionado_en) ?? { id: puente.fusionado_en, nombre: puente.nombre }
}

/**
 * For the cards of a search: whose author is confirmed (only those can be saved) and where each is already saved.
 * The caller passes only live claims (material not on its way out).
 */
export async function leerEstadoDeGuardado(db: Db, ids: readonly string[]): Promise<Map<string, EstadoDeGuardado>> {
  if (ids.length === 0) return new Map()
  const [autores, guardadas] = await Promise.all([
    db
      .from("afirmaciones")
      .select("id, autor_id")
      .in("id", [...ids]),
    db
      .from("coleccion_afirmaciones")
      .select("afirmacion_id, colecciones ( id, nombre )")
      .in("afirmacion_id", [...ids]),
  ])
  if (autores.error)
    throw new Error(`No pude leer los autores de las ideas: ${autores.error.message}`, { cause: autores.error })
  if (guardadas.error)
    throw new Error(`No pude leer dónde están guardadas las ideas: ${guardadas.error.message}`, {
      cause: guardadas.error,
    })
  const estado = new Map<string, EstadoDeGuardado>(
    autores.data.map((f) => [f.id, { autorConfirmado: f.autor_id !== null, guardadaEn: [] as ColeccionBreve[] }]),
  )
  for (const g of guardadas.data)
    estado.get(g.afirmacion_id)?.guardadaEn.push({ id: g.colecciones.id, nombre: g.colecciones.nombre })
  for (const { guardadaEn } of estado.values()) guardadaEn.sort((a, b) => a.nombre.localeCompare(b.nombre, "es"))
  return estado
}
