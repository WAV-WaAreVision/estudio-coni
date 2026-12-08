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

/**
 * `n` topics backed by one author, so every pair of them shares that author: 46 make 1035 pairs, more than one
 * PostgREST page. Inserted set by set, since a topic at a time costs a round trip each.
 */
export async function sembrarTemasConUnAutor(n: number): Promise<void> {
  const autorId = await autor("Autora de los pares")
  const materialId = await material(autorId)
  await pool.query(
    `with nuevos as (
       insert into public.temas (nombre, descripcion, centroide)
       select 'Par ' || i || ' ' || $2, 'd',
              (select ('[' || string_agg(case when k = i then '1' else '0' end, ',') || ']') from generate_series(0, 1023) k)::extensions.vector
         from generate_series(1, $1::int) i
       returning id
     )
     insert into public.afirmaciones (material_id, autor_id, tramo, ubicacion, texto, cita, tipo, evidencia, tema_id)
     select $3, $4, 0, '{"pagina": 1}', 'Afirmación ' || id, 'cita', 'consejo', 'estudio', id from nuevos`,
    [n, MARCA, materialId, autorId],
  )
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
  await pool.query("delete from public.temas where nombre like $1", [`Par % ${MARCA}`])
  await pool.query("delete from public.materiales where texto_pegado = $1", [MARCA])
  await pool.query("delete from public.autores where nombre like $1", [`%${MARCA}`])
}

/** A weekly engine idea on a theory of `temas` (marked so `limpiarTaller` removes only these). */
export async function ideaDelMotor(
  temas: readonly string[],
  estado: "idea" | "usada" | "descartada" | "archivada",
  fijada = false,
): Promise<string> {
  const teoria = await uno(
    "insert into public.teorias (titulo, temas, origen, estado) values ($1, $2, 'motor', 'guardada') returning id",
    [`motor ${MARCA}`, temas],
  )
  return uno(
    `insert into public.ideas (pilar, gancho, tema, formato, fuerza, estado, origen, teoria_id, fijada_en)
     values ('game-over-impostora', $1, 't', 'Reel', 'media', $2, 'motor', $3, case when $4::boolean then now() end)
     returning id`,
    [`motor ${MARCA}`, estado, teoria, fijada],
  )
}

/**
 * `n` Taller combinations of `temas`, proposed by Coni (or by a suggestion), each one minute older than the last, with
 * a ready round of two options: a «Contraste» she saved and an «Escena» she discarded as weak.
 */
export async function sembrarHistorial(
  temas: readonly string[],
  n: number,
  propuestaPor: "coni" | "sugerencia" = "coni",
): Promise<string[]> {
  const ids: string[] = []
  for (let i = 0; i < n; i += 1) {
    const combinacion = await uno(
      `insert into public.combinaciones (temas, entrada, propuesta_por, creada_por, creada_en)
       values ($1, 'taller', $2, $3, now() - ($4::int * interval '1 minute')) returning id`,
      [temas, propuestaPor, CONI, i],
    )
    const ronda = await uno(
      "insert into public.rondas_taller (combinacion_id, numero, estado, terminada_en) values ($1, 1, 'lista', now()) returning id",
      [combinacion],
    )
    await pool.query(
      `insert into public.opciones_taller
         (ronda_id, orden, enfoque, red, formato, pilar, nivel_evidencia, gancho, desarrollo, visible, reaccion,
          motivo_descarte, reaccionada_en)
       values ($1, 1, 'contraste', 'instagram', 'reel', 'game-over-impostora', 'medio', 'Guardada', 'D', true,
               'guardada', null, now()),
              ($1, 2, 'escena', 'instagram', 'reel', 'game-over-impostora', 'medio', 'Descartada', 'D', true,
               'descartada', 'debil', now())`,
      [ronda],
    )
    ids.push(combinacion)
  }
  return ids
}
