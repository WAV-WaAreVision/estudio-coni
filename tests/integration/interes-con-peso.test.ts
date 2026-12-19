import type pg from "pg"
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest"
import { asumir, CONI, como, comoConi, comoMantenedor, comoOtra, comoPostgres, comoServicio, pool } from "./db"
import { escenaDeFusion, limpiarFusiones, tema, vec } from "./fusiones-comun"

afterAll(() => pool.end())
// An E2E that changes Ajustes must not change what these tests read.
const ritmosEnTres = () =>
  pool.query("update public.ajustes set ritmo_interes_instagram = 3, ritmo_interes_linkedin = 3 where id")
beforeEach(async () => {
  await limpiarFusiones()
  await ritmosEnTres()
})
afterEach(limpiarFusiones)

interface Peso {
  tema_id: string
  red: string
  nivel: string
  peso: string
  valor: string
  anclado: boolean
  renovado_en: Date
  se_apaga: boolean
}

/** A rating `dias` days old, written as postgres (calificar_tema stamps the present); back to Coni after. */
async function calificadoHace(
  c: pg.PoolClient,
  temaId: string,
  red: string,
  nivel: string,
  dias: number,
  origen = "temas",
) {
  await asumir(c, comoPostgres)
  await c.query(
    `insert into public.tema_calificaciones (tema_id, red, nivel, origen, creada_en)
     values ($1, $2, $3, $4, now() - make_interval(days => $5::int))`,
    [temaId, red, nivel, origen, dias],
  )
  await asumir(c, comoConi)
}

async function combinadoHace(c: pg.PoolClient, temas: string[], dias: number) {
  await asumir(c, comoPostgres)
  await c.query(
    `insert into public.combinaciones (temas, entrada, creada_por, creada_en)
     values ($1, 'temas', $2, now() - make_interval(days => $3::int))`,
    [temas, CONI, dias],
  )
  await asumir(c, comoConi)
}

const pesos = async (c: pg.PoolClient, red?: string) =>
  (
    await c.query<Peso>(
      red ? "select * from public.interes_con_peso($1)" : "select * from public.interes_con_peso()",
      red ? [red] : [],
    )
  ).rows
const de = (filas: Peso[], temaId: string, red = "linkedin") => {
  const fila = filas.find((f) => f.tema_id === temaId && f.red === red)
  if (!fila) throw new Error(`sin peso para ${temaId} en ${red}`)
  return fila
}

