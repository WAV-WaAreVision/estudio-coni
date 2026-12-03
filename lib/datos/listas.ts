import type { SupabaseClient } from "@supabase/supabase-js"
import { z } from "zod"
import {
  ACCIONES_DE_CAMBIO,
  ACTIVACIONES,
  type Cambio,
  type FilaNoCalzo,
  LISTAS_EDITABLES,
  type ListaEditable,
  type ListaLeida,
  type ResumenDeListas,
  type RevisionesDeBorradores,
  resumenDeListas,
  type VersionDeLista,
} from "@/lib/dominio/listas"
import { LISTAS } from "@/lib/dominio/vocabulario"
import type { Database } from "@/lib/supabase/database.types"

type Db = SupabaseClient<Database>

const RED = z.enum(["linkedin", "instagram", "todas"])

// The jsonb of a stored value may carry nulls for what it leaves out; they read as absent.
const Valor = z.object({
  valor: z.string(),
  etiqueta: z.string(),
  descripcion: z.string().nullish(),
  grupo: z.enum(["problema", "puente", "solucion", "respaldo"]).nullish(),
  activacion: z.enum(ACTIVACIONES).nullish(),
  retirado: z.boolean().nullish(),
})

const CambioGuardado = z.object({
  accion: z.enum(ACCIONES_DE_CAMBIO),
  valor: z.string(),
  destino: z.string().nullish(),
  marcas: z.array(z.string()).optional(),
})

const FilaDeVersion = z.object({
  id: z.number(),
  lista: z.enum(LISTAS),
  red: RED,
  nombre: z.string(),
  motivo: z.string(),
  valores: z.array(Valor),
  cambios: z.array(CambioGuardado),
  estado: z.enum(["propuesta", "vigente", "anterior", "rechazada"]),
  revision: z.number(),
  creada_en: z.string(),
  aprobada_en: z.string().nullable(),
  aprobada_por: z.string().nullable(),
})

const COLUMNAS =
  "id, lista, red, nombre, motivo, valores, cambios, estado, revision, creada_en, aprobada_en, aprobada_por"

const cambioDe = (c: z.output<typeof CambioGuardado>): Cambio => ({
  accion: c.accion,
  valor: c.valor,
  destino: c.destino ?? null,
  ...(c.marcas ? { marcas: c.marcas } : {}),
})

const versionDe = (f: z.output<typeof FilaDeVersion>): VersionDeLista => ({
  id: f.id,
  nombre: f.nombre,
  motivo: f.motivo,
  valores: f.valores,
  cambios: f.cambios.map(cambioDe),
  estado: f.estado,
  revision: f.revision,
  creadaEn: f.creada_en,
  aprobadaEn: f.aprobada_en,
  aprobadaPor: f.aprobada_por,
})

const Uso = z.object({ valor: z.string(), usos: z.number() })

/** One list with every version, its uses and the keys it ever had (spec 6d). */
export async function leerLista(db: Db, lista: ListaEditable): Promise<ListaLeida> {
  const [versiones, usos] = await Promise.all([
    db.from("versiones_de_vocabulario").select(COLUMNAS).eq("lista", lista.lista).eq("red", lista.red).order("id"),
    db.rpc("usos_de_lista", { p_lista: lista.lista, p_red: lista.red }),
  ])
  if (versiones.error)
    throw new Error(`No pude leer la lista ${lista.clave}: ${versiones.error.message}`, { cause: versiones.error })
  if (usos.error)
    throw new Error(`No pude contar los usos de ${lista.clave}: ${usos.error.message}`, { cause: usos.error })
  const filas = z.array(FilaDeVersion).parse(versiones.data).map(versionDe)
  const vigente = filas.find((f) => f.estado === "vigente")
  if (!vigente) throw new Error(`No hay una lista vigente de ${lista.clave}`)
  const momento = (v: VersionDeLista) => Date.parse(v.aprobadaEn ?? v.creadaEn)
  return {
    lista,
    vigente,
    borrador: filas.find((f) => f.estado === "propuesta") ?? null,
    anteriores: filas.filter((f) => f.estado === "anterior").toSorted((a, b) => momento(b) - momento(a)),
    usos: Object.fromEntries(
      z
        .array(Uso)
        .parse(usos.data)
        .map((u) => [u.valor, u.usos]),
    ),
    ocupadas: [...new Set(filas.filter((f) => f.estado !== "propuesta").flatMap((f) => f.valores.map((v) => v.valor)))],
  }
}

const FilaDeBorrador = z.object({ lista: z.string(), red: z.string(), revision: z.number() })

/** Every draft's revision in one query, by list key: what each screen sends with its action. */
export async function leerRevisionesDeBorradores(db: Db): Promise<RevisionesDeBorradores> {
  const { data, error } = await db
    .from("versiones_de_vocabulario")
    .select("lista, red, revision")
    .eq("estado", "propuesta")
  if (error) throw new Error(`No pude leer los borradores de las listas: ${error.message}`, { cause: error })
  const borradores = z.array(FilaDeBorrador).parse(data)
  return Object.fromEntries(
    LISTAS_EDITABLES.flatMap((lista) => {
      const borrador = borradores.find((b) => b.lista === lista.lista && b.red === lista.red)
      return borrador ? [[lista.clave, borrador.revision]] : []
    }),
  )
}

/** The navigation. A page that already reads «Lo que no calzó» builds it with resumenDeListas instead. */
export async function leerResumenDeListas(db: Db): Promise<ResumenDeListas> {
  const [revisiones, noCalzo] = await Promise.all([leerRevisionesDeBorradores(db), leerNoCalzo(db)])
  return resumenDeListas(revisiones, noCalzo.length)
}

const FilaNoCalzoDb = z.object({
  marca_id: z.string(),
  afirmacion_id: z.string(),
  lista: z.enum(["publico", "dolor", "emocion"]),
  red: RED,
  marca: z.enum(["problema", "solucion", "emocion", "publico"]),
  red_de_marca: z.enum(["linkedin", "instagram"]),
  frase: z.string().nullable(),
  por_que: z.string().nullable(),
  texto: z.string(),
})

/** The otro and otra marks Coni has not decided, oldest first. */
export async function leerNoCalzo(db: Db): Promise<FilaNoCalzo[]> {
  const { data, error } = await db.rpc("lo_que_no_calzo")
  if (error) throw new Error(`No pude leer lo que no calzó: ${error.message}`, { cause: error })
  return z
    .array(FilaNoCalzoDb)
    .parse(data)
    .map((f) => ({
      marcaId: f.marca_id,
      afirmacionId: f.afirmacion_id,
      lista: f.lista,
      red: f.red,
      marca: f.marca,
      redDeMarca: f.red_de_marca,
      frase: f.frase,
      porQue: f.por_que,
      texto: f.texto,
    }))
}
