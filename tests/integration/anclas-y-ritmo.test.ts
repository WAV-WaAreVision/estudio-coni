import type pg from "pg"
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest"
import { asumir, como, comoConi, comoMantenedor, comoOtra, comoPostgres, comoServicio, fallaCon, pool } from "./db"
import { limpiarFusiones, tema, vec } from "./fusiones-comun"

afterAll(() => pool.end())
// An E2E that changes Ajustes must not change what these tests read.
const ritmosEnTres = () =>
  pool.query("update public.ajustes set ritmo_interes_instagram = 3, ritmo_interes_linkedin = 3 where id")
beforeEach(async () => {
  await limpiarFusiones()
  await ritmosEnTres()
})
afterEach(limpiarFusiones)

const calificar = (c: pg.PoolClient, temaId: string, red: string, nivel: string) =>
  c.query("select public.calificar_tema($1, $2, $3)", [temaId, red, nivel])
const anclar = (c: pg.PoolClient, temaId: string, red = "linkedin") =>
  c.query("select public.anclar_tema($1, $2)", [temaId, red])

/** The anchors of `red`, read as postgres; the session goes back to Coni. */
async function anclas(c: pg.PoolClient, red = "linkedin"): Promise<string[]> {
  await asumir(c, comoPostgres)
  const { rows } = await c.query<{ tema_id: string }>(
    "select tema_id from public.tema_anclas where red = $1 order by tema_id",
    [red],
  )
  await asumir(c, comoConi)
  return rows.map((r) => r.tema_id)
}

async function filas(c: pg.PoolClient, temaId: string) {
  await asumir(c, comoPostgres)
  const { rows } = await c.query<{ nivel: string; origen: string; nivel_adivinado: string | null }>(
    "select nivel, origen, nivel_adivinado from public.tema_calificaciones where tema_id = $1 and red = 'linkedin' order by creada_en, id",
    [temaId],
  )
  await asumir(c, comoConi)
  return rows
}

describe("ritmo de interés", () => {
  it("starts at 3 months per network and Coni changes one network at a time", async () => {
    await como(comoConi, async (c) => {
      const antes = await c.query("select red, meses from public.ritmos_de_interes() order by red")
      expect(antes.rows).toEqual([
        { red: "instagram", meses: 3 },
        { red: "linkedin", meses: 3 },
      ])
      await c.query("select public.cambiar_ritmo_de_interes('instagram', 6::smallint)")
      const despues = await c.query("select red, meses from public.ritmos_de_interes() order by red")
      expect(despues.rows).toEqual([
        { red: "instagram", meses: 6 },
        { red: "linkedin", meses: 3 },
      ])
    })
  })

  it("refuses another rhythm, another network and anyone but Coni", async () => {
    await como(comoConi, async (c) => {
      expect((await fallaCon(c, "select public.cambiar_ritmo_de_interes('linkedin', 2::smallint)")).message).toBe(
        "ritmo_invalido",
      )
      expect((await fallaCon(c, "select public.cambiar_ritmo_de_interes('tiktok', 3::smallint)")).message).toBe(
        "red_invalida",
      )
    })
    await como(comoMantenedor, async (c) => {
      const error = await fallaCon(c, "select public.cambiar_ritmo_de_interes('linkedin', 6::smallint)")
      expect([error.code, error.message]).toEqual(["42501", "solo_coni"])
    })
  })

  it("gives the rhythms to Coni, WAV and the service, and nothing to another account", async () => {
    for (const [sesion, n] of [
      [comoConi, 2],
      [comoMantenedor, 2],
      [comoServicio, 2],
      [comoOtra, 0],
    ] as const) {
      await como(sesion, async (c) => {
        expect((await c.query("select * from public.ritmos_de_interes()")).rows).toHaveLength(n)
      })
    }
  })

  it("keeps a direct write inside 1, 3, 6 and 12", async () => {
    await como(comoPostgres, async (c) => {
      const error = await fallaCon(c, "update public.ajustes set ritmo_interes_linkedin = 2 where id")
      expect(error.code).toBe("23514")
    })
  })
})