describe("interes_con_peso", () => {
  it("halves the weight every rhythm (3 months by default) and moves «alto» and «bajo» toward neutral", async () => {
    const hoy = await tema("Hoy", vec({ 0: 1 }))
    const uno = await tema("Uno", vec({ 1: 1 }))
    const dos = await tema("Dos", vec({ 2: 1 }))
    await como(comoConi, async (c) => {
      await calificadoHace(c, hoy, "linkedin", "alto", 0)
      await calificadoHace(c, uno, "linkedin", "alto", 90)
      await calificadoHace(c, dos, "linkedin", "bajo", 180)
      const filas = await pesos(c)
      expect([Number(de(filas, hoy).peso), Number(de(filas, hoy).valor)]).toEqual([1, 1])
      expect([Number(de(filas, uno).peso), Number(de(filas, uno).valor)]).toEqual([0.5, 0.5])
      expect([Number(de(filas, dos).peso), Number(de(filas, dos).valor)]).toEqual([0.25, -0.25])
      // Exactly half is not fading yet; «bajo» never fades.
      expect(de(filas, uno).se_apaga).toBe(false)
      expect(de(filas, dos).se_apaga).toBe(false)
    })
  })

  it("marks a fading «alto» below half, and an anchor gives 1 and never fades", async () => {
    const viejo = await tema("Viejo", vec({ 0: 1 }))
    const anclado = await tema("Anclado", vec({ 1: 1 }))
    await como(comoConi, async (c) => {
      await calificadoHace(c, viejo, "linkedin", "alto", 91)
      await calificadoHace(c, anclado, "linkedin", "alto", 400)
      await c.query("select public.anclar_tema($1, 'linkedin')", [anclado])
      const filas = await pesos(c)
      expect(de(filas, viejo).se_apaga).toBe(true)
      expect(de(filas, anclado)).toMatchObject({ peso: "1", valor: "1", anclado: true, se_apaga: false })
    })
  })

  it("follows each network's rhythm", async () => {
    const t = await tema("T", vec({ 0: 1 }))
    await como(comoConi, async (c) => {
      await c.query("select public.cambiar_ritmo_de_interes('linkedin', 1::smallint)")
      await calificadoHace(c, t, "linkedin", "alto", 30)
      await calificadoHace(c, t, "instagram", "alto", 30)
      const filas = await pesos(c)
      expect(Number(de(filas, t, "linkedin").peso)).toBe(0.5)
      expect(Number(de(filas, t, "instagram").peso)).toBeCloseTo(0.7937, 4)
    })
  })

  it("renews both networks when the topic is combined in the Taller", async () => {
    const t = await tema("T", vec({ 0: 1 }))
    const otro = await tema("Otro", vec({ 1: 1 }))
    await como(comoConi, async (c) => {
      await calificadoHace(c, t, "linkedin", "alto", 200)
      await calificadoHace(c, t, "instagram", "alto", 200)
      await combinadoHace(c, [t, otro], 9)
      const filas = await pesos(c)
      for (const red of ["linkedin", "instagram"]) {
        expect(Number(de(filas, t, red).peso)).toBeCloseTo(0.5 ** (9 / 90), 4)
        expect(de(filas, t, red).se_apaga).toBe(false)
      }
    })
  })

  it("resets the clock with any newer row of the topic, a merge's included", async () => {
    const t = await tema("T", vec({ 0: 1 }))
    await como(comoConi, async (c) => {
      await calificadoHace(c, t, "linkedin", "alto", 200)
      await calificadoHace(c, t, "linkedin", "alto", 0, "fusion")
      expect(Number(de(await pesos(c), t).peso)).toBe(1)
    })
  })

  it("leaves out «sin», merged topics and the other network when asked for one", async () => {
    const sin = await tema("Sin", vec({ 0: 1 }))
    const fusionado = await tema("Fusionado", vec({ 1: 1 }))
    const vivo = await tema("Vivo", vec({ 2: 1 }))
    await como(comoConi, async (c) => {
      await calificadoHace(c, sin, "linkedin", "alto", 10)
      await calificadoHace(c, sin, "linkedin", "sin", 5)
      await calificadoHace(c, fusionado, "linkedin", "alto", 10)
      await calificadoHace(c, vivo, "linkedin", "medio", 10)
      await calificadoHace(c, vivo, "instagram", "medio", 10)
      await asumir(c, comoPostgres)
      await c.query("update public.temas set fusionado_en = $1 where id = $2", [vivo, fusionado])
      await asumir(c, comoConi)
      const filas = await pesos(c, "linkedin")
      expect(filas.map((f) => [f.tema_id, f.red, Number(f.valor)])).toEqual([[vivo, "linkedin", 0]])
    })
  })

  it("reads for Coni, WAV and the service (the motor), and gives another account nothing", async () => {
    const t = await tema("T", vec({ 0: 1 }))
    for (const [sesion, n] of [
      [comoConi, 1],
      [comoMantenedor, 1],
      [comoServicio, 1],
      [comoOtra, 0],
    ] as const) {
      await como(comoConi, async (c) => {
        await calificadoHace(c, t, "linkedin", "alto", 1)
        await asumir(c, sesion)
        expect(await pesos(c)).toHaveLength(n)
      })
    }
  })

  it("drops a merged topic's anchor with the topic and brings it back when the merge is undone", async () => {
    const e = await escenaDeFusion()
    await como(comoConi, async (c) => {
      await c.query("select public.calificar_tema($1, 'linkedin', 'alto')", [e.perdedor])
      await c.query("select public.anclar_tema($1, 'linkedin')", [e.perdedor])
      await asumir(c, comoServicio)
      const { rows } = await c.query<{ id: string }>("select public.fusionar_par_de_temas($1, $2) as id", [
        e.ganador,
        e.perdedor,
      ])
      await asumir(c, comoConi)
      const fusionado = await pesos(c, "linkedin")
      expect(fusionado.find((f) => f.tema_id === e.perdedor)).toBeUndefined()
      expect(fusionado.filter((f) => f.anclado)).toEqual([])
      expect(de(fusionado, e.ganador).anclado).toBe(false)
      await c.query("select public.deshacer_fusion($1)", [rows[0]?.id])
      expect(de(await pesos(c, "linkedin"), e.perdedor)).toMatchObject({ anclado: true, peso: "1" })
    })
  })
})
