import type pg from "pg"
import { afterAll, beforeEach, describe, expect, it } from "vitest"
import {
  asumir,
  como,
  comoConi,
  comoMantenedor,
  comoOtra,
  comoPostgres,
  comoServicio,
  fallaCon,
  pool,
  type Sesion,
} from "./db"
import { afirmacion, reiniciarHuellas, tema, vec } from "./huellas-comun"

async function limpiar(): Promise<void> {
  await pool.query("delete from public.colecciones")
  await pool.query("delete from public.busquedas")
  await reiniciarHuellas()
}

beforeEach(limpiar)
afterAll(async () => {
  await limpiar()
  await pool.end()
})

async function coleccion(c: pg.PoolClient, nombre: string): Promise<string> {
  const { rows } = await c.query<{ id: string }>("insert into public.colecciones (nombre) values ($1) returning id", [
    nombre,
  ])
  const id = rows[0]?.id
  if (!id) throw new Error(`No se creó la colección ${nombre}`)
  return id
}

async function guardar(c: pg.PoolClient, coleccionId: string, afirmacionId: string, puente: string | null = null) {
  await c.query(
    "insert into public.coleccion_afirmaciones (coleccion_id, afirmacion_id, tema_puente_id) values ($1, $2, $3)",
    [coleccionId, afirmacionId, puente],
  )
}

async function cuantas(c: pg.PoolClient, tabla: "colecciones" | "coleccion_afirmaciones"): Promise<number> {
  const { rows } = await c.query<{ n: number }>(`select count(*)::int as n from public.${tabla}`)
  return rows[0]?.n ?? -1
}

const ANTES = "2026-01-01T00:00:00Z"

async function actualizada(c: pg.PoolClient, id: string): Promise<string> {
  const { rows } = await c.query<{ t: Date }>("select actualizada_en as t from public.colecciones where id = $1", [id])
  return rows[0]?.t.toISOString() ?? ""
}

async function atrasar(c: pg.PoolClient, id: string, vuelta: Sesion = comoConi): Promise<void> {
  await asumir(c, comoPostgres)
  await c.query("update public.colecciones set actualizada_en = $2 where id = $1", [id, ANTES])
  await asumir(c, vuelta)
}

async function ahora(c: pg.PoolClient): Promise<string> {
  const { rows } = await c.query<{ t: Date }>("select now() as t")
  return rows[0]?.t.toISOString() ?? "sin hora"
}

async function idsEn(c: pg.PoolClient, coleccionId: string): Promise<string[]> {
  const { rows } = await c.query<{ afirmacion_id: string }>(
    "select afirmacion_id from public.coleccion_afirmaciones where coleccion_id = $1",
    [coleccionId],
  )
  return rows.map((fila) => fila.afirmacion_id)
}

