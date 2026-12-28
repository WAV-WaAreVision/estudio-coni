import type pg from "pg"
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest"
import { asumir, como, comoConi, comoMantenedor, comoPostgres, comoServicio, fallaCon, pool } from "./db"
import { autora, enOrden, idea, limpiarDebates } from "./debates-comun"
import { tema, vec } from "./huellas-comun"

afterAll(() => pool.end())
beforeEach(limpiarDebates)
afterEach(limpiarDebates)

interface Pendiente {
  a: string
  b: string
  similitud: number
  mismo_tema: boolean
}

async function pendientes(c: pg.PoolClient, limite: number | null = null): Promise<Pendiente[]> {
  const { rows } = await c.query<{ pares: Pendiente[] }>("select public.pares_para_debate(0.7, $1) as pares", [limite])
  return rows[0]?.pares ?? []
}
const ids = (pares: Pendiente[]) => pares.map((p) => [p.a, p.b])

interface Lado {
  id: string
  texto: string
  postura: string | null
}
const lado = (id: string, extra: Partial<Lado> = {}): Lado => ({ id, texto: "Una idea.", postura: null, ...extra })

function parLeido(a: Lado, b: Lado, extra: object = {}) {
  return {
    a,
    b,
    veredicto: "coinciden",
    razon: "Dicen lo mismo.",
    depende_de: [],
    seguro: true,
    similitud: 0.9,
    mismo_tema: false,
    modelo: "claude-sonnet-5-5",
    version_prompt: "v1",
    ...extra,
  }
}

async function guardarLote(c: pg.PoolClient, pares: object[]) {
  const { rows } = await c.query<{ r: { guardados: number; omitidos: number } }>(
    "select public.guardar_pares_de_debate($1) as r",
    [JSON.stringify(pares)],
  )
  return rows[0]?.r
}

const guardar = (c: pg.PoolClient, a: Lado, b: Lado, extra: object = {}) => guardarLote(c, [parLeido(a, b, extra)])

/** Three ideas by different authors, their ids in pair order. */
async function tresIdeas(): Promise<[string, string, string]> {
  const [a = "", b = "", c = ""] = [
    await idea(await autora("Ana"), { 0: 1 }),
    await idea(await autora("Berta"), { 0: 1 }),
    await idea(await autora("Carla"), { 0: 1 }),
  ].sort()
  return [a, b, c]
}

/** Two ideas on the same axis by different authors, in pair order. */
async function dosIdeas(): Promise<[string, string]> {
  return enOrden(await idea(await autora("Ana"), { 0: 1 }), await idea(await autora("Berta"), { 0: 1 }))
}

