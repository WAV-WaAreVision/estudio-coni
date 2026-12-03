import type pg from "pg"
import { pool } from "./db"

/** A stored list value as 6a writes it. */
export interface Valor {
  valor: string
  etiqueta: string
  descripcion?: string
  grupo?: string
  activacion?: string
  retirado?: boolean
}

export interface Cambio {
  accion: string
  valor: string
  destino: string | null
  marcas?: string[]
}

export interface Version {
  id: number
  estado: string
  motivo: string
  valores: Valor[]
  cambios: Cambio[]
  /** The draft's revision: a new one on every save (0 on a version no save wrote). */
  revision: number
  aprobada_por: string | null
  aprobada_en: Date | null
}

export interface Movida {
  accion: string
  valor: string
  destino: string | null
  movidas: number
}

const COLUMNAS = "id, estado, motivo, valores, cambios, revision, aprobada_por, aprobada_en"

export const GUARDAR = "select public.guardar_borrador_de_lista($1, $2, $3::jsonb, $4::jsonb, $5, $6) as id"
export const DESCARTAR = "select public.descartar_borrador_de_lista($1, $2)"
export const DESCARTAR_EN_REVISION = "select public.descartar_borrador_de_lista($1, $2, $3)"
export const PUBLICAR = "select public.publicar_lista($1, $2, $3) as resultado"
export const PUBLICAR_EN_REVISION = "select public.publicar_lista($1, $2, $3, $4) as resultado"
export const VOLVER = "select public.volver_a_version($1)"
export const ASIGNAR = "select public.asignar_otro($1::uuid[], $2) as n"
export const CONFIRMAR_OTROS = "select public.confirmar_otros($1::uuid[]) as n"

export async function vigente(c: pg.PoolClient, lista: string, red = "todas"): Promise<Version> {
  const { rows } = await c.query<Version>(
    `select ${COLUMNAS} from public.versiones_de_vocabulario where lista = $1 and red = $2 and estado = 'vigente'`,
    [lista, red],
  )
  const version = rows[0]
  if (!version) throw new Error(`No hay una lista vigente de ${lista} para ${red}`)
  return version
}

export async function borrador(c: pg.PoolClient, lista: string, red = "todas"): Promise<Version | null> {
  const { rows } = await c.query<Version>(
    `select ${COLUMNAS} from public.versiones_de_vocabulario where lista = $1 and red = $2 and estado = 'propuesta'`,
    [lista, red],
  )
  return rows[0] ?? null
}

/** The values with one key retired, as a retirement or a fusion leaves it. */
export const retirar = (valores: readonly Valor[], valor: string): Valor[] =>
  valores.map((v) => (v.valor === valor ? { ...v, retirado: true } : v))

export async function guardar(
  c: pg.PoolClient,
  lista: string,
  red: string,
  valores: readonly Valor[],
  cambios: readonly Cambio[],
  motivo = "",
  // The revision of the draft the edit was built on; by default the draft as it is now (0 with none).
  revision?: number,
): Promise<number | null> {
  const actual = revision ?? (await borrador(c, lista, red))?.revision ?? 0
  const { rows } = await c.query<{ id: number | null }>(GUARDAR, [
    lista,
    red,
    JSON.stringify(valores),
    JSON.stringify(cambios),
    motivo,
    actual,
  ])
  return rows[0]?.id ?? null
}

export async function publicar(
  c: pg.PoolClient,
  lista: string,
  red: string,
  motivo = "Pruebas de 6d",
): Promise<Movida[]> {
  const { rows } = await c.query<{ resultado: Movida[] }>(PUBLICAR, [lista, red, motivo])
  return rows[0]?.resultado ?? []
}

/**
 * Back to the 6a starting lists, as postgres. The tests that write through a session commit, and the e2e scenes share
 * the database. The starting version of each list and network is its oldest row: every row pointing at a later one
 * points back at it, the later ones go, the starting ones are vigente again.
 */
export async function restaurarListas(): Promise<void> {
  const semillas =
    "select distinct on (lista, red) id, lista, red from public.versiones_de_vocabulario order by lista, red, id"
  for (const tabla of ["afirmacion_marcas", "ganchos", "correcciones_de_etiqueta"]) {
    await pool.query(
      `update public.${tabla} t set version_id = s.id
         from public.versiones_de_vocabulario v
         join (${semillas}) s on s.lista = v.lista and s.red = v.red
        where t.version_id = v.id and v.id <> s.id`,
    )
  }
  await pool.query(`delete from public.versiones_de_vocabulario where id not in (select id from (${semillas}) s)`)
  await pool.query(
    "update public.versiones_de_vocabulario set estado = 'vigente', aprobada_por = null where estado <> 'vigente'",
  )
}
