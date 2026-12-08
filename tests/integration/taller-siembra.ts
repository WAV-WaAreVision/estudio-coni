import { CONI, pool } from "./db"

/** Every row a taller test creates is marked by this text so `limpiarTaller` removes only its own. */
export const MARCA = "taller-21a"

export async function uno(sql: string, params: unknown[] = []): Promise<string> {
  const { rows } = await pool.query<{ id: string }>(sql, params)
  const id = rows[0]?.id
  if (!id) throw new Error(`Sin id para: ${sql}`)
  return id
}

const eje = (i: number) => `[${Array.from({ length: 1024 }, (_, k) => (k === i ? 1 : 0)).join(",")}]`

export const autor = (nombre: string) =>
  uno("insert into public.autores (nombre, tipo) values ($1, 'persona') returning id", [`${nombre} ${MARCA}`])

export const material = (autorId: string) =>
  uno(
    `insert into public.materiales (tipo, autor_id, rol, texto_pegado, declaracion_sin_pacientes_en, subido_por, estado)
     values ('documento', $1, 'referente', $2, now(), $3, 'listo') returning id`,
    [autorId, MARCA, CONI],
  )

/**
 * A topic and its pillars. `pilares`: slug and strength; a layer slug (`capa-tdah`) is stored with es_capa and no
 * strength, as change 15 does.
 */
export async function tema(
  nombre: string,
  posicion: number,
  pilares: readonly { slug: string; fuerza: "alta" | "media" | "baja" | null }[],
): Promise<string> {
  const id = await uno(
    `insert into public.temas (nombre, descripcion, categoria_id, centroide)
     values ($1, 'd', (select id from public.categorias where slug = $2), $3::extensions.vector) returning id`,
    [`${nombre}`, pilares[0]?.slug ?? "general", eje(posicion)],
  )
  for (const p of pilares) {
    await pool.query(
      `insert into public.tema_pilares (tema_id, pilar_id, red, es_capa, fuerza, origen)
       select $1, c.id, c.red, c.es_capa, case when c.es_capa then null else $3 end, 'coni'
         from public.categorias c where c.slug = $2`,
      [id, p.slug, p.fuerza],
    )
  }
  return id
}

export const afirmacion = (materialId: string, autorId: string, temaId: string, texto: string, evidencia = "estudio") =>
  uno(
    `insert into public.afirmaciones (material_id, autor_id, tramo, ubicacion, texto, cita, tipo, evidencia, tema_id)
     values ($1, $2, 0, '{"pagina": 1}', $3, 'cita: ' || $3, 'consejo', $4, $5) returning id`,
    [materialId, autorId, texto, evidencia, temaId],
  )

/** A Monday, as `taller_sugerencias.semana` requires (the week of 2026-12-09). */
export const LUNES = "2026-12-07"

/** A stored suggestion of `temas` (sorted here, as the table requires) for `semana`. */
export const sugerencia = (
  temas: readonly string[],
  estado: "nueva" | "combinada" | "descartada" = "nueva",
  semana = LUNES,
) =>
  uno(
    `insert into public.taller_sugerencias (semana, temas, razon, estado)
     values ($1, array(select x from unnest($2::uuid[]) as x order by x), 'Razón de prueba', $3) returning id`,
    [semana, temas, estado],
  )

/**
 * Coni's acceptance pair: impostor (Instagram strong, LinkedIn medium) and TDAH in adult women (Instagram strong plus
 * the TDAH layer), backed by Ana (study) and Beto (opinion) on both topics.
 */
export async function sembrarPar(): Promise<{
  impostor: string
  tdah: string
  afirmaciones: string[]
  ana: string
  beto: string
  materialDeAna: string
  materialDeBeto: string
}> {
  const ana = await autor("Ana Pérez")
  const beto = await autor("Beto Soto")
  const materialDeAna = await material(ana)
  const materialDeBeto = await material(beto)
  const impostor = await tema("Síndrome del impostor", 0, [
    { slug: "game-over-impostora", fuerza: "alta" },
    { slug: "mujeres-lideres", fuerza: "media" },
  ])
  const tdah = await tema("TDAH en adultas", 1, [
    { slug: "mi-nueva-partida", fuerza: "alta" },
    { slug: "capa-tdah", fuerza: null },
  ])
  const afirmaciones = [
    await afirmacion(materialDeAna, ana, impostor, "El 70% de las personas siente impostura alguna vez"),
    await afirmacion(materialDeAna, ana, tdah, "El TDAH adulto se diagnostica tarde en mujeres"),
    await afirmacion(materialDeBeto, beto, impostor, "La impostura crece en cargos nuevos", "opinion"),
    await afirmacion(materialDeBeto, beto, tdah, "Muchas adultas con TDAH se sienten impostoras", "opinion"),
  ]
  return { impostor, tdah, afirmaciones, ana, beto, materialDeAna, materialDeBeto }
}

/**
 * 21b's four topics: the acceptance pair plus «Liderazgo femenino» (LinkedIn strong, Ana) and «Autocuidado» (Instagram
 * strong, Beto). Every pair shares one author except impostor with TDAH (two) and liderazgo with autocuidado (none).
 * Each topic sits on its own axis, so every `puente` is 0.
 */
export async function sembrarCuatroTemas(): Promise<{
  impostor: string
  tdah: string
  liderazgo: string
  autocuidado: string
  afirmaciones: string[]
}> {
  const par = await sembrarPar()
  const liderazgo = await tema("Liderazgo femenino", 2, [
    { slug: "mujeres-lideres", fuerza: "alta" },
    { slug: "bienestar-e-impacto", fuerza: "media" },
  ])
  const autocuidado = await tema("Autocuidado", 3, [{ slug: "inteligencia-emocional", fuerza: "alta" }])
  const afirmaciones = [
    ...par.afirmaciones,
    await afirmacion(par.materialDeAna, par.ana, liderazgo, "Las líderes nuevas dudan más de sí mismas"),
    await afirmacion(par.materialDeBeto, par.beto, autocuidado, "El descanso protege de la impostura", "opinion"),
  ]
  return { impostor: par.impostor, tdah: par.tdah, liderazgo, autocuidado, afirmaciones }
}

export async function limpiarTaller(): Promise<void> {
  await pool.query("delete from public.combinaciones")
  await pool.query("delete from public.taller_sugerencias")
  await pool.query("delete from public.ideas where origen = 'taller'")
  await pool.query("delete from public.ideas where origen = 'motor' and gancho = $1", [`motor ${MARCA}`])
  await pool.query("delete from public.teorias where origen = 'taller'")
  await pool.query("delete from public.teorias where origen = 'motor' and titulo = $1", [`motor ${MARCA}`])
  await pool.query("delete from public.gastos where paso = 'taller'")
  await pool.query(
    "delete from public.afirmaciones where material_id in (select id from public.materiales where texto_pegado = $1)",
    [MARCA],
  )
  await pool.query(
    "delete from public.temas where nombre in ('Síndrome del impostor', 'TDAH en adultas', 'Tema tres', 'Liderazgo femenino', 'Autocuidado')",
  )
  await pool.query("delete from public.materiales where texto_pegado = $1", [MARCA])
  await pool.query("delete from public.autores where nombre like $1", [`%${MARCA}`])
}
