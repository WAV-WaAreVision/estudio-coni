import type pg from "pg"
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest"
import { asumir, como, comoConi, comoMantenedor, comoOtra, comoPostgres, fallaCon, pool } from "./db"
import { limpiarFusiones, tema, vec } from "./fusiones-comun"

afterAll(() => pool.end())
beforeEach(limpiarFusiones)
afterEach(limpiarFusiones)

const calificar = (c: pg.PoolClient, temaId: string, red: string, nivel: string) =>
  c.query("select public.calificar_tema($1, $2, $3)", [temaId, red, nivel])

async function historial(c: pg.PoolClient, temaId: string, red: string): Promise<string[]> {
  await asumir(c, comoPostgres)
  const { rows } = await c.query<{ nivel: string; origen: string }>(
    "select nivel, origen from public.tema_calificaciones where tema_id = $1 and red = $2 order by creada_en, id",
    [temaId, red],
  )
  return rows.map((r) => `${r.nivel}:${r.origen}`)
}

async function vigente(c: pg.PoolClient, temaId: string, red: string): Promise<string | null> {
  await asumir(c, comoPostgres)
  const { rows } = await c.query<{ nivel: string }>(
    "select nivel from public.tema_interes_vigente where tema_id = $1 and red = $2",
    [temaId, red],
  )
  return rows[0]?.nivel ?? null
}

describe("calificar_tema", () => {
  it("keeps every tap as history and the view shows the latest level per network", async () => {
    const t = await tema("Carga mental", vec({ 0: 1 }))
    await como(comoConi, async (c) => {
      await calificar(c, t, "linkedin", "alto")
      await calificar(c, t, "linkedin", "bajo")
      await calificar(c, t, "instagram", "medio")
      expect(await historial(c, t, "linkedin")).toEqual(["alto:temas", "bajo:temas"])
      expect(await vigente(c, t, "linkedin")).toBe("bajo")
      expect(await vigente(c, t, "instagram")).toBe("medio")
    })
  })

  it("writes nothing when she taps the level she already has, also «sin» with no rating", async () => {
    const t = await tema("Carga mental", vec({ 0: 1 }))
    await como(comoConi, async (c) => {
      await calificar(c, t, "linkedin", "sin")
      await calificar(c, t, "linkedin", "medio")
      await asumir(c, comoConi)
      await calificar(c, t, "linkedin", "medio")
      expect(await historial(c, t, "linkedin")).toEqual(["medio:temas"])
    })
  })

  it("removes a rating with a «sin» row the view leaves out", async () => {
    const t = await tema("Carga mental", vec({ 0: 1 }))
    await como(comoConi, async (c) => {
      await calificar(c, t, "linkedin", "alto")
      await calificar(c, t, "linkedin", "sin")
      expect(await historial(c, t, "linkedin")).toEqual(["alto:temas", "sin:temas"])
      expect(await vigente(c, t, "linkedin")).toBeNull()
    })
  })

  it("is only Coni's: WAV and another account are refused with solo_coni", async () => {
    const t = await tema("Carga mental", vec({ 0: 1 }))
    for (const sesion of [comoMantenedor, comoOtra]) {
      await como(sesion, async (c) => {
        const error = await fallaCon(c, "select public.calificar_tema($1, 'linkedin', 'alto')", [t])
        expect([error.code, error.message]).toEqual(["42501", "solo_coni"])
      })
    }
  })

  it("refuses a merged or missing topic with tema_no_disponible, and values outside the checks", async () => {
    const ganador = await tema("Ganador", vec({ 0: 1 }))
    const fusionado = await tema("Fusionado", vec({ 0: 1 }), { fusionado: ganador })
    await como(comoConi, async (c) => {
      for (const id of [fusionado, "00000000-0000-4000-8000-000000000000"]) {
        const error = await fallaCon(c, "select public.calificar_tema($1, 'linkedin', 'alto')", [id])
        expect([error.code, error.message]).toEqual(["P0002", "tema_no_disponible"])
      }
      expect((await fallaCon(c, "select public.calificar_tema($1, 'tiktok', 'alto')", [ganador])).message).toBe(
        "red_invalida",
      )
      expect((await fallaCon(c, "select public.calificar_tema($1, 'linkedin', 'mucho')", [ganador])).message).toBe(
        "nivel_invalido",
      )
    })
  })

  it("lets Coni and WAV read, never write directly; the view hides merged topics", async () => {
    const vivo = await tema("Vivo", vec({ 0: 1 }))
    const fusionado = await tema("Fusionado", vec({ 0: 1 }), { fusionado: vivo })
    await pool.query(
      `insert into public.tema_calificaciones (tema_id, red, nivel, origen)
       values ($1, 'linkedin', 'alto', 'temas'), ($2, 'linkedin', 'bajo', 'temas')`,
      [vivo, fusionado],
    )
    for (const sesion of [comoConi, comoMantenedor]) {
      await como(sesion, async (c) => {
        expect((await c.query("select tema_id from public.tema_calificaciones")).rows).toHaveLength(2)
        expect((await c.query("select tema_id from public.tema_interes_vigente")).rows).toEqual([{ tema_id: vivo }])
        const error = await fallaCon(
          c,
          "insert into public.tema_calificaciones (tema_id, red, nivel, origen) values ($1, 'linkedin', 'alto', 'temas')",
          [vivo],
        )
        expect(error.code).toBe("42501")
      })
    }
    await como(comoOtra, async (c) => {
      expect((await c.query("select 1 from public.tema_calificaciones")).rows).toEqual([])
    })
  })

  it("goes away with its topic", async () => {
    const t = await tema("Se borra", vec({ 0: 1 }))
    await pool.query(
      "insert into public.tema_calificaciones (tema_id, red, nivel, origen) values ($1, 'linkedin', 'alto', 'temas')",
      [t],
    )
    await pool.query("delete from public.temas where id = $1", [t])
    expect((await pool.query("select 1 from public.tema_calificaciones")).rows).toEqual([])
  })
})