describe("anclar_tema y soltar_tema", () => {
  it("two tabs anchoring the same topic at once: the second one writes nothing and does not fail", async () => {
    const t = await tema("T", vec({ 0: 1 }))
    await pool.query(
      "insert into public.tema_calificaciones (tema_id, red, nivel, origen) values ($1, 'linkedin', 'alto', 'temas')",
      [t],
    )
    const [a, b] = [await pool.connect(), await pool.connect()]
    try {
      for (const c of [a, b]) {
        await c.query("begin")
        await asumir(c, comoConi)
      }
      await anclar(a, t)
      // b waits on a's lock; once a commits, b must end quietly.
      const segunda = anclar(b, t)
      await a.query("commit")
      await expect(segunda).resolves.toBeDefined()
      await b.query("commit")
    } finally {
      for (const c of [a, b]) {
        await c.query("rollback")
        c.release()
      }
    }
    const { rows } = await pool.query("select tema_id from public.tema_anclas where tema_id = $1", [t])
    expect(rows).toHaveLength(1)
  })

  it("anchors a rated topic once and releases it", async () => {
    const t = await tema("T", vec({ 0: 1 }))
    await como(comoConi, async (c) => {
      await calificar(c, t, "linkedin", "alto")
      await anclar(c, t)
      await anclar(c, t)
      expect(await anclas(c)).toEqual([t])
      expect(await anclas(c, "instagram")).toEqual([])
      await c.query("select public.soltar_tema($1, 'linkedin')", [t])
      await c.query("select public.soltar_tema($1, 'linkedin')", [t])
      expect(await anclas(c)).toEqual([])
    })
  })

  it("refuses a topic not rated in that network, a merged one and another network", async () => {
    const t = await tema("T", vec({ 0: 1 }))
    const g = await tema("G", vec({ 1: 1 }))
    await como(comoConi, async (c) => {
      await calificar(c, t, "instagram", "alto")
      const sin = await fallaCon(c, "select public.anclar_tema($1, 'linkedin')", [t])
      expect([sin.code, sin.message]).toEqual(["22023", "sin_calificar"])
      expect((await fallaCon(c, "select public.anclar_tema($1, 'tiktok')", [t])).message).toBe("red_invalida")
      await asumir(c, comoPostgres)
      await c.query("update public.temas set fusionado_en = $1 where id = $2", [g, t])
      await asumir(c, comoConi)
      expect((await fallaCon(c, "select public.anclar_tema($1, 'instagram')", [t])).message).toBe("tema_no_disponible")
    })
  })

  it("refuses anyone but Coni, and nobody writes the table directly", async () => {
    const t = await tema("T", vec({ 0: 1 }))
    await como(comoMantenedor, async (c) => {
      expect((await fallaCon(c, "select public.anclar_tema($1, 'linkedin')", [t])).message).toBe("solo_coni")
      expect((await fallaCon(c, "select public.soltar_tema($1, 'linkedin')", [t])).message).toBe("solo_coni")
    })
    await como(comoConi, async (c) => {
      const error = await fallaCon(c, "insert into public.tema_anclas (tema_id, red) values ($1, 'linkedin')", [t])
      expect(error.code).toBe("42501")
    })
  })

  it("stops at 10 anchors of live topics per network; a merged topic's anchor does not count", async () => {
    const ids: string[] = []
    for (let i = 0; i < 11; i++) ids.push(await tema(`A${i}`, vec({ [i]: 1 })))
    const [primero, , , , , , , , , , once] = ids
    if (!primero || !once) throw new Error("faltan temas")
    await como(comoConi, async (c) => {
      for (const id of ids) await calificar(c, id, "linkedin", "alto")
      for (const id of ids.slice(0, 10)) await anclar(c, id)
      const error = await fallaCon(c, "select public.anclar_tema($1, 'linkedin')", [once])
      expect([error.code, error.message]).toEqual(["22023", "limite_de_anclas"])
      await calificar(c, once, "instagram", "medio")
      await anclar(c, once, "instagram")
      await asumir(c, comoPostgres)
      await c.query("update public.temas set fusionado_en = $1 where id = $2", [once, primero])
      await asumir(c, comoConi)
      await anclar(c, once)
      expect(await anclas(c)).toHaveLength(11)
    })
  })

  it("removing her rating («sin») removes the anchor in that network only", async () => {
    const t = await tema("T", vec({ 0: 1 }))
    await como(comoConi, async (c) => {
      await calificar(c, t, "linkedin", "alto")
      await calificar(c, t, "instagram", "bajo")
      await anclar(c, t, "linkedin")
      await anclar(c, t, "instagram")
      await calificar(c, t, "linkedin", "sin")
      expect(await anclas(c, "linkedin")).toEqual([])
      expect(await anclas(c, "instagram")).toEqual([t])
    })
  })
})