describe("pares_para_debate", () => {
  it("returns pairs of different authors over the threshold, closest first, and honours the limit", async () => {
    const [ana, berta, carla] = [await autora("Ana"), await autora("Berta"), await autora("Carla")]
    const a = await idea(ana, { 0: 1 })
    await idea(ana, { 0: 1 }, { excluida: true })
    const b = await idea(berta, { 0: 1, 1: 0.2 })
    const c = await idea(carla, { 0: 1, 2: 0.7 })
    await idea(carla, { 9: 1 })
    await como(comoServicio, async (cliente) => {
      const pares = await pendientes(cliente)
      expect(ids(pares)).toEqual([enOrden(a, b), enOrden(a, c), enOrden(b, c)])
      expect(pares[0]?.similitud).toBeCloseTo(1 / Math.hypot(1, 0.2), 5)
      expect(pares.every((p) => !p.mismo_tema)).toBe(true)
      expect(ids(await pendientes(cliente, 1))).toEqual([enOrden(a, b)])
    })
  })

  it("adds a pair of the same topic under the threshold, but not one of the same provisional topic", async () => {
    const [ana, berta] = [await autora("Ana"), await autora("Berta")]
    const comun = await tema("Debates común", vec({ 5: 1 }))
    const a = await idea(ana, { 0: 1 }, { tema: comun })
    const b = await idea(berta, { 1: 1 }, { tema: comun })
    await idea(ana, { 2: 1 }, { provisorio: comun })
    await idea(berta, { 3: 1 }, { provisorio: comun })
    await como(comoServicio, async (c) => {
      const pares = await pendientes(c)
      expect(ids(pares)).toEqual([enOrden(a, b)])
      expect(pares[0]?.mismo_tema).toBe(true)
    })
  })

  it("leaves out ideas by the same author, hidden, without author, vector or current model, or on their way out", async () => {
    const [ana, berta] = [await autora("Ana"), await autora("Berta")]
    await idea(ana, { 0: 1 })
    await idea(ana, { 0: 1 })
    await idea(berta, { 0: 1 }, { excluida: true })
    await idea(berta, null)
    await idea({ autorId: null, materialId: berta.materialId }, { 0: 1 })
    await idea(await autora("Sin autor"), { 0: 1 })
    const materialEnCamino = await autora("Carla")
    await idea(materialEnCamino, { 0: 1 })
    await pool.query("update public.materiales set borrar_desde = now() where id = $1", [materialEnCamino.materialId])
    const autoraEnCamino = await autora("Dora")
    await idea(autoraEnCamino, { 0: 1 })
    await pool.query("update public.autores set borrar_desde = now() where id = $1", [autoraEnCamino.autorId])
    await como(comoServicio, async (c) => {
      expect(await pendientes(c)).toEqual([])
      const otro = "case public.modelo_de_huellas_vigente() when 'voyage-4' then 'voyage-3.5' else 'voyage-4' end"
      await asumir(c, comoPostgres)
      await c.query("update public.afirmaciones set excluida = false")
      expect((await pendientes(c)).length).toBe(2)
      await c.query(`update public.afirmaciones set modelo_vector = ${otro} where autor_id = $1`, [berta.autorId])
      expect(await pendientes(c)).toEqual([])
    })
  })

  it("skips a reviewed pair until the text or the stance of one of its ideas changes", async () => {
    const [a, b] = await dosIdeas()
    await como(comoServicio, async (c) => {
      await guardar(c, lado(a), lado(b))
      expect(await pendientes(c)).toEqual([])
      await asumir(c, comoPostgres)
      await c.query("update public.afirmaciones set postura = 'En contra' where id = $1", [b])
      expect(ids(await pendientes(c))).toEqual([[a, b]])
      await c.query("update public.afirmaciones set postura = null, texto = 'Otra idea.' where id = $1", [b])
      expect(ids(await pendientes(c))).toEqual([[a, b]])
    })
  })
})

describe("guardar_pares_de_debate", () => {
  it("saves a verdict and replaces it when the pair is reviewed again", async () => {
    const [a, b] = await dosIdeas()
    await como(comoServicio, async (c) => {
      expect(await guardar(c, lado(a), lado(b))).toEqual({ guardados: 1, omitidos: 0 })
      await c.query("update public.debate_pares set revisado_en = '2026-01-01'")
      const nuevo = { veredicto: "matizan", depende_de: ["la edad", "el país"], seguro: false, version_prompt: "v2" }
      expect(await guardar(c, lado(a), lado(b), nuevo)).toEqual({ guardados: 1, omitidos: 0 })
      const { rows } = await c.query(
        `select veredicto, depende_de, seguro, version_prompt, revisado_en = now() as recien,
                huella_a = public.huella_de_debate('Una idea.', null) as con_huella
           from public.debate_pares`,
      )
      expect(rows).toEqual([{ ...nuevo, recien: true, con_huella: true }])
    })
  })

  it("leaves out and counts a pair whose idea changed or disappeared since Claude read it", async () => {
    const [a, b] = await dosIdeas()
    await como(comoServicio, async (c) => {
      expect(await guardar(c, lado(a, { texto: "Lo que decía antes." }), lado(b))).toEqual({
        guardados: 0,
        omitidos: 1,
      })
      expect(await guardar(c, lado(a), lado(b, { postura: "A favor" }))).toEqual({ guardados: 0, omitidos: 1 })
      await asumir(c, comoPostgres)
      await c.query("delete from public.afirmaciones where id = $1", [b])
      expect(await guardar(c, lado(a), lado(b))).toEqual({ guardados: 0, omitidos: 1 })
    })
  })
})

