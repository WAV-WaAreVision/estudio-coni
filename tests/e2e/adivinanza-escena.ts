import { pool } from "../integration/db"
import { texto, vec } from "../integration/huellas-comun"
import { vaciarBiblioteca } from "./biblioteca-escena"

/** Every topic of this scene starts with it: the cleanup deletes them by it, whatever a failed run left. */
const PREFIJO = "E2E 3b"
export const CERCA = `${PREFIJO} Cerca`
export const LEJOS = `${PREFIJO} Lejos`
export const BASE_0 = `${PREFIJO} Base 0`
export const BASE_1 = `${PREFIJO} Base 1`

export interface EscenaDeAdivinanza {
  cerca: string
  lejos: string
}

async function tema(nombre: string, v: readonly number[]): Promise<string> {
  const { rows } = await pool.query<{ id: string }>(
    "insert into public.temas (nombre, descripcion, centroide) values ($1, 'd', $2::extensions.vector) returning id",
    [nombre, texto(v)],
  )
  const id = rows[0]?.id
  if (!id) throw new Error(`La escena no creó el tema ${nombre}`)
  return id
}

/**
 * Change 3b's scene, alone in the Biblioteca: 10 LinkedIn topics rated «alto» around axis 0 (the guess's minimum), one
 * unrated topic near them (Cerca: «Probablemente alto · se parece a Base 0 y Base 1») and one far from all (Lejos:
 * «Territorio nuevo»). No other topic and no batch: the week's questions, built on Coni's first read, are exactly
 * Cerca then Lejos (guesses first, new territory after).
 */
export async function sembrarAdivinanza(): Promise<EscenaDeAdivinanza> {
  await vaciarAdivinanza()
  await vaciarBiblioteca()
  // Any other topic would be guessed too (another spec's leftover): the run owns the Biblioteca (D16).
  await pool.query(
    "delete from public.temas t where not exists (select 1 from public.afirmaciones f where f.tema_id = t.id)",
  )
  const { rows: otros } = await pool.query<{ nombre: string }>("select nombre from public.temas")
  if (otros.length > 0)
    throw new Error(`La escena de 3b encontró otros temas: ${otros.map((t) => t.nombre).join(", ")}`)

  const base: string[] = []
  for (let i = 0; i < 10; i++) base.push(await tema(`${PREFIJO} Base ${i}`, vec({ 0: 1, [10 + i]: 0.05 * (i + 1) })))
  // Her own ratings, as calificar_tema writes them from Temas (origen «temas»), one after another.
  for (const id of base) {
    await pool.query(
      "insert into public.tema_calificaciones (tema_id, red, nivel, origen) values ($1, 'linkedin', 'alto', 'temas')",
      [id],
    )
  }
  const cerca = await tema(CERCA, vec({ 0: 1, 1: 0.1 }))
  const lejos = await tema(LEJOS, vec({ 500: 1 }))
  return { cerca, lejos }
}

/** The scene's topics (their ratings and batch items cascade) and every batch, so the next read builds the week anew. */
export async function vaciarAdivinanza(): Promise<void> {
  await pool.query("delete from public.lotes_de_preguntas")
  await pool.query("delete from public.temas where nombre like $1", [`${PREFIJO} %`])
}

/** The latest rating of a topic in LinkedIn, with where it came from and what the app was guessing. */
export async function ultimaCalificacion(
  temaId: string,
): Promise<{ nivel: string; origen: string; nivel_adivinado: string | null } | null> {
  const { rows } = await pool.query<{ nivel: string; origen: string; nivel_adivinado: string | null }>(
    `select nivel, origen, nivel_adivinado from public.tema_calificaciones
      where tema_id = $1 and red = 'linkedin' order by creada_en desc, id desc limit 1`,
    [temaId],
  )
  return rows[0] ?? null
}
