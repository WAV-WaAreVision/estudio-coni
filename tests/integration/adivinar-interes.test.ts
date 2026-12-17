import type pg from "pg"
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest"
import { asumir, como, comoConi, comoMantenedor, comoOtra, comoPostgres, comoServicio, fallaCon, pool } from "./db"
import { limpiarFusiones, tema, vec } from "./fusiones-comun"

afterAll(() => pool.end())
beforeEach(limpiarFusiones)
afterEach(limpiarFusiones)

interface Adivinanza {
  nivel: string | null
  territorio_nuevo: boolean
  seguridad: string | null
  vecinos: string[]
  motivo: string
}

const calificar = (c: pg.PoolClient, temaId: string, red: string, nivel: string) =>
  c.query("select public.calificar_tema($1, $2, $3)", [temaId, red, nivel])

async function adivinar(c: pg.PoolClient, temaId: string, red = "linkedin"): Promise<Adivinanza> {
  const { rows } = await c.query<Adivinanza>("select * from public.adivinar_interes($1, $2)", [red, temaId])
  const fila = rows[0]
  if (!fila) throw new Error("sin fila")
  return fila
}

/** Ten rated topics around axis 0 (cosine ~0.99 with `vec({0:1,1:0.1})`), each with `nivel`. */
async function diezCalificados(c: pg.PoolClient, nivel: (i: number) => string, red = "linkedin") {
  const ids: string[] = []
  for (let i = 0; i < 10; i++) ids.push(await tema(`Base ${i}`, vec({ 0: 1, [10 + i]: 0.05 * (i + 1) })))
  await asumir(c, comoConi)
  for (const [i, id] of ids.entries()) await calificar(c, id, red, nivel(i))
  return ids
}