describe("confirmar_interes", () => {
  it("writes «alto» with origin confirmacion only when the current level is «alto»", async () => {
    const t = await tema("T", vec({ 0: 1 }))
    await como(comoConi, async (c) => {
      await calificar(c, t, "linkedin", "medio")
      const error = await fallaCon(c, "select public.confirmar_interes($1, 'linkedin')", [t])
      expect([error.code, error.message]).toEqual(["22023", "no_es_alto"])
      await calificar(c, t, "linkedin", "alto")
      await c.query("select public.confirmar_interes($1, 'linkedin')", [t])
      expect((await filas(c, t)).at(-1)).toEqual({ nivel: "alto", origen: "confirmacion", nivel_adivinado: null })
    })
  })

  it("refuses anyone but Coni and a merged topic", async () => {
    const t = await tema("T", vec({ 0: 1 }))
    const g = await tema("G", vec({ 1: 1 }))
    await como(comoMantenedor, async (c) => {
      expect((await fallaCon(c, "select public.confirmar_interes($1, 'linkedin')", [t])).message).toBe("solo_coni")
    })
    await como(comoConi, async (c) => {
      const red = await fallaCon(c, "select public.confirmar_interes($1, 'tiktok')", [t])
      expect([red.code, red.message]).toEqual(["22023", "red_invalida"])
      await calificar(c, t, "linkedin", "alto")
      await asumir(c, comoPostgres)
      await c.query("update public.temas set fusionado_en = $1 where id = $2", [g, t])
      await asumir(c, comoConi)
      expect((await fallaCon(c, "select public.confirmar_interes($1, 'linkedin')", [t])).message).toBe(
        "tema_no_disponible",
      )
    })
  })

  it("accepts every origin in the rewritten check and counts a confirmation in the guess's base", async () => {
    const ts: string[] = []
    for (let i = 0; i < 6; i++) ts.push(await tema(`O${i}`, vec({ [i]: 1 })))
    await como(comoPostgres, async (c) => {
      const origenes = ["temas", "carta", "preguntas", "fusion", "deshacer_fusion", "confirmacion"]
      for (const [i, origen] of origenes.entries()) {
        await c.query(
          "insert into public.tema_calificaciones (tema_id, red, nivel, origen) values ($1, 'linkedin', 'alto', $2)",
          [ts[i], origen],
        )
      }
      expect(
        (
          await fallaCon(
            c,
            "insert into public.tema_calificaciones (tema_id, red, nivel, origen) values ($1, 'linkedin', 'alto', 'otro')",
            [ts[0]],
          )
        ).code,
      ).toBe("23514")
      await asumir(c, comoConi)
      const { rows } = await c.query<{ n: number }>("select public.calificados_para_adivinar('linkedin') as n")
      // fusion is the only one left out of the base (3b decision 2).
      expect(rows[0]?.n).toBe(5)
    })
  })
})
