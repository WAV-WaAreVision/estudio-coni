import type pg from "pg"
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest"
import { asumir, como, comoConi, comoPostgres, pool } from "./db"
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
  const { rows } = await c.query<Adivinanza>("select * from public.adivinar_interes($1, $2)", [temaId, red])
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
      expect(a.vecinos).toHaveLength(2)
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