describe("adivinar_interes", () => {
  it("does not guess with fewer than 10 rated topics in the network", async () => {
    const nuevo = await tema("Nuevo", vec({ 0: 1, 1: 0.1 }))
    await como(comoConi, async (c) => {
      for (let i = 0; i < 9; i++)
        await calificar(c, await tema(`B${i}`, vec({ 0: 1, [10 + i]: 0.1 })), "linkedin", "alto")
      expect(await adivinar(c, nuevo)).toMatchObject({
        nivel: null,
        territorio_nuevo: false,
        motivo: "pocos_calificados",
      })
    })
  })

  it("guesses the weighted vote of the 5 nearest and names two that voted for it", async () => {
    const nuevo = await tema("Nuevo", vec({ 0: 1, 1: 0.1 }))
    await como(comoConi, async (c) => {
      await diezCalificados(c, (i) => (i < 8 ? "alto" : "bajo"))
      const a = await adivinar(c, nuevo)
      expect(a.nivel).toBe("alto")
      expect(a.motivo).toBe("adivinado")
      expect(Number(a.seguridad)).toBeGreaterThanOrEqual(0.6)
      expect(a.vecinos).toEqual(["Base 0", "Base 1"])
    })
  })

  it("weighs each vote by its cosine: two very near «alto» beat three far «bajo»", async () => {
    const nuevo = await tema("Nuevo", vec({ 0: 1 }))
    await como(comoConi, async (c) => {
      const altos = [await tema("Alto 0", vec({ 0: 1, 10: 0.03 })), await tema("Alto 1", vec({ 0: 1, 11: 0.05 }))]
      const bajos: string[] = []
      for (let i = 0; i < 3; i++) bajos.push(await tema(`Lejos ${i}`, vec({ 0: 0.35, [20 + i]: 0.9367 })))
      for (let i = 0; i < 5; i++) bajos.push(await tema(`Muy lejos ${i}`, vec({ 0: 0.1, [30 + i]: 1 })))
      await asumir(c, comoConi)
      for (const id of altos) await calificar(c, id, "linkedin", "alto")
      for (const id of bajos) await calificar(c, id, "linkedin", "bajo")
      expect(await adivinar(c, nuevo)).toMatchObject({
        nivel: "alto",
        motivo: "adivinado",
        vecinos: ["Alto 0", "Alto 1"],
      })
    })
  })

  it("leaves out of the base a topic whose latest rating is «sin» and a merged topic", async () => {
    const nuevo = await tema("Nuevo", vec({ 0: 1, 1: 0.1 }))
    await como(comoConi, async (c) => {
      const ids = await diezCalificados(c, () => "alto")
      await calificar(c, ids[0] ?? "", "linkedin", "sin")
      expect((await adivinar(c, nuevo)).motivo).toBe("pocos_calificados")
      await calificar(c, ids[0] ?? "", "linkedin", "alto")
      expect((await adivinar(c, nuevo)).motivo).toBe("adivinado")
      await asumir(c, comoPostgres)
      await c.query("update public.temas set fusionado_en = $1 where id = $2", [ids[2], ids[1]])
      await asumir(c, comoConi)
      expect((await adivinar(c, nuevo)).motivo).toBe("pocos_calificados")
    })
  })

  it("counts a level restored by undoing a merge as her own", async () => {
    const nuevo = await tema("Nuevo", vec({ 0: 1, 1: 0.1 }))
    const ids: string[] = []
    for (let i = 0; i < 10; i++) ids.push(await tema(`Base ${i}`, vec({ 0: 1, [10 + i]: 0.05 * (i + 1) })))
    await como(comoPostgres, async (c) => {
      await c.query(
        "insert into public.tema_calificaciones (tema_id, red, nivel, origen) select unnest($1::uuid[]), 'linkedin', 'alto', 'deshacer_fusion'",
        [ids],
      )
      await asumir(c, comoConi)
      expect(await adivinar(c, nuevo)).toMatchObject({ nivel: "alto", motivo: "adivinado" })
    })
  })

  it("counts for «llevas N» exactly the base the guess uses (3b)", async () => {
    const contar = async (c: pg.PoolClient, red = "linkedin") =>
      (await c.query<{ n: number }>("select public.calificados_para_adivinar($1) as n", [red])).rows[0]?.n
    await como(comoConi, async (c) => {
      const ids = await diezCalificados(c, () => "alto")
      expect(await contar(c)).toBe(10)
      expect(await contar(c, "instagram")).toBe(0)
      await calificar(c, ids[0] ?? "", "linkedin", "sin")
      expect(await contar(c)).toBe(9)
      await asumir(c, comoPostgres)
      // A level inherited by a merge does not count; one restored by undoing a merge does.
      const heredado = await tema("Heredado", vec({ 0: 1, 40: 0.2 }))
      const restaurado = await tema("Restaurado", vec({ 0: 1, 41: 0.2 }))
      await c.query(
        "insert into public.tema_calificaciones (tema_id, red, nivel, origen) values ($1, 'linkedin', 'alto', 'fusion'), ($2, 'linkedin', 'medio', 'deshacer_fusion')",
        [heredado, restaurado],
      )
      // A merged topic leaves the base.
      await c.query("update public.temas set fusionado_en = $1 where id = $2", [ids[2], ids[1]])
      await asumir(c, comoConi)
      expect(await contar(c)).toBe(9)
    })
  })

  it("does not let another account count Coni's ratings (3b)", async () => {
    await como(comoConi, async (c) => {
      await diezCalificados(c, () => "alto")
      await asumir(c, comoOtra)
      const { rows } = await c.query<{ n: number }>("select public.calificados_para_adivinar('linkedin') as n")
      expect(rows[0]?.n).toBe(0)
    })
  })

  it("marks territorio nuevo when the nearest rated topic is below the cut", async () => {
    const lejano = await tema("Lejano", vec({ 500: 1 }))
    await como(comoConi, async (c) => {
      await diezCalificados(c, () => "alto")
      expect(await adivinar(c, lejano)).toMatchObject({
        nivel: null,
        territorio_nuevo: true,
        motivo: "territorio_nuevo",
      })
    })
  })

  it("says sin_adivinar when the neighbours disagree", async () => {
    const nuevo = await tema("Nuevo", vec({ 0: 1, 1: 0.1 }))
    await como(comoConi, async (c) => {
      await diezCalificados(c, (i) => ["alto", "medio", "bajo"][i % 3] ?? "alto")
      expect(await adivinar(c, nuevo)).toMatchObject({ nivel: null, territorio_nuevo: false, motivo: "sin_adivinar" })
    })
  })

  it("says sin_adivinar when negative cosines leave the total weight at or below zero", async () => {
    // Nearest at 0.8 (above the 0.75 cut), the other nine at -0.5: the 5 nearest weigh 0.8 - 4 * 0.5 < 0.
    const nuevo = await tema("Nuevo", vec({ 0: 1 }))
    const ids = [await tema("Cerca", vec({ 0: 0.8, 1: 0.6 }))]
    for (let i = 0; i < 9; i++) ids.push(await tema(`Opuesto ${i}`, vec({ 0: -0.5, [10 + i]: Math.sqrt(0.75) })))
    await como(comoConi, async (c) => {
      for (const id of ids) await calificar(c, id, "linkedin", "alto")
      expect(await adivinar(c, nuevo)).toMatchObject({ nivel: null, territorio_nuevo: false, motivo: "sin_adivinar" })
    })
  })

  it("leaves out ratings inherited from a fusion and the other network", async () => {
    const nuevo = await tema("Nuevo", vec({ 0: 1, 1: 0.1 }))
    await como(comoConi, async (c) => {
      const ids = await diezCalificados(c, () => "alto", "instagram")
      expect((await adivinar(c, nuevo, "linkedin")).motivo).toBe("pocos_calificados")
      await asumir(c, comoPostgres)
      await c.query(
        "insert into public.tema_calificaciones (tema_id, red, nivel, origen) select unnest($1::uuid[]), 'linkedin', 'alto', 'fusion'",
        [ids],
      )
      await asumir(c, comoConi)
      expect((await adivinar(c, nuevo, "linkedin")).motivo).toBe("pocos_calificados")
    })
  })

  it("does not guess a topic she rated, and the view lists only unrated topics", async () => {
    const nuevo = await tema("Nuevo", vec({ 0: 1, 1: 0.1 }))
    await como(comoConi, async (c) => {
      const ids = await diezCalificados(c, () => "alto")
      expect((await adivinar(c, ids[0] ?? "")).motivo).toBe("calificado")
      const { rows } = await c.query<{ tema_id: string }>(
        "select tema_id from public.tema_interes_adivinado where red = 'linkedin'",
      )
      expect(rows.map((r) => r.tema_id)).toEqual([nuevo])
    })
  })

  it("does not guess a topic whose centroid is of another model than the calibration's", async () => {
    const nuevo = await tema("Nuevo", vec({ 0: 1, 1: 0.1 }))
    await como(comoConi, async (c) => {
      await diezCalificados(c, () => "alto")
      await asumir(c, comoPostgres)
      // sellar_modelo refuses a model other than the current one; replica skips it for this rolled-back transaction.
      await c.query("set local session_replication_role = replica")
      await c.query(
        "update public.temas set modelo_centroide = case when modelo_centroide = 'voyage-4' then 'voyage-3.5' else 'voyage-4' end where id = $1",
        [nuevo],
      )
      await asumir(c, comoConi)
      expect((await adivinar(c, nuevo)).motivo).toBe("sin_centroide")
    })
  })
})

