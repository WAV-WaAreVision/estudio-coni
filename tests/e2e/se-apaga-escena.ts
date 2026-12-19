import { pool } from "../integration/db"
import { texto, vec } from "../integration/huellas-comun"
import { vaciarBiblioteca } from "./biblioteca-escena"

/** Every topic of this scene starts with it: the cleanup deletes them by it, whatever a failed run left. */
const PREFIJO = "E2E 3c"
export const SE_APAGA = `${PREFIJO} Se apaga`
export const FIRME = `${PREFIJO} Firme`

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
 * Change 3c's scene, alone in the Biblioteca, at LinkedIn's default rhythm of 3 months: «Se apaga» rated «alto» 125
 * days ago (weight 0.38, «hace 4 meses», well clear of the 0.5 line and of a month's edge) and «Firme» rated «alto»
 * today and anchored. Fewer than 10 ratings and no unrated topic, so no guesses and no new territory: the week's batch
 * is exactly «Se apaga».
 */
export async function sembrarSeApaga(): Promise<{ seApaga: string; firme: string }> {
  await vaciarSeApaga()
  await vaciarBiblioteca()
  // Any other topic would show in the list or enter the batch (another spec's leftover): the run owns the Biblioteca.
  await pool.query(
    "delete from public.temas t where not exists (select 1 from public.afirmaciones f where f.tema_id = t.id)",
  )
  const { rows: otros } = await pool.query<{ nombre: string }>("select nombre from public.temas")
  if (otros.length > 0)
    throw new Error(`La escena de 3c encontró otros temas: ${otros.map((t) => t.nombre).join(", ")}`)
  const seApaga = await tema(SE_APAGA, vec({ 0: 1 }))
  const firme = await tema(FIRME, vec({ 1: 1 }))
  await pool.query(
    `insert into public.tema_calificaciones (tema_id, red, nivel, origen, creada_en)
     values ($1, 'linkedin', 'alto', 'temas', now() - interval '125 days'), ($2, 'linkedin', 'alto', 'temas', now())`,
    [seApaga, firme],
  )
  await pool.query("insert into public.tema_anclas (tema_id, red) values ($1, 'linkedin')", [firme])
  return { seApaga, firme }
}

/** The scene's topics (ratings, anchors and batch items cascade), every batch, and the rhythms back to 3. */
export async function vaciarSeApaga(): Promise<void> {
  await pool.query("delete from public.lotes_de_preguntas")
  await pool.query("delete from public.temas where nombre like $1", [`${PREFIJO} %`])
  await pool.query("update public.ajustes set ritmo_interes_instagram = 3, ritmo_interes_linkedin = 3")
}

export async function ultimaCalificacion(temaId: string): Promise<{ nivel: string; origen: string } | null> {
  const { rows } = await pool.query<{ nivel: string; origen: string }>(
    `select nivel, origen from public.tema_calificaciones
      where tema_id = $1 and red = 'linkedin' order by creada_en desc, id desc limit 1`,
    [temaId],
  )
  return rows[0] ?? null
}

export async function anclado(temaId: string): Promise<boolean> {
  const { rows } = await pool.query("select 1 from public.tema_anclas where tema_id = $1 and red = 'linkedin'", [
    temaId,
  ])
  return rows.length > 0
}
