import { randomUUID } from "node:crypto"
import type pg from "pg"
import { afterAll, describe, expect, it } from "vitest"
import { asumir, CONI, como, comoConi, comoMantenedor, comoPostgres, comoServicio, fallaCon, pool } from "./db"

afterAll(() => pool.end())

const REGISTRAR = "select public.registrar_atribucion($1::uuid, $2::jsonb)"
const APLICAR = "select count(*)::int as aplicadas from public.aplicar_atribucion($1::uuid, $2::jsonb)"
const REVERTIR = "select revertidas, voces, autores from public.revertir_atribucion($1::uuid[])"
const GUARDAR = "select etiqueta, autor_id, estado from public.guardar_voces_de_atribucion($1::uuid, $2::jsonb)"
const BORRAR_SUELTOS = "select public.borrar_autores_sueltos_de_atribucion() as n"
const AUTOR_DE_NOMBRE = "select id, nombre, tipo, borrado from public.autor_de_nombre($1)"

async function uno(c: pg.PoolClient, sql: string, params: unknown[] = []): Promise<string> {
  const { rows } = await c.query<{ id: string }>(sql, params)
  const id = rows[0]?.id
  if (!id) throw new Error(`No se creó: ${sql.slice(0, 60)}`)
  return id
}

interface Escena {
  cuenta: string
  persona: string
  material: string
  a: string
  b: string
}

/** A symposium-like material as prod has it before 5e: account author, two claims without minute, no voices. */
async function sembrar(c: pg.PoolClient): Promise<Escena> {
  const s = randomUUID().slice(0, 8)
  const cuenta = await uno(c, "insert into public.autores (nombre, tipo) values ($1, 'cuenta') returning id", [
    `Cuenta 5e ${s}`,
  ])
  const persona = await uno(c, "insert into public.autores (nombre, tipo) values ($1, 'persona') returning id", [
    `Persona 5e ${s}`,
  ])
  const material = await uno(
    c,
    `insert into public.materiales (titulo, tipo, autor_id, rol, texto_pegado, declaracion_sin_pacientes_en, subido_por, estado)
     values ($1, 'link', $2, 'referente', 'texto', now(), $3, 'listo') returning id`,
    [`Simposio 5e ${s}`, cuenta, CONI],
  )
  const afirmacion = (texto: string) =>
    uno(
      c,
      `insert into public.afirmaciones (material_id, autor_id, tramo, ubicacion, texto, cita, tipo, evidencia, publico, dolor, emocion)
       values ($1, $2, 0, '{"pagina":null}'::jsonb, $3, 'cita', 'dato', 'estudio', 'líderes', 'sobrecarga', 'alivio') returning id`,
      [material, cuenta, texto],
    )
  const a = await afirmacion("Primera")
  const b = await afirmacion("Segunda")
  return { cuenta, persona, material, a, b }
}

interface Voz {
  etiqueta?: string
  rol?: string
  estado?: string
  autor: string | null
}

/** A voice of the material, as aplicar's guardar_voces leaves it (by default confirmed, a speaker with an author). */
const voz = (c: pg.PoolClient, material: string, v: Voz) =>
  uno(
    c,
    `insert into public.voces (material_id, etiqueta, orden, rol, nombre_propuesto, certeza, autor_id, estado, confirmada_en)
     values ($1, $2, 1, $3, 'Alguien', 'alta', $4, $5, case when $5 = 'confirmada' then now() end) returning id`,
    [material, v.etiqueta ?? "speaker_1", v.rol ?? "expositor", v.autor, v.estado ?? "confirmada"],
  )

const persona = (c: pg.PoolClient, nombre: string, creado = "now()") =>
  uno(c, `insert into public.autores (nombre, tipo, creado_en) values ($1, 'persona', ${creado}) returning id`, [
    `${nombre} ${randomUUID().slice(0, 8)}`,
  ])

/** What guardar_voces_de_atribucion leaves for an author it created. */
const registrarAutor = (c: pg.PoolClient, autor: string, material: string) =>
  c.query("insert into public.atribucion_autores (autor_id, material_id) values ($1, $2)", [autor, material])