describe("colecciones and coleccion_afirmaciones", () => {
  it("let Coni create a collection and save a claim with its bridge topic", async () => {
    const puente = await tema("Puente", vec({ 5: 1 }))
    const idea = await afirmacion(null, { texto: "La soledad duele." })
    await como(comoConi, async (c) => {
      const id = await coleccion(c, "Para el lunes")
      await guardar(c, id, idea, puente)
      const { rows } = await c.query(
        "select afirmacion_id, tema_puente_id from public.coleccion_afirmaciones where coleccion_id = $1",
        [id],
      )
      expect(rows).toEqual([{ afirmacion_id: idea, tema_puente_id: puente }])
    })
  })

  it("refuse a repeated name ignoring case and outer spaces, an empty name and one past 120 characters", async () => {
    await como(comoConi, async (c) => {
      await coleccion(c, "Para el lunes")
      const insertar = (nombre: string) => fallaCon(c, "insert into public.colecciones (nombre) values ($1)", [nombre])
      expect((await insertar("  para el LUNES ")).code).toBe("23505")
      expect((await insertar("   ")).code).toBe("23514")
      expect((await insertar("x".repeat(121))).code).toBe("23514")
    })
  })

  it("refuse the same claim twice in one collection", async () => {
    const idea = await afirmacion(null)
    await como(comoConi, async (c) => {
      const id = await coleccion(c, "Una")
      await guardar(c, id, idea)
      const error = await fallaCon(
        c,
        "insert into public.coleccion_afirmaciones (coleccion_id, afirmacion_id) values ($1, $2)",
        [id, idea],
      )
      expect(error.code).toBe("23505")
    })
  })

  it("refuse a claim whose author is still to confirm", async () => {
    const idea = await afirmacion(null)
    await pool.query("update public.afirmaciones set autor_id = null where id = $1", [idea])
    await como(comoConi, async (c) => {
      const id = await coleccion(c, "Una")
      const error = await fallaCon(
        c,
        "insert into public.coleccion_afirmaciones (coleccion_id, afirmacion_id) values ($1, $2)",
        [id, idea],
      )
      expect(error.code).toBe("22023")
      expect(error.message).toBe("autor_por_confirmar")
    })
  })

  it("go away with the collection, the claim or its material; a deleted bridge topic leaves the idea", async () => {
    const puente = await tema("Puente", vec({ 5: 1 }))
    const [a, b, d] = [await afirmacion(null), await afirmacion(null), await afirmacion(null)]
    await como(comoPostgres, async (c) => {
      const id = await coleccion(c, "Una")
      const otra = await coleccion(c, "Otra")
      await guardar(c, id, a, puente)
      await guardar(c, id, b)
      await guardar(c, otra, d)
      await c.query("delete from public.temas where id = $1", [puente])
      const { rows } = await c.query(
        "select tema_puente_id from public.coleccion_afirmaciones where afirmacion_id = $1",
        [a],
      )
      expect(rows).toEqual([{ tema_puente_id: null }])
      await c.query("delete from public.afirmaciones where id = $1", [b])
      expect(await idsEn(c, id)).toEqual([a])

      await c.query("delete from public.colecciones where id = $1", [id])
      expect(await idsEn(c, id)).toEqual([])
      expect(await idsEn(c, otra)).toEqual([d])

      // The cascade from a deleted material also moves the collection's date.
      await atrasar(c, otra, comoPostgres)
      await c.query(
        "delete from public.materiales where id = (select material_id from public.afirmaciones where id = $1)",
        [d],
      )
      expect(await idsEn(c, otra)).toEqual([])
      expect(await actualizada(c, otra)).toBe(await ahora(c))

      expect(await cuantas(c, "coleccion_afirmaciones")).toBe(0)
      expect(await cuantas(c, "colecciones")).toBe(1)
    })
  })

  it("move actualizada_en on rename and on adding or removing a claim, and on nothing else", async () => {
    const idea = await afirmacion(null)
    await como(comoConi, async (c) => {
      const id = await coleccion(c, "Una")
      await atrasar(c, id)
      await guardar(c, id, idea)
      expect(await actualizada(c, id)).toBe(await ahora(c))

      await atrasar(c, id)
      await c.query("delete from public.coleccion_afirmaciones where coleccion_id = $1", [id])
      expect(await actualizada(c, id)).toBe(await ahora(c))

      await atrasar(c, id)
      await c.query("update public.colecciones set nombre = 'Una' where id = $1", [id])
      expect(await actualizada(c, id)).toBe(new Date(ANTES).toISOString())
      await c.query("update public.colecciones set nombre = 'Dos' where id = $1", [id])
      expect(await actualizada(c, id)).toBe(await ahora(c))
    })
  })

  it("let Coni write only the name and the three ids, and never update a saved row", async () => {
    const idea = await afirmacion(null)
    await como(comoConi, async (c) => {
      const id = await coleccion(c, "Una")
      await guardar(c, id, idea)
      const denegado = async (sql: string, params: unknown[] = []) => (await fallaCon(c, sql, params)).code
      expect(await denegado("insert into public.colecciones (nombre, creada_en) values ('X', now())")).toBe("42501")
      expect(await denegado("update public.colecciones set actualizada_en = now() where id = $1", [id])).toBe("42501")
      expect(await denegado("update public.coleccion_afirmaciones set tema_puente_id = null")).toBe("42501")
      expect(
        await denegado(
          "insert into public.coleccion_afirmaciones (coleccion_id, afirmacion_id, agregada_en) values ($1, $2, now())",
          [id, idea],
        ),
      ).toBe("42501")
    })
  })

  it("show WAV, another user and anon nothing, and let them write nothing; the service sees all", async () => {
    const idea = await afirmacion(null)
    await como(comoPostgres, async (c) => {
      const id = await coleccion(c, "De Coni")
      await guardar(c, id, idea)
      for (const sesion of [comoMantenedor, comoOtra]) {
        await asumir(c, sesion)
        expect(await cuantas(c, "colecciones")).toBe(0)
        expect(await cuantas(c, "coleccion_afirmaciones")).toBe(0)
        expect((await fallaCon(c, "insert into public.colecciones (nombre) values ('Mía')")).code).toBe("42501")
        const guardarAjena = "insert into public.coleccion_afirmaciones (coleccion_id, afirmacion_id) values ($1, $2)"
        expect((await fallaCon(c, guardarAjena, [id, idea])).code).toBe("42501")
        // RLS hides her rows, so these deletes touch nothing instead of failing.
        await c.query("delete from public.coleccion_afirmaciones")
        await c.query("delete from public.colecciones")
        await asumir(c, comoPostgres)
        expect(await cuantas(c, "colecciones")).toBe(1)
        expect(await cuantas(c, "coleccion_afirmaciones")).toBe(1)
      }
      await asumir(c, comoPostgres)
      await c.query("set local role anon")
      expect((await fallaCon(c, "select 1 from public.colecciones")).code).toBe("42501")
      expect((await fallaCon(c, "select 1 from public.coleccion_afirmaciones")).code).toBe("42501")
      await asumir(c, comoServicio)
      expect(await cuantas(c, "colecciones")).toBe(1)
    })
  })

  it("record a saved search result as «guardado», only for a claim that was a result", async () => {
    const [idea, otra] = [await afirmacion(null), await afirmacion(null)]
    await como(comoConi, async (c) => {
      const { rows } = await c.query<{ id: string }>(
        `insert into public.busquedas (frase, filtros, ver_ocultas, modo, motivo_modo, con_reranker, costo_usd)
         values ('soledad', '{}', false, 'completo', null, true, 0.0002) returning id`,
      )
      const busqueda = rows[0]?.id ?? ""
      await c.query(
        `insert into public.busqueda_resultados
           (busqueda_id, afirmacion_id, puesto, puesto_sin_reranker, via, similitud, puntaje_reranker, bajo_umbral)
         values ($1, $2, 1, 2, 'ambas', 0.8, 0.9, false)`,
        [busqueda, idea],
      )
      await c.query(
        "insert into public.busqueda_eventos (busqueda_id, afirmacion_id, tipo) values ($1, $2, 'guardado')",
        [busqueda, idea],
      )
      const fuera = await fallaCon(
        c,
        "insert into public.busqueda_eventos (busqueda_id, afirmacion_id, tipo) values ($1, $2, 'guardado')",
        [busqueda, otra],
      )
      expect(fuera.code).toBe("23503")
    })
  })

  it("is in the register as the thirteenth kind of data", async () => {
    const { rows } = await pool.query(
      "select orden, proveedor, pais, regla_de_borrado, plazo_dias from public.inventario_de_datos where clave = 'colecciones'",
    )
    expect(rows).toEqual([
      { orden: 13, proveedor: "Supabase", pais: "Estados Unidos", regla_de_borrado: null, plazo_dias: null },
    ])
  })
})
