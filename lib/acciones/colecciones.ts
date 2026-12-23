import type { PostgrestError, SupabaseClient } from "@supabase/supabase-js"
import { z } from "zod"
import { type ColeccionBreve, NombreDeColeccion, TEXTOS_DE_COLECCIONES as T } from "@/lib/dominio/colecciones"
import { Falla } from "@/lib/dominio/falla"
import type { Database } from "@/lib/supabase/database.types"
import { exigirConi } from "./biblioteca"
import { aResultado, type Resultado } from "./resultado"

type Db = SupabaseClient<Database>

const REPETIDA = "23505"
const CLAVE_FORANEA = "23503"
const NO_ES_EL_ESTADO = "22023"
const FK_DEL_PUENTE = "coleccion_afirmaciones_tema_puente_id_fkey"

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
  if (error) {
    console.error("No pude leer la colección donde guardar", { coleccionId: id, codigo: error.code })
    throw new Falla(T.noSePudoGuardar)
  }
  if (!data) {
    console.error("No encontré la colección donde guardar", { coleccionId: id })
    throw new Falla(T.noSePudoGuardar)
  }
  return data
}

async function crearColeccion(db: Db, nombre: string): Promise<ColeccionBreve> {
  const { data, error } = await db.from("colecciones").insert({ nombre }).select("id, nombre").single()
  if (error?.code === REPETIDA) throw new Falla(T.nombreRepetido)
  if (error) {
    // The code only: the message may carry the name she typed.
    console.error("No pude crear la colección", { codigo: error.code })
    throw new Falla(T.noSePudoGuardar)
  }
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

function esElPuenteQueYaNoEsta(error: PostgrestError): boolean {
  return (
    error.code === CLAVE_FORANEA &&
    (error.message.includes(FK_DEL_PUENTE) || (error.details ?? "").includes("(tema_puente_id)"))
  )
}

/** A bridge topic deleted between the search and the save does not stop the idea: it goes in alone. */
async function insertarIdea(
  db: Db,
  coleccionId: string,
  afirmacionId: string,
  temaPuenteId: string | null,
): Promise<PostgrestError | null> {
  const fila = { coleccion_id: coleccionId, afirmacion_id: afirmacionId, tema_puente_id: temaPuenteId }
  const { error } = await db.from("coleccion_afirmaciones").insert(fila)
  if (error === null || temaPuenteId === null || !esElPuenteQueYaNoEsta(error)) return error
  return (await db.from("coleccion_afirmaciones").insert({ ...fila, tema_puente_id: null })).error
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
    const error = await insertarIdea(deps.db, coleccion.id, e.afirmacionId, e.temaPuenteId ?? null)
    if (error) {
      // A duplicate proves the collection already holds the idea: nothing to take back.
      if (error.code === REPETIDA) return { coleccion, yaEstaba: true }
      if (e.nombreNuevo !== undefined) await deshacerColeccionNueva(deps.db, coleccion.id)
      if (error.code === NO_ES_EL_ESTADO && error.message === "autor_por_confirmar")
        throw new Falla(T.autorPorConfirmar)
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

/**
 * A failed write on a collection, for WAV: its id and the code only. Postgres can quote the row in the message and
 * details (a check's «Failing row contains (...)»), her collection's name included, so the raw error goes nowhere.
 */
function fallaDeEscritura(que: string, coleccionId: string, error: PostgrestError): never {
  console.error(`No pude ${que} la colección`, { coleccionId, codigo: error.code })
  throw new Error(`No pude ${que} la colección ${coleccionId} (código ${error.code})`)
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
    if (error) fallaDeEscritura("quitar una idea de", e.coleccionId, error)
    return {}
  })
}

export function renombrarColeccion(deps: { db: Db }, entrada: z.input<typeof RenombrarColeccion>): Promise<Resultado> {
  return aResultado("renombrarColeccion", async () => {
    const e = leer(RenombrarColeccion, entrada)
    await exigirConi(deps.db)
    const { error } = await deps.db.from("colecciones").update({ nombre: e.nombre }).eq("id", e.coleccionId)
    if (error?.code === REPETIDA) throw new Falla(T.nombreRepetido)
    if (error) fallaDeEscritura("renombrar", e.coleccionId, error)
    return {}
  })
}

export function borrarColeccion(deps: { db: Db }, entrada: z.input<typeof BorrarColeccion>): Promise<Resultado> {
  return aResultado("borrarColeccion", async () => {
    const e = leer(BorrarColeccion, entrada)
    await exigirConi(deps.db)
    const { error } = await deps.db.from("colecciones").delete().eq("id", e.coleccionId)
    if (error) fallaDeEscritura("borrar", e.coleccionId, error)
    return {}
  })
}
