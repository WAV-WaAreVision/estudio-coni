import type { SupabaseClient } from "@supabase/supabase-js"
import { z } from "zod"
import { type ColeccionBreve, NombreDeColeccion, TEXTOS_DE_COLECCIONES as T } from "@/lib/dominio/colecciones"
import { Falla } from "@/lib/dominio/falla"
import type { Database } from "@/lib/supabase/database.types"
import { exigirConi } from "./biblioteca"
import { aResultado, type Resultado } from "./resultado"

type Db = SupabaseClient<Database>

const REPETIDA = "23505"

const Id = z.uuid()

export const AgregarAColeccion = z
  .object({
    coleccionId: Id.optional(),
    nombreNuevo: NombreDeColeccion.optional(),
    afirmacionId: Id,
    temaPuenteId: Id.nullable().optional(),
    busquedaId: Id.nullable().optional(),
  })
  .refine((e) => (e.coleccionId === undefined) !== (e.nombreNuevo === undefined))
export const QuitarDeColeccion = z.object({ coleccionId: Id, afirmacionId: Id })
export const RenombrarColeccion = z.object({ coleccionId: Id, nombre: NombreDeColeccion })
export const BorrarColeccion = z.object({ coleccionId: Id })

/**
 * Parsed again here, before any read or write: the stored name must be the one the app trims (JavaScript also trims
 * tabs, newlines and no-break spaces; the unique index's `btrim` only spaces) and measures in characters.
 */
function leer<E extends z.ZodType>(esquema: E, entrada: z.input<E>): z.output<E> {
  return esquema.parse(entrada)
}

async function leerColeccionBreve(db: Db, id: string): Promise<ColeccionBreve> {
  const { data, error } = await db.from("colecciones").select("id, nombre").eq("id", id).maybeSingle()
  if (error) throw new Error(`No pude leer la colección ${id}: ${error.message}`, { cause: error })
  if (!data) {
    console.error("No encontré la colección donde guardar", { coleccionId: id })
    throw new Falla(T.noSePudoGuardar)
  }
  return data
}

async function crearColeccion(db: Db, nombre: string): Promise<ColeccionBreve> {
  const { data, error } = await db.from("colecciones").insert({ nombre }).select("id, nombre").single()
  if (error?.code === REPETIDA) throw new Falla(T.nombreRepetido)
  if (error) throw new Error(`No pude crear la colección: ${error.message}`, { cause: error })
  return data
}

/** A new collection whose first idea did not go in is taken back, so she is not left with an empty one. */
async function deshacerColeccionNueva(db: Db, id: string): Promise<void> {
  const { error } = await db.from("colecciones").delete().eq("id", id)
  if (error) console.error("No pude deshacer la colección nueva", { coleccionId: id, codigo: error.code })
}

/** Search analytics only: the save stands even when this fails, and the log never carries the phrase. */
async function anotarGuardado(db: Db, busquedaId: string, afirmacionId: string): Promise<void> {
  const { error } = await db
    .from("busqueda_eventos")
    .insert({ busqueda_id: busquedaId, afirmacion_id: afirmacionId, tipo: "guardado" })
  if (error)
    console.error("No pude anotar que guardaste un resultado", { busquedaId, afirmacionId, codigo: error.code })
}

export function agregarAColeccion(
  deps: { db: Db },
  entrada: z.input<typeof AgregarAColeccion>,
): Promise<Resultado<{ coleccion: ColeccionBreve; yaEstaba: boolean }>> {
  return aResultado("agregarAColeccion", async () => {
    const e = leer(AgregarAColeccion, entrada)
    await exigirConi(deps.db)
    const coleccion =
      e.nombreNuevo !== undefined
        ? await crearColeccion(deps.db, e.nombreNuevo)
        : await leerColeccionBreve(deps.db, e.coleccionId ?? "")
    const { error } = await deps.db.from("coleccion_afirmaciones").insert({
      coleccion_id: coleccion.id,
      afirmacion_id: e.afirmacionId,
      tema_puente_id: e.temaPuenteId ?? null,
    })
    if (error) {
      // A new collection is empty, so a duplicate can only come from an existing one.
      if (e.nombreNuevo !== undefined) await deshacerColeccionNueva(deps.db, coleccion.id)
      if (error.code === REPETIDA) return { coleccion, yaEstaba: true }
      if (error.message === "autor_por_confirmar") throw new Falla(T.autorPorConfirmar)
      console.error("No pude guardar la idea en la colección", {
        coleccionId: coleccion.id,
        afirmacionId: e.afirmacionId,
        codigo: error.code,
      })
      throw new Falla(T.noSePudoGuardar)
    }
    if (e.busquedaId) await anotarGuardado(deps.db, e.busquedaId, e.afirmacionId)
    return { coleccion, yaEstaba: false }
  })
}

export function quitarDeColeccion(deps: { db: Db }, entrada: z.input<typeof QuitarDeColeccion>): Promise<Resultado> {
  return aResultado("quitarDeColeccion", async () => {
    const e = leer(QuitarDeColeccion, entrada)
    await exigirConi(deps.db)
    const { error } = await deps.db
      .from("coleccion_afirmaciones")
      .delete()
      .eq("coleccion_id", e.coleccionId)
      .eq("afirmacion_id", e.afirmacionId)
    if (error) throw new Error(`No pude quitar la idea ${e.afirmacionId}: ${error.message}`, { cause: error })
    return {}
  })
}

export function renombrarColeccion(deps: { db: Db }, entrada: z.input<typeof RenombrarColeccion>): Promise<Resultado> {
  return aResultado("renombrarColeccion", async () => {
    const e = leer(RenombrarColeccion, entrada)
    await exigirConi(deps.db)
    const { error } = await deps.db.from("colecciones").update({ nombre: e.nombre }).eq("id", e.coleccionId)
    if (error?.code === REPETIDA) throw new Falla(T.nombreRepetido)
    if (error) throw new Error(`No pude renombrar la colección ${e.coleccionId}: ${error.message}`, { cause: error })
    return {}
  })
}

export function borrarColeccion(deps: { db: Db }, entrada: z.input<typeof BorrarColeccion>): Promise<Resultado> {
  return aResultado("borrarColeccion", async () => {
    const e = leer(BorrarColeccion, entrada)
    await exigirConi(deps.db)
    const { error } = await deps.db.from("colecciones").delete().eq("id", e.coleccionId)
    if (error) throw new Error(`No pude borrar la colección ${e.coleccionId}: ${error.message}`, { cause: error })
    return {}
  })
}
