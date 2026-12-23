import { pool } from "../integration/db"
import { afirmacion, reiniciarHuellas, tema, vec } from "../integration/huellas-comun"
import { vaciarBiblioteca } from "./biblioteca-escena"

export const VISIBLE = "La soledad no deseada afecta a una de cada cuatro personas mayores."
export const DATO = "Un dato sobre la soledad en los barrios grandes."
export const OCULTA = "Una idea oculta sobre la soledad."
export const TEMA = "Soledad no deseada"

/**
 * Change 1-A's scene: one claim quoting the OMS in a topic (a «consejo»), one «dato» about loneliness, one hidden
 * claim, and an empty search log.
 */
export async function sembrarBuscar(): Promise<{ visible: string; material: string }> {
  await vaciarBuscar()
  await vaciarBiblioteca()
  const temaId = await tema(TEMA, vec({ 3: 1 }))
  const visible = await afirmacion(vec({ 0: 1 }), { tema: temaId, texto: VISIBLE })
  await pool.query(
    "update public.afirmaciones set cita = 'Según la OMS, la soledad es un riesgo para la salud.' where id = $1",
    [visible],
  )
  const dato = await afirmacion(vec({ 2: 1 }), { texto: DATO })
  await pool.query("update public.afirmaciones set tipo = 'dato' where id = $1", [dato])
  await afirmacion(vec({ 1: 1 }), { texto: OCULTA, excluida: true })
  const { rows } = await pool.query<{ material_id: string }>(
    "select material_id from public.afirmaciones where id = $1",
    [visible],
  )
  const material = rows[0]?.material_id
  if (!material) throw new Error("La escena de 1-A no encontró el material")
  return { visible, material }
}

/**
 * The collections (their ideas cascade), the search log (results and openings cascade), the cached phrases, and the
 * claims and topics of the scene.
 */
export async function vaciarBuscar(): Promise<void> {
  await pool.query("delete from public.colecciones")
  await pool.query("delete from public.busquedas")
  await pool.query("delete from public.busqueda_terminos")
  await pool.query("update public.ajustes set perilla_del_buscador = 0.5 where id")
  await reiniciarHuellas()
}

export async function laUltimaBusqueda(): Promise<{
  frase: string | null
  modo: string
  motivo_modo: string | null
} | null> {
  const { rows } = await pool.query<{ frase: string | null; modo: string; motivo_modo: string | null }>(
    "select frase, modo, motivo_modo from public.busquedas order by creada_en desc limit 1",
  )
  return rows[0] ?? null
}

export async function aperturas(): Promise<number> {
  const { rows } = await pool.query<{ n: number }>("select count(*)::int as n from public.busqueda_eventos")
  return rows[0]?.n ?? 0
}

export async function perillaGuardada(): Promise<number | null> {
  const { rows } = await pool.query<{ p: number }>("select perilla_del_buscador::float8 as p from public.ajustes")
  return rows[0]?.p ?? null
}

/** The step each logged search ran with, oldest first. */
export async function perillasDeLasBusquedas(): Promise<(number | null)[]> {
  const { rows } = await pool.query<{ p: number | null }>(
    "select perilla::float8 as p from public.busquedas order by creada_en",
  )
  return rows.map((fila) => fila.p)
}
