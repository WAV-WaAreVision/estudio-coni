import { randomUUID } from "node:crypto"
import type pg from "pg"
import { afterAll, describe, expect, it } from "vitest"
import { CONI, como, comoConi, comoPostgres, comoServicio, fallaCon, pool } from "./db"

afterAll(() => pool.end())

const REGISTRAR = "select public.registrar_atribucion($1::uuid, $2::jsonb)"
const APLICAR = "select count(*)::int as aplicadas from public.aplicar_atribucion($1::uuid, $2::jsonb)"
const REVERTIR = "select revertidas, voces, autores from public.revertir_atribucion($1::uuid[])"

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
  voz: string
  a: string
  b: string
}

/** A symposium-like material: account author, two claims without minute, one confirmed voice of a new person. */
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
  const voz = await uno(
    c,
    `insert into public.voces (material_id, etiqueta, orden, rol, nombre_propuesto, certeza, autor_id, estado, confirmada_en)
     values ($1, 'speaker_1', 1, 'expositor', $2, 'alta', $3, 'confirmada', now()) returning id`,
    [material, `Persona 5e ${s}`, persona],
  )
  return { cuenta, persona, material, voz, a, b }
}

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
      const decisiones = [
        { afirmacion_id: e.a, ubicacion: UBICACION, voz_id: e.voz, autor_id: e.persona },
        { afirmacion_id: e.b, ubicacion: UBICACION, voz_id: null, autor_id: null },
      ]
      const { rows } = await c.query(APLICAR, [e.material, JSON.stringify(decisiones)])
      expect(rows[0].aplicadas).toBe(2)
      expect(await leer(c, e.a)).toEqual({ autor_id: e.persona, voz_id: e.voz, ubicacion: UBICACION })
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
      const d = JSON.stringify([{ afirmacion_id: e.a, ubicacion: UBICACION, voz_id: e.voz, autor_id: e.persona }])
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
      const d = JSON.stringify([{ afirmacion_id: otra.a, ubicacion: UBICACION, voz_id: null, autor_id: null }])
      const { rows } = await c.query(APLICAR, [e.material, d])
      expect(rows[0].aplicadas).toBe(0)
      expect((await leer(c, otra.a)).ubicacion).toEqual({ pagina: null })
    })
  })

  it("is closed to Coni: only the service runs the functions, only maintainers read the table", async () => {
    await como(comoConi, async (c) => {
      const error = await fallaCon(c, REVERTIR, [[randomUUID()]])
      expect(error.code).toBe("42501")
      const { rows } = await c.query("select count(*)::int as n from public.atribuciones")
      expect(rows[0].n).toBe(0)
    })
    await como(comoServicio, async (c) => {
      const { rows } = await c.query(REVERTIR, [[randomUUID()]])
      expect(rows[0]).toEqual({ revertidas: 0, voces: 0, autores: 0 })
    })
  })
})
