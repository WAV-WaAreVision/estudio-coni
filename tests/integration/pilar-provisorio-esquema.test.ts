import { randomUUID } from "node:crypto"
import type pg from "pg"
import { afterAll, describe, expect, it } from "vitest"
import { asumir, CONI, como, comoConi, comoMantenedor, comoOtra, comoPostgres, fallaCon, pool } from "./db"

afterAll(() => pool.end())

const CENTROIDE = `[${Array.from({ length: 1024 }, () => "0.1").join(",")}]`

interface Escena {
  autor: string
  material: string
  /** Mujeres líderes (LinkedIn), Game Over Impostora and the TDAH layer (Instagram). */
  cercano: string
  /** Diagnóstico doble (LinkedIn). */
  real: string
  /** Merged into `cercano`, with Mi nueva partida (Instagram). */
  fusionado: string
  /** No claims and no pillars: deleted by a test. */
  suelto: string
}

interface Extra {
  tema?: string | null
  provisorio?: string | null
  parecido?: number | null
  gancho?: string | null
  excluida?: boolean
}

async function uno(c: pg.PoolClient, sql: string, params: unknown[] = []): Promise<string> {
  const { rows } = await c.query<{ id: string }>(sql, params)
  const id = rows[0]?.id
  if (!id) throw new Error(`No se creó: ${sql.slice(0, 60)}`)
  return id
}

/** As postgres, inside the test's transaction. */
async function sembrar(c: pg.PoolClient): Promise<Escena> {
  const sufijo = randomUUID().slice(0, 8)
  const autor = await uno(c, "insert into public.autores (nombre, tipo) values ($1, 'persona') returning id", [
    `Autora provisoria ${sufijo}`,
  ])
  const material = await uno(
    c,
    `insert into public.materiales (titulo, tipo, autor_id, rol, texto_pegado, declaracion_sin_pacientes_en, subido_por, estado)
     values ($1, 'documento', $2, 'referente', 'texto', now(), $3, 'listo') returning id`,
    [`Material provisorio ${sufijo}`, autor, CONI],
  )
  const tema = (nombre: string, fusionadoEn: string | null = null) =>
    uno(
      c,
      "insert into public.temas (nombre, centroide, fusionado_en) values ($1, $2::extensions.vector, $3) returning id",
      [`${nombre} ${sufijo}`, CENTROIDE, fusionadoEn],
    )
  const cercano = await tema("Tema cercano")
  const real = await tema("Tema real")
  const fusionado = await tema("Tema fusionado", cercano)
  const suelto = await tema("Tema suelto")
  await c.query(
    `insert into public.tema_pilares (tema_id, pilar_id, red, es_capa, fuerza, origen)
     select f.tema_id, cat.id, cat.red, cat.es_capa, f.fuerza, 'coni'
       from (values ($1::uuid, 'mujeres-lideres', 'alta'), ($1::uuid, 'game-over-impostora', 'alta'),
                    ($1::uuid, 'capa-tdah', null), ($2::uuid, 'diagnostico-doble', 'alta'),
                    ($3::uuid, 'mi-nueva-partida', 'alta')) as f (tema_id, slug, fuerza)
       join public.categorias cat on cat.slug = f.slug`,
    [cercano, real, fusionado],
  )
  return { autor, material, cercano, real, fusionado, suelto }
}

function afirmacion(c: pg.PoolClient, e: Escena, extra: Extra = {}): Promise<string> {
  return uno(
    c,
    `insert into public.afirmaciones
       (material_id, autor_id, tramo, ubicacion, texto, cita, tipo, evidencia, tema_id, tema_provisorio_id,
        parecido_provisorio, gancho, excluida)
     values ($1, $2, 0, '{"pagina":1}'::jsonb, 'Una idea', 'cita', 'dato', 'estudio', $3, $4, $5, $6, $7) returning id`,
    [
      e.material,
      e.autor,
      extra.tema ?? null,
      extra.provisorio ?? null,
      extra.parecido ?? null,
      extra.gancho ?? null,
      extra.excluida ?? false,
    ],
  )
}

async function provisorioDe(c: pg.PoolClient, id: string) {
  const { rows } = await c.query<{ tema_provisorio_id: string | null; parecido_provisorio: number | null }>(
    "select tema_provisorio_id, parecido_provisorio from public.afirmaciones where id = $1",
    [id],
  )
  return rows[0]
}

interface FilaProvisoria {
  red: string
  nombre: string
  principal: boolean
  parecido: number
}