describe("calibracion_de_territorio", () => {
  it("gives the model and the cut to Coni, WAV and the service, and nothing to another account", async () => {
    for (const [sesion, filas] of [
      [comoConi, 1],
      [comoMantenedor, 1],
      [comoServicio, 1],
      [comoOtra, 0],
    ] as const) {
      await como(sesion, async (c) => {
        const { rows } = await c.query("select * from public.calibracion_de_territorio()")
        expect(rows).toHaveLength(filas)
      })
    }
  })
})

describe("calificar_tema in 3b", () => {
  async function filas(c: pg.PoolClient, temaId: string) {
    await asumir(c, comoPostgres)
    const { rows } = await c.query<{ nivel: string; origen: string; nivel_adivinado: string | null }>(
      "select nivel, origen, nivel_adivinado from public.tema_calificaciones where tema_id = $1 and red = 'linkedin' order by creada_en, id",
      [temaId],
    )
    return rows
  }

  it("stores what the app guessed only on the first rating", async () => {
    const nuevo = await tema("Nuevo", vec({ 0: 1, 1: 0.1 }))
    await como(comoConi, async (c) => {
      await diezCalificados(c, () => "alto")
      await asumir(c, comoConi)
      await calificar(c, nuevo, "linkedin", "medio")
      await calificar(c, nuevo, "linkedin", "alto")
      expect(await filas(c, nuevo)).toEqual([
        { nivel: "medio", origen: "temas", nivel_adivinado: "alto" },
        { nivel: "alto", origen: "temas", nivel_adivinado: null },
      ])
    })
  })

  it("accepts origen preguntas and refuses other origins with origen_invalido", async () => {
    const t = await tema("T", vec({ 0: 1 }))
    await como(comoConi, async (c) => {
      await c.query("select public.calificar_tema($1, 'linkedin', 'alto', 'preguntas')", [t])
      expect((await filas(c, t))[0]?.origen).toBe("preguntas")
      await asumir(c, comoConi)
      const error = await fallaCon(c, "select public.calificar_tema($1, 'linkedin', 'bajo', 'fusion')", [t])
      expect([error.code, error.message]).toEqual(["22023", "origen_invalido"])
    })
  })
})

describe("aciertos_del_mes", () => {
  it("counts guessed first ratings of the Santiago month and skips one undone within 30 s", async () => {
    const [a, b, d] = [await tema("A", vec({ 0: 1 })), await tema("B", vec({ 1: 1 })), await tema("D", vec({ 2: 1 }))]
    await pool.query(
      `insert into public.tema_calificaciones (tema_id, red, nivel, origen, nivel_adivinado, creada_en) values
        ($1, 'linkedin', 'alto', 'temas', 'alto', '2026-12-10 12:00-03'),
        ($2, 'linkedin', 'bajo', 'preguntas', 'alto', '2026-12-11 12:00-03'),
        ($3, 'linkedin', 'alto', 'temas', 'alto', '2026-12-12 12:00:00-03'),
        ($3, 'linkedin', 'sin', 'temas', null, '2026-12-12 12:00:08-03'),
        ($1, 'linkedin', 'medio', 'temas', 'alto', '2026-11-30 23:00-03')`,
      [a, b, d],
    )
    await como(comoConi, async (c) => {
      const { rows } = await c.query("select * from public.aciertos_del_mes('linkedin', '2026-12-01')")
      expect(rows[0]).toEqual({ aciertos: 1, total: 2 })
    })
  })
})
