import type { SupabaseClient } from "@supabase/supabase-js"
import {
  type Avance,
  type AvanceDeMaterial,
  contarAvance,
  type EstadoDeLote,
  estadoDeLote,
  type MotivoDePausaDeLote,
} from "@/lib/dominio/lotes/estado"
import type { IdeaDeLote } from "@/lib/dominio/lotes/resumen"
import type { Database } from "@/lib/supabase/database.types"
import { leerPorRangos, leerTodas } from "./paginas"

type Db = SupabaseClient<Database>

export const MAXIMO_DE_CARPETAS = 50

const COLUMNAS =
  "id, creado_en, archivos, repetidos, sin_subir, subida_cortada, estimado_min_usd, estimado_max_usd, subida_cerrada_en, pausado_en, motivo_pausa, cancelado_en, terminado_en, autores ( nombre )"

export interface LoteLeido {
  id: string
  autor: string
  creado_en: string
  estado: EstadoDeLote
  /** Null when it is not paused. */
  motivoDePausa: MotivoDePausaDeLote | null
  archivos: number
  repetidos: number
  sinSubir: number
  subidaCortada: boolean
  estimado: { min: number; max: number }
}

export interface MaterialDeLote extends AvanceDeMaterial {
  id: string
  titulo: string | null
  tipo: string
  /** Not null once she sent it through again: it no longer follows the folder. */
  reprocesado_en: string | null
}

export interface LoteConDetalle {
  lote: LoteLeido
  /** Oldest first, as they went up: the order never moves while they are processed. */
  materiales: MaterialDeLote[]
  /** Confirmed, in US$, deleted materials included. */
  gastado: number
  ideas: IdeaDeLote[]
}

export type LoteDeLista = LoteLeido & { avance: Avance }

const fallo = (que: string, error: { message: string }) =>
  new Error(`No pude leer ${que}: ${error.message}`, { cause: error })

type Fila = Omit<Database["public"]["Tables"]["lotes"]["Row"], keyof FueraDeLasColumnas> & {
  autores: { nombre: string } | null
}
interface FueraDeLasColumnas {
  autor_id: unknown
  fuente_id: unknown
  rol: unknown
  desglose: unknown
  declaracion_sin_pacientes_en: unknown
  creado_por: unknown
  tope_usd: unknown
}

function aLote(fila: Fila): LoteLeido {
  return {
    id: fila.id,
    autor: fila.autores?.nombre ?? "",
    creado_en: fila.creado_en,
    estado: estadoDeLote(fila),
    motivoDePausa: fila.pausado_en === null ? null : fila.motivo_pausa === "desvio" ? "desvio" : "coni",
    archivos: fila.archivos,
    repetidos: fila.repetidos,
    sinSubir: fila.sin_subir,
    subidaCortada: fila.subida_cortada,
    estimado: { min: fila.estimado_min_usd, max: fila.estimado_max_usd },
  }
}

/** The materials of these folders, without the ones on their way out. */
function materialesDe(db: Db, lotes: readonly string[]) {
  return leerTodas("los materiales de las carpetas", (despuesDe, limite) => {
    const consulta = db
      .from("materiales")
      .select("id, lote_id, titulo, tipo, estado, motivo_fallo, corrida_desde, reprocesado_en, creado_en")
      .in("lote_id", [...lotes])
      .is("borrar_desde", null)
    return (despuesDe === null ? consulta : consulta.gt("id", despuesDe)).order("id").limit(limite)
  })
}

async function conAvance(db: Db, filas: Fila[]): Promise<LoteDeLista[]> {
  if (filas.length === 0) return []
  const porLote = Map.groupBy(
    await materialesDe(
      db,
      filas.map(({ id }) => id),
    ),
    ({ lote_id }) => lote_id,
  )
  return filas.map((fila) => ({ ...aLote(fila), avance: contarAvance(porLote.get(fila.id) ?? []) }))
}

/** Her latest folders, newest first. One that left nothing in the Biblioteca has nothing to show. */
export async function listarLotes(db: Db): Promise<LoteDeLista[]> {
  const { data, error } = await db
    .from("lotes")
    .select(COLUMNAS)
    .order("creado_en", { ascending: false })
    .order("id")
    .limit(MAXIMO_DE_CARPETAS)
  if (error) throw fallo("las carpetas", error)
  return (await conAvance(db, data)).filter(({ avance }) => avance.total > 0)
}

/** The newest folder neither finished nor cancelled, for the Biblioteca's line. */
export async function leerLoteEnCurso(db: Db): Promise<LoteDeLista | null> {
  const { data, error } = await db
    .from("lotes")
    .select(COLUMNAS)
    .is("terminado_en", null)
    .is("cancelado_en", null)
    .order("creado_en", { ascending: false })
    .limit(MAXIMO_DE_CARPETAS)
  if (error) throw fallo("la carpeta en curso", error)
  // One that never got a material stays open until the maintenance closes it.
  return (await conAvance(db, data)).find(({ avance }) => avance.total > 0) ?? null
}

async function gastadoDe(db: Db, lote: string): Promise<number> {
  const filas = await leerPorRangos("el gasto de la carpeta", (desde, hasta) =>
    db.from("gastos").select("real_usd").eq("lote_id", lote).eq("estado", "confirmado").order("id").range(desde, hasta),
  )
  return filas.reduce((suma, { real_usd }) => suma + (real_usd ?? 0), 0)
}

async function ideasDe(db: Db, lote: string): Promise<IdeaDeLote[]> {
  const filas = await leerTodas("las ideas de la carpeta", (despuesDe, limite) => {
    const consulta = db
      .from("afirmaciones")
      .select("id, autor_id, autores ( nombre ), temas ( id, nombre, creado_en ), materiales!inner ( lote_id )")
      .eq("materiales.lote_id", lote)
      .is("materiales.borrar_desde", null)
      .eq("excluida", false)
    return (despuesDe === null ? consulta : consulta.gt("id", despuesDe)).order("id").limit(limite)
  })
  return filas.map(({ autor_id, autores, temas }) => ({
    autor: { id: autor_id, nombre: autores?.nombre ?? "" },
    tema: temas,
  }))
}

export async function leerLote(db: Db, id: string): Promise<LoteConDetalle | null> {
  const { data, error } = await db.from("lotes").select(COLUMNAS).eq("id", id).maybeSingle()
  if (error) throw fallo(`la carpeta ${id}`, error)
  if (!data) return null
  const [materiales, gastado, ideas] = await Promise.all([materialesDe(db, [id]), gastadoDe(db, id), ideasDe(db, id)])
  return {
    lote: aLote(data),
    materiales: materiales
      .sort((a, b) => Date.parse(a.creado_en) - Date.parse(b.creado_en) || a.id.localeCompare(b.id))
      .map(({ lote_id: _lote, creado_en: _creado, ...material }) => material),
    gastado,
    ideas,
  }
}
