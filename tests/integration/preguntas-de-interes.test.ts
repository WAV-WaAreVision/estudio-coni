import type pg from "pg"
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest"
import { asumir, como, comoConi, comoMantenedor, comoPostgres, fallaCon, pool } from "./db"
import { limpiarFusiones, tema, vec } from "./fusiones-comun"

afterAll(() => pool.end())
const limpiar = async () => {
  await pool.query("delete from public.lotes_de_preguntas")
  await limpiarFusiones()
}
beforeEach(limpiar)
afterEach(limpiar)

const calificar = (c: pg.PoolClient, temaId: string, red: string, nivel: string) =>
  c.query("select public.calificar_tema($1, $2, $3)", [temaId, red, nivel])

interface Item {
  posicion: number
  tema_id: string
  red: string
  estado: string
}
const leer = async (c: pg.PoolClient) =>
  (await c.query<Item>("select posicion, tema_id, red, estado from public.preguntas_de_la_semana()")).rows

async function escena(c: pg.PoolClient) {
  for (let i = 0; i < 10; i++) {
    await calificar(c, await tema(`Base ${i}`, vec({ 0: 1, [10 + i]: 0.05 * (i + 1) })), "linkedin", "alto")
  }
  const cerca = await tema("Cerca", vec({ 0: 1, 1: 0.1 }))
  const lejos = await tema("Lejos", vec({ 500: 1 }))
  return { cerca, lejos }
}

describe("preguntas_de_la_semana", () => {
  it("builds the batch once a week with guesses and new territory, only in networks with 10 ratings", async () => {
    await como(comoConi, async (c) => {
      const { cerca, lejos } = await escena(c)
      const items = await leer(c)
      expect(items.map((i) => [i.tema_id, i.red, i.estado])).toEqual([
        [cerca, "linkedin", "pendiente"],
        [lejos, "linkedin", "pendiente"],
      ])
      await tema("Llegó después", vec({ 0: 1, 2: 0.1 }))
      expect((await leer(c)).length).toBe(2)
    })
  })

  it("marks an item answered from the page, rated elsewhere or merged", async () => {
    await como(comoConi, async (c) => {
      const { cerca, lejos } = await escena(c)
      await leer(c)
      await c.query("select public.calificar_tema($1, 'linkedin', 'alto', 'preguntas')", [cerca])
      await calificar(c, lejos, "linkedin", "bajo")
      expect((await leer(c)).map((i) => i.estado)).toEqual(["respondida", "calificada"])
    })
  })

  it("marks an item no_esta when its topic was merged", async () => {
    await como(comoConi, async (c) => {
      const { cerca, lejos } = await escena(c)
      await leer(c)
      await asumir(c, comoPostgres)
      await c.query("update public.temas set fusionado_en = $1 where id = $2", [cerca, lejos])
      await asumir(c, comoConi)
      expect((await leer(c)).map((i) => i.estado)).toEqual(["pendiente", "no_esta"])
    })
  })

  it("an empty batch stays empty all week", async () => {
    await como(comoConi, async (c) => {
      expect(await leer(c)).toEqual([])
      await escena(c)
      expect(await leer(c)).toEqual([])
    })
  })

  it("carries last week's unanswered items first", async () => {
    await como(comoConi, async (c) => {
      const { cerca } = await escena(c)
      await asumir(c, comoPostgres)
      const { rows } = await c.query<{ id: string }>(
        "insert into public.lotes_de_preguntas (semana) values (date_trunc('week', now() at time zone 'America/Santiago')::date - 7) returning id",
      )
      await c.query(
        "insert into public.lote_de_preguntas_items (lote_id, posicion, tema_id, red) values ($1, 1, $2, 'linkedin')",
        [rows[0]?.id, cerca],
      )
      await asumir(c, comoConi)
      expect((await leer(c))[0]?.tema_id).toBe(cerca)
    })
  })

  it("is only Coni's", async () => {
    await como(comoMantenedor, async (c) => {
      const error = await fallaCon(c, "select * from public.preguntas_de_la_semana()")
      expect([error.code, error.message]).toEqual(["42501", "solo_coni"])
    })
  })
})