const contar = (c: pg.PoolClient, sql: string, params: unknown[]) =>
  c.query<{ n: number }>(sql, params).then((r) => r.rows[0]?.n)

const vocesDe = (c: pg.PoolClient, material: string) =>
  contar(c, "select count(*)::int as n from public.voces where material_id = $1", [material])

const fila = (afirmacion: string, clase: string) => ({
  afirmacion_id: afirmacion,
  clase,
  puntaje: 0.9,
  segundo_puntaje: 0.1,
  etiqueta: "speaker_1",
  segundo: 100,
  hasta: 110,
})

const UBICACION = { segundo: 100, hasta: 110, hablante: "speaker_1", pista: "voz" }

const leer = (c: pg.PoolClient, id: string) =>
  c
    .query<{ autor_id: string; voz_id: string | null; ubicacion: unknown }>(
      "select autor_id, voz_id, ubicacion from public.afirmaciones where id = $1",
      [id],
    )
    .then((r) => r.rows[0])

describe("atribuciones", () => {
  it("records each claim's original voice, author and location once, even if the test run repeats", async () => {
    await como(comoPostgres, async (c) => {
      const e = await sembrar(c)
      await c.query(REGISTRAR, [e.material, JSON.stringify([fila(e.a, "dudoso")])])
      await c.query("update public.afirmaciones set autor_id = $1 where id = $2", [e.persona, e.a])
      await c.query(REGISTRAR, [e.material, JSON.stringify([fila(e.a, "seguro")])])
      const { rows } = await c.query(
        "select clase, autor_anterior, ubicacion_anterior from public.atribuciones where afirmacion_id = $1",
        [e.a],
      )
      expect(rows).toEqual([{ clase: "seguro", autor_anterior: e.cuenta, ubicacion_anterior: { pagina: null } }])
    })
  })

  it("applies author, voice and minute, or only the minute, and the round trip restores the claims", async () => {
    await como(comoPostgres, async (c) => {
      const e = await sembrar(c)
      await c.query(REGISTRAR, [e.material, JSON.stringify([fila(e.a, "seguro"), fila(e.b, "seguro")])])
      const antes = [await leer(c, e.a), await leer(c, e.b)]
      const v = await voz(c, e.material, { autor: e.persona })
      await registrarAutor(c, e.persona, e.material)
      const decisiones = [
        { afirmacion_id: e.a, ubicacion: UBICACION, voz_id: v },
        { afirmacion_id: e.b, ubicacion: UBICACION, voz_id: null },
      ]
      const { rows } = await c.query(APLICAR, [e.material, JSON.stringify(decisiones)])
      expect(rows[0].aplicadas).toBe(2)
      expect(await leer(c, e.a)).toEqual({ autor_id: e.persona, voz_id: v, ubicacion: UBICACION })
      expect(await leer(c, e.b)).toEqual({ autor_id: e.cuenta, voz_id: null, ubicacion: UBICACION })
      const r = await c.query(REVERTIR, [[e.material]])
      expect(r.rows[0]).toEqual({ revertidas: 2, voces: 1, autores: 1 })
      expect([await leer(c, e.a), await leer(c, e.b)]).toEqual(antes)
      const quedan = await c.query("select count(*)::int as n from public.atribuciones where material_id = $1", [
        e.material,
      ])
      expect(quedan.rows[0].n).toBe(0)
    })
  })

  it("a second apply after nothing changed touches no claim", async () => {
    await como(comoPostgres, async (c) => {
      const e = await sembrar(c)
      await c.query(REGISTRAR, [e.material, JSON.stringify([fila(e.a, "seguro")])])
      const v = await voz(c, e.material, { autor: e.persona })
      const d = JSON.stringify([{ afirmacion_id: e.a, ubicacion: UBICACION, voz_id: v }])
      await c.query(APLICAR, [e.material, d])
      const { rows } = await c.query(APLICAR, [e.material, d])
      expect(rows[0].aplicadas).toBe(0)
    })
  })

  it("never touches a claim of another material", async () => {
    await como(comoPostgres, async (c) => {
      const e = await sembrar(c)
      const otra = await sembrar(c)
      await c.query(REGISTRAR, [e.material, JSON.stringify([fila(e.a, "seguro")])])
      const d = JSON.stringify([{ afirmacion_id: otra.a, ubicacion: UBICACION, voz_id: null }])
      const { rows } = await c.query(APLICAR, [e.material, d])
      expect(rows[0].aplicadas).toBe(0)
      expect((await leer(c, otra.a)).ubicacion).toEqual({ pagina: null })
    })
  })

  it("takes the author from the voice, never from the caller, with the rule of contar_afirmaciones_de_voces", async () => {
    await como(comoPostgres, async (c) => {
      const e = await sembrar(c)
      const tercera = await uno(
        c,
        `insert into public.afirmaciones (material_id, autor_id, tramo, ubicacion, texto, cita, tipo, evidencia, publico, dolor, emocion)
         values ($1, $2, 0, '{"pagina":null}'::jsonb, 'Tercera', 'cita', 'dato', 'estudio', 'líderes', 'sobrecarga', 'alivio')
         returning id`,
        [e.material, e.cuenta],
      )
      await c.query(REGISTRAR, [
        e.material,
        JSON.stringify([fila(e.a, "seguro"), fila(e.b, "seguro"), fila(tercera, "seguro")]),
      ])
      const confirmada = await voz(c, e.material, { etiqueta: "speaker_1", autor: e.persona })
      const propuesta = await voz(c, e.material, { etiqueta: "speaker_2", estado: "propuesta", autor: e.persona })
      const publico = await voz(c, e.material, { etiqueta: "speaker_3", rol: "publico", autor: null })
      const otro = await persona(c, "Impostor")
      const decisiones = [
        { afirmacion_id: e.a, ubicacion: UBICACION, voz_id: confirmada, autor_id: otro },
        { afirmacion_id: e.b, ubicacion: UBICACION, voz_id: propuesta, autor_id: otro },
        { afirmacion_id: tercera, ubicacion: UBICACION, voz_id: publico, autor_id: otro },
      ]
      await c.query(APLICAR, [e.material, JSON.stringify(decisiones)])
      expect((await leer(c, e.a)).autor_id).toBe(e.persona)
      expect((await leer(c, e.b)).autor_id).toBeNull()
      expect((await leer(c, tercera)).autor_id).toBeNull()
    })
  })

  it("refuses a voice of another material and writes nothing", async () => {
    await como(comoPostgres, async (c) => {
      const e = await sembrar(c)
      const otra = await sembrar(c)
      await c.query(REGISTRAR, [e.material, JSON.stringify([fila(e.a, "seguro")])])
      const ajena = await voz(c, otra.material, { autor: otra.persona })
      const d = JSON.stringify([{ afirmacion_id: e.a, ubicacion: UBICACION, voz_id: ajena }])
      const error = await fallaCon(c, APLICAR, [e.material, d])
      expect(error.message).toBe("voz_de_otro_material")
      expect((await leer(c, e.a)).ubicacion).toEqual({ pagina: null })
    })
  })

  it("refuses to record a material that already has voices", async () => {
    await como(comoPostgres, async (c) => {
      const e = await sembrar(c)
      await voz(c, e.material, { autor: e.persona })
      const error = await fallaCon(c, REGISTRAR, [e.material, JSON.stringify([fila(e.a, "seguro")])])
      expect(error.message).toBe("material_con_voces")
      expect(
        await contar(c, "select count(*)::int as n from public.atribuciones where material_id = $1", [e.material]),
      ).toBe(0)
    })
  })

  it("a revert of a material it never recorded, or a second revert, touches nothing", async () => {
    await como(comoPostgres, async (c) => {
      const e = await sembrar(c)
      const ajena = await voz(c, e.material, { autor: e.persona })
      const antes = await leer(c, e.a)
      expect((await c.query(REVERTIR, [[e.material]])).rows[0]).toEqual({ revertidas: 0, voces: 0, autores: 0 })
      expect(await vocesDe(c, e.material)).toBe(1)
      expect(await leer(c, e.a)).toEqual(antes)

      const otra = await sembrar(c)
      await c.query(REGISTRAR, [otra.material, JSON.stringify([fila(otra.a, "seguro")])])
      const v = await voz(c, otra.material, { autor: otra.persona })
      await c.query(APLICAR, [
        otra.material,
        JSON.stringify([{ afirmacion_id: otra.a, ubicacion: UBICACION, voz_id: v }]),
      ])
      await c.query(REVERTIR, [[otra.material]])
      const deConi = await voz(c, otra.material, { autor: otra.cuenta })
      expect((await c.query(REVERTIR, [[otra.material, e.material]])).rows[0]).toEqual({
        revertidas: 0,
        voces: 0,
        autores: 0,
      })
      expect(
        await contar(c, "select count(*)::int as n from public.voces where id = any($1::uuid[])", [[ajena, deConi]]),
      ).toBe(2)
    })
  })

  it("a revert skips claims already as they were", async () => {
    await como(comoPostgres, async (c) => {
      const e = await sembrar(c)
      await c.query(REGISTRAR, [e.material, JSON.stringify([fila(e.a, "seguro"), fila(e.b, "seguro")])])
      await c.query(APLICAR, [e.material, JSON.stringify([{ afirmacion_id: e.a, ubicacion: UBICACION, voz_id: null }])])
      expect((await c.query(REVERTIR, [[e.material]])).rows[0]).toEqual({ revertidas: 1, voces: 0, autores: 0 })
    })
  })

  it("a revert deletes only the authors 5e recorded and nothing uses, never one made by hand", async () => {
    await como(comoPostgres, async (c) => {
      const e = await sembrar(c)
      const aMano = await persona(c, "A mano")
      const usado = await persona(c, "Usado")
      await uno(
        c,
        `insert into public.materiales (titulo, tipo, autor_id, rol, texto_pegado, declaracion_sin_pacientes_en, subido_por, estado)
         values ('Otro', 'link', $1, 'referente', 'texto', now(), $2, 'listo') returning id`,
        [usado, CONI],
      )
      await c.query(REGISTRAR, [e.material, JSON.stringify([fila(e.a, "seguro")])])
      await voz(c, e.material, { etiqueta: "speaker_1", autor: e.persona })
      await voz(c, e.material, { etiqueta: "speaker_2", autor: aMano })
      await voz(c, e.material, { etiqueta: "speaker_3", autor: usado })
      await registrarAutor(c, e.persona, e.material)
      await registrarAutor(c, usado, e.material)
      expect((await c.query(REVERTIR, [[e.material]])).rows[0]).toEqual({ revertidas: 0, voces: 3, autores: 1 })
      expect(
        await contar(c, "select count(*)::int as n from public.autores where id = any($1::uuid[])", [
          [e.persona, aMano, usado],
        ]),
      ).toBe(2)
      // Still recorded: once the other material lets it go, a later clean-up deletes it.
      expect(
        await contar(c, "select count(*)::int as n from public.atribucion_autores where autor_id = $1", [usado]),
      ).toBe(1)
    })
  })

  it("guardar_voces_de_atribucion records the authors it created, not those that existed", async () => {
    await como(comoPostgres, async (c) => {
      const e = await sembrar(c)
      const previo = await persona(c, "Previo", "now() - interval '1 minute'")
      const { rows: previos } = await c.query("select nombre from public.autores where id = $1", [previo])
      await c.query(REGISTRAR, [e.material, JSON.stringify([fila(e.a, "seguro")])])
      const nuevo = `Nuevo ${randomUUID().slice(0, 8)}`
      const vozCon = (etiqueta: string, crear: string) => ({
        etiqueta,
        rol: "expositor",
        nombre_propuesto: crear,
        nombre_de_claude: false,
        certeza: "alta",
        estado: "confirmada",
        autor_id: null,
        crear,
      })
      const { rows } = await c.query(GUARDAR, [
        e.material,
        JSON.stringify([vozCon("speaker_1", nuevo), vozCon("speaker_2", previos[0].nombre)]),
      ])
      expect(rows.map((r) => [r.etiqueta, r.estado])).toEqual([
        ["speaker_1", "confirmada"],
        ["speaker_2", "confirmada"],
      ])
      const { rows: registrados } = await c.query(
        "select au.nombre from public.atribucion_autores r join public.autores au on au.id = r.autor_id where r.material_id = $1",
        [e.material],
      )
      expect(registrados).toEqual([{ nombre: nuevo }])
    })
  })

  it("guardar_voces_de_atribucion refuses a material 5e never recorded", async () => {
    await como(comoPostgres, async (c) => {
      const e = await sembrar(c)
      const error = await fallaCon(c, GUARDAR, [e.material, "[]"])
      expect(error.message).toBe("material_sin_atribucion")
    })
  })

  it("borrar_autores_sueltos_de_atribucion deletes the recorded authors nothing uses", async () => {
    await como(comoPostgres, async (c) => {
      const e = await sembrar(c)
      const suelto = await persona(c, "Suelto")
      await registrarAutor(c, suelto, e.material)
      await registrarAutor(c, e.persona, e.material)
      await voz(c, e.material, { autor: e.persona })
      expect((await c.query(BORRAR_SUELTOS)).rows[0].n).toBe(1)
      expect(
        await contar(c, "select count(*)::int as n from public.autores where id = any($1::uuid[])", [
          [suelto, e.persona],
        ]),
      ).toBe(1)
    })
  })

  it("autor_de_nombre finds an author as guardar_voces would, and says when the name is taken by a deleted one", async () => {
    await como(comoPostgres, async (c) => {
      const s = randomUUID().slice(0, 8)
      const id = await uno(
        c,
        "insert into public.autores (nombre, tipo, alias) values ($1, 'institucion', $2) returning id",
        [`Clínica ${s}`, [`La Clínica ${s}`]],
      )
      expect((await c.query(AUTOR_DE_NOMBRE, [`  la CLINICA ${s} `])).rows).toEqual([
        { id, nombre: `Clínica ${s}`, tipo: "institucion", borrado: false },
      ])
      const borrado = await uno(
        c,
        "insert into public.autores (nombre, tipo, borrar_desde) values ($1, 'persona', now()) returning id",
        [`Borrada ${s}`],
      )
      expect((await c.query(AUTOR_DE_NOMBRE, [`Borrada ${s}`])).rows).toEqual([
        { id: borrado, nombre: `Borrada ${s}`, tipo: "persona", borrado: true },
      ])
      expect((await c.query(AUTOR_DE_NOMBRE, [`Nadie ${s}`])).rows).toEqual([])
    })
  })

  it("is closed to Coni: only the service runs the functions, only maintainers read the table", async () => {
    await como(comoPostgres, async (c) => {
      const e = await sembrar(c)
      await c.query(REGISTRAR, [e.material, JSON.stringify([fila(e.a, "seguro")])])
      await asumir(c, comoMantenedor)
      expect(
        await contar(c, "select count(*)::int as n from public.atribuciones where material_id = $1", [e.material]),
      ).toBe(1)
      await asumir(c, comoConi)
      expect(await contar(c, "select count(*)::int as n from public.atribuciones", [])).toBe(0)
      expect(await contar(c, "select count(*)::int as n from public.atribucion_autores", [])).toBe(0)
      for (const [sql, params] of [
        [REGISTRAR, [e.material, "[]"]],
        [APLICAR, [e.material, "[]"]],
        [REVERTIR, [[e.material]]],
        [GUARDAR, [e.material, "[]"]],
        [BORRAR_SUELTOS, []],
        [AUTOR_DE_NOMBRE, ["x"]],
      ] as const) {
        const error = await fallaCon(c, sql, [...params])
        expect(error.code).toBe("42501")
      }
    })
    await como(comoServicio, async (c) => {
      const { rows } = await c.query(REVERTIR, [[randomUUID()]])
      expect(rows[0]).toEqual({ revertidas: 0, voces: 0, autores: 0 })
    })
  })
})