describe("a batch of guardar_pares_de_debate", () => {
  it("saves the valid pair and counts the one whose idea changed", async () => {
    const [a, b, d] = await tresIdeas()
    await como(comoServicio, async (c) => {
      const pares = [parLeido(lado(a), lado(b)), parLeido(lado(a), lado(d, { texto: "Lo que decía antes." }))]
      expect(await guardarLote(c, pares)).toEqual({ guardados: 1, omitidos: 1 })
      expect((await c.query("select afirmacion_b from public.debate_pares")).rows).toEqual([{ afirmacion_b: b }])
    })
  })

  it("saves nothing when one of its pairs is invalid", async () => {
    const [a, b, d] = await tresIdeas()
    await como(comoServicio, async (c) => {
      const pares = [parLeido(lado(a), lado(b)), parLeido(lado(a), lado(d), { razon: "" })]
      const falla = await fallaCon(c, "select public.guardar_pares_de_debate($1)", [JSON.stringify(pares)])
      expect(falla.code).toBe("23514")
      expect((await c.query("select 1 from public.debate_pares")).rowCount).toBe(0)
    })
  })
})

describe("debate_pares", () => {
  it("refuses a pair out of order, an unknown verdict, an empty or long reason and a misplaced dependeDe", async () => {
    const [a, b] = await dosIdeas()
    await como(comoServicio, async (c) => {
      const falla = async (x: string, y: string, extra: object) => {
        const par = {
          a: lado(x),
          b: lado(y),
          veredicto: "coinciden",
          razon: "r",
          depende_de: [],
          seguro: true,
          similitud: 0.9,
          mismo_tema: false,
          modelo: "m",
          version_prompt: "v",
          ...extra,
        }
        return (await fallaCon(c, "select public.guardar_pares_de_debate($1)", [JSON.stringify([par])])).code
      }
      expect(await falla(b, a, {})).toBe("23514")
      expect(await falla(a, b, { veredicto: "discuten" })).toBe("23514")
      expect(await falla(a, b, { razon: "" })).toBe("23514")
      expect(await falla(a, b, { razon: "x".repeat(401) })).toBe("23514")
      expect(await falla(a, b, { depende_de: ["la edad"] })).toBe("23514")
      expect(await falla(a, b, { veredicto: "matizan", depende_de: ["1", "2", "3", "4", "5"] })).toBe("23514")
    })
  })

  it("loses a pair when either of its ideas is deleted", async () => {
    const [a, b] = await dosIdeas()
    for (const borrada of [a, b]) {
      await como(comoServicio, async (c) => {
        await guardar(c, lado(a), lado(b))
        await asumir(c, comoPostgres)
        await c.query("delete from public.afirmaciones where id = $1", [borrada])
        expect((await c.query("select 1 from public.debate_pares")).rowCount).toBe(0)
      })
    }
  })

  it("is closed to Coni, WAV and anon, like its three functions", async () => {
    const llamadas = [
      "select * from public.debate_pares",
      "select public.pares_para_debate(0.7)",
      "select public.guardar_pares_de_debate('[]')",
      "select public.huella_de_debate('a', null)",
    ]
    for (const sesion of [comoConi, comoMantenedor]) {
      await como(sesion, async (c) => {
        for (const sql of llamadas) expect((await fallaCon(c, sql)).code).toBe("42501")
      })
    }
    await como(comoPostgres, async (c) => {
      await c.query("set local role anon")
      for (const sql of llamadas) expect((await fallaCon(c, sql)).code).toBe("42501")
    })
  })
})

describe("huella_de_debate", () => {
  it("tells apart where the text ends and the stance begins, and reads no stance as an empty one", async () => {
    const { rows } = await pool.query(
      `select public.huella_de_debate('ab', 'c') = public.huella_de_debate('a', 'bc') as corrida,
              public.huella_de_debate('ab', null) = public.huella_de_debate('ab', '') as vacia`,
    )
    expect(rows[0]).toEqual({ corrida: false, vacia: true })
  })
})