const provisoriosDe = async (c: pg.PoolClient, id: string) =>
  (
    await c.query<FilaProvisoria>(
      `select red, nombre, principal, parecido from public.pilares_provisorios
        where afirmacion_id = $1 order by red, nombre`,
      [id],
    )
  ).rows

const pilaresDelGancho = async (c: pg.PoolClient, id: string) => {
  const { rows } = await c.query<{ pilares: { red: string; nombre: string; provisorio: boolean }[] }>(
    "select pilares from public.biblioteca_de_ganchos where afirmacion_id = $1",
    [id],
  )
  return rows[0]?.pilares.map((p) => [p.red, p.nombre, p.provisorio])
}

describe("afirmaciones.tema_provisorio_id", () => {
  it("drops the provisional topic and its score when the claim enters a topic", async () => {
    await como(comoPostgres, async (c) => {
      const e = await sembrar(c)
      const id = await afirmacion(c, e, { provisorio: e.cercano, parecido: 0.6 })
      await c.query("update public.afirmaciones set tema_id = $2 where id = $1", [id, e.real])
      expect(await provisorioDe(c, id)).toEqual({ tema_provisorio_id: null, parecido_provisorio: null })
    })
  })

  it("refuses a score without its topic, a topic without its score, and a provisional topic beside a real one", async () => {
    await como(comoPostgres, async (c) => {
      const e = await sembrar(c)
      const valores = (extra: Extra) => [
        e.material,
        e.autor,
        extra.tema ?? null,
        extra.provisorio ?? null,
        extra.parecido ?? null,
      ]
      const insertar = `insert into public.afirmaciones
          (material_id, autor_id, tramo, ubicacion, texto, cita, tipo, evidencia, tema_id, tema_provisorio_id,
           parecido_provisorio)
        values ($1, $2, 0, '{"pagina":1}'::jsonb, 'Una idea', 'cita', 'dato', 'estudio', $3, $4, $5)`
      expect((await fallaCon(c, insertar, valores({ parecido: 0.6 }))).code).toBe("23514")
      expect((await fallaCon(c, insertar, valores({ provisorio: e.cercano }))).code).toBe("23514")
      expect((await fallaCon(c, insertar, valores({ tema: e.real, provisorio: e.cercano, parecido: 0.6 }))).code).toBe(
        "23514",
      )
    })
  })

  it("drops the score with its topic when that topic is deleted", async () => {
    await como(comoPostgres, async (c) => {
      const e = await sembrar(c)
      const id = await afirmacion(c, e, { provisorio: e.suelto, parecido: 0.55 })
      await c.query("delete from public.temas where id = $1", [e.suelto])
      expect(await provisorioDe(c, id)).toEqual({ tema_provisorio_id: null, parecido_provisorio: null })
    })
  })

  it("drops the provisional topic when that topic is merged, and leaves the other claims alone", async () => {
    await como(comoPostgres, async (c) => {
      const e = await sembrar(c)
      const delFusionado = await afirmacion(c, e, { provisorio: e.suelto, parecido: 0.55 })
      const otra = await afirmacion(c, e, { provisorio: e.cercano, parecido: 0.6 })
      await c.query("update public.temas set fusionado_en = $2 where id = $1", [e.suelto, e.cercano])
      expect(await provisorioDe(c, delFusionado)).toEqual({ tema_provisorio_id: null, parecido_provisorio: null })
      expect(await provisorioDe(c, otra)).toEqual({ tema_provisorio_id: e.cercano, parecido_provisorio: 0.6 })
    })
  })

  it("is not a foreign key, so temas keeps a single relationship with afirmaciones", async () => {
    await como(comoPostgres, async (c) => {
      const { rows } = await c.query<{ n: number }>(
        `select count(*)::int as n from pg_constraint
          where contype = 'f' and conrelid = 'public.afirmaciones'::regclass and confrelid = 'public.temas'::regclass`,
      )
      expect(rows).toEqual([{ n: 1 }])
    })
  })
})

describe("asignar_temas_provisorios", () => {
  it("is executed by the service role only, as security definer with an empty search_path", async () => {
    await como(comoPostgres, async (c) => {
      const firma = "public.asignar_temas_provisorios(numeric)"
      const { rows } = await c.query(
        `select has_function_privilege('anon', $1, 'execute') as anon,
                has_function_privilege('authenticated', $1, 'execute') as sesion,
                has_function_privilege('service_role', $1, 'execute') as servicio,
                p.prosecdef as definer, p.proconfig as config
           from pg_proc p where p.oid = $1::regprocedure`,
        [firma],
      )
      expect(rows).toEqual([{ anon: false, sesion: false, servicio: true, definer: true, config: ['search_path=""'] }])
    })
  })
})

