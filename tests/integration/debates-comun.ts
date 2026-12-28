import { CONI, pool } from "./db"
import { texto as textoDeVector, vec } from "./huellas-comun"

const MARCA = "debates-2a"

/** No claims (their pairs cascade), topics, authors or materials of these suites, and no debate spend. */
export async function limpiarDebates(): Promise<void> {
  await pool.query("delete from public.afirmaciones")
  await pool.query("delete from public.temas")
  await pool.query("delete from public.materiales where texto_pegado = $1", [MARCA])
  await pool.query("delete from public.autores where nombre like $1", [`${MARCA} %`])
  await pool.query("delete from public.gastos where clave like 'debates:%'")
}

/** An author with a material of theirs. «Sin autor» is the old filler row, which may already exist. */
export async function autora(nombre: string): Promise<{ autorId: string; materialId: string }> {
  const a = await pool.query<{ id: string }>(
    `insert into public.autores (nombre, tipo) values ($1, 'persona')
     on conflict (nombre_normalizado) do update set nombre = excluded.nombre returning id`,
    [nombre === "Sin autor" ? nombre : `${MARCA} ${nombre}`],
  )
  const autorId = a.rows[0]?.id ?? ""
  const m = await pool.query<{ id: string }>(
    `insert into public.materiales (tipo, titulo, autor_id, rol, texto_pegado, declaracion_sin_pacientes_en, subido_por)
     values ('documento', $1, $2, 'referente', $3, now(), $4) returning id`,
    [`Charla de ${nombre}`, autorId, MARCA, CONI],
  )
  return { autorId, materialId: m.rows[0]?.id ?? "" }
}

/** A claim with a vector of the current model, unless `modelo` says another. */
export async function idea(
  de: { autorId: string | null; materialId: string },
  v: Record<number, number> | null,
  extra: {
    texto?: string
    postura?: string
    tema?: string
    provisorio?: string
    excluida?: boolean
    modelo?: string
  } = {},
): Promise<string> {
  const { rows } = await pool.query<{ id: string }>(
    `insert into public.afirmaciones
       (material_id, autor_id, tramo, ubicacion, texto, postura, cita, tipo, evidencia, tema_id, tema_provisorio_id,
        parecido_provisorio, excluida, vector, modelo_vector)
     values ($1, $2, 0, '{"pagina": 1}', $3, $4, 'cita', 'consejo', 'opinion', $5, $6,
             case when $6::uuid is null then null else 0.5 end, $7, $8::extensions.vector,
             case when $8 is null then null else coalesce($9, public.modelo_de_huellas_vigente()) end)
     returning id`,
    [
      de.materialId,
      de.autorId,
      extra.texto ?? "Una idea.",
      extra.postura ?? null,
      extra.tema ?? null,
      extra.provisorio ?? null,
      extra.excluida ?? false,
      v ? textoDeVector(vec(v)) : null,
      extra.modelo ?? null,
    ],
  )
  return rows[0]?.id ?? ""
}

/** Two ids in the order the database keeps a pair. */
export const enOrden = (x: string, y: string): [string, string] => (x < y ? [x, y] : [y, x])