describe("calibraciones_de_parecido.pilar_provisorio", () => {
  it("is 0.5 in version 1 and by default, and stays between 0 and 1", async () => {
    await como(comoPostgres, async (c) => {
      const inicial = await c.query<{ p: number }>(
        "select pilar_provisorio::float8 as p from public.calibraciones_de_parecido where version = 1",
      )
      expect(inicial.rows).toEqual([{ p: 0.5 }])
      const nueva = await c.query<{ p: number }>(
        `insert into public.calibraciones_de_parecido (version, modelo, tema, grupo, fusion, puente_min, puente_max, motivo)
         values (2, 'voyage-4', 0.6, 0.6, 0.6, 0.4, 0.6, 'x') returning pilar_provisorio::float8 as p`,
      )
      expect(nueva.rows).toEqual([{ p: 0.5 }])
      const fuera = await fallaCon(
        c,
        `insert into public.calibraciones_de_parecido
           (version, modelo, tema, grupo, fusion, puente_min, puente_max, pilar_provisorio, motivo)
         values (3, 'voyage-4', 0.6, 0.6, 0.6, 0.4, 0.6, 1.5, 'x')`,
      )
      expect(fuera.code).toBe("23514")
    })
  })
})

describe("pilares_provisorios", () => {
  it("gives one row per network and pillar of the nearest topic, without layers", async () => {
    await como(comoPostgres, async (c) => {
      const e = await sembrar(c)
      const id = await afirmacion(c, e, { provisorio: e.cercano, parecido: 0.61 })
      await asumir(c, comoConi)
      expect(await provisoriosDe(c, id)).toEqual([
        { red: "instagram", nombre: "Game Over Impostora", principal: true, parecido: 0.61 },
        { red: "linkedin", nombre: "Mujeres líderes", principal: true, parecido: 0.61 },
      ])
    })
  })

  it("leaves out a merged nearest topic and a hidden claim", async () => {
    await como(comoPostgres, async (c) => {
      const e = await sembrar(c)
      const deFusionado = await afirmacion(c, e, { provisorio: e.fusionado, parecido: 0.7 })
      const oculta = await afirmacion(c, e, { provisorio: e.cercano, parecido: 0.7, excluida: true })
      await asumir(c, comoConi)
      expect(await provisoriosDe(c, deFusionado)).toEqual([])
      expect(await provisoriosDe(c, oculta)).toEqual([])
    })
  })

  it("is read by Coni and the maintainer, by no one else", async () => {
    await como(comoPostgres, async (c) => {
      const e = await sembrar(c)
      const id = await afirmacion(c, e, { provisorio: e.cercano, parecido: 0.61 })
      await asumir(c, comoMantenedor)
      expect(await provisoriosDe(c, id)).toHaveLength(2)
      await asumir(c, comoOtra)
      expect(await provisoriosDe(c, id)).toEqual([])
    })
  })
})

describe("biblioteca_de_ganchos with provisional pillars", () => {
  it("falls back to the nearest topic's pillars, marked provisional, only for a hook without topic", async () => {
    await como(comoPostgres, async (c) => {
      const e = await sembrar(c)
      const provisoria = await afirmacion(c, e, { provisorio: e.cercano, parecido: 0.61, gancho: "Gancho sin tema" })
      const conTema = await afirmacion(c, e, { tema: e.real, gancho: "Gancho con tema" })
      await asumir(c, comoConi)
      expect(await pilaresDelGancho(c, provisoria)).toEqual([
        ["instagram", "Game Over Impostora", true],
        ["linkedin", "Mujeres líderes", true],
      ])
      expect(await pilaresDelGancho(c, conTema)).toEqual([["linkedin", "Diagnóstico doble", false]])
    })
  })

  it("shows no pillar when the nearest topic was merged", async () => {
    await como(comoPostgres, async (c) => {
      const e = await sembrar(c)
      const id = await afirmacion(c, e, { provisorio: e.fusionado, parecido: 0.7, gancho: "Gancho de un fusionado" })
      await asumir(c, comoConi)
      expect(await pilaresDelGancho(c, id)).toEqual([])
    })
  })
})
