import { afterAll, beforeEach, describe, expect, it } from "vitest"
import { como, comoConi, comoMantenedor, comoPostgres, fallaCon, pool } from "./db"
import { afirmacion, reiniciarHuellas } from "./huellas-comun"

beforeEach(reiniciarHuellas)
afterAll(async () => {
  await reiniciarHuellas()
  await pool.end()
})

async function filtradas(filtros: Record<string, unknown>, ocultas = false): Promise<string[]> {
  const { rows } = await pool.query<{ id: string }>(
    "select id from public.ideas_filtradas($1::jsonb, $2) order by id",
    [JSON.stringify(filtros), ocultas],
  )
  return rows.map((fila) => fila.id)
}

const ordenados = (ids: readonly string[]) => ids.toSorted()

describe("ideas_filtradas", () => {
  it("gives the live claims that pass the filters, the hidden ones only on demand", async () => {
    const visible = await afirmacion(null, { texto: "Una idea." })
    const oculta = await afirmacion(null, { texto: "Otra idea.", excluida: true })
    const dato = await afirmacion(null, { texto: "Un dato." })
    await pool.query("update public.afirmaciones set tipo = 'dato' where id = $1", [dato])

    expect(await filtradas({})).toEqual(ordenados([visible, dato]))
    expect(await filtradas({}, true)).toEqual(ordenados([visible, oculta, dato]))
    expect(await filtradas({ tipo: "dato" })).toEqual([dato])
    expect(await filtradas({ tipo: "dato" }, true)).toEqual([dato])
  })

  it("is out of reach of every session, and so is the validator", async () => {
    for (const sesion of [comoConi, comoMantenedor]) {
      await como(sesion, async (c) => {
        for (const sql of [
          "select * from public.ideas_filtradas('{}'::jsonb, false)",
          "select public.validar_filtros_de_busqueda('{}'::jsonb)",
        ]) {
          expect((await fallaCon(c, sql)).message).toMatch(/permission denied/)
        }
      })
    }
  })
})

describe("validar_filtros_de_busqueda", () => {
  it("accepts what buscar_ideas accepted and refuses what it refused, with the same code", async () => {
    await como(comoPostgres, async (c) => {
      await c.query("select public.validar_filtros_de_busqueda($1::jsonb)", [
        JSON.stringify({ red: "linkedin", tipo: "dato", autor_id: "c0000000-0000-4000-8000-000000000001" }),
      ])
      for (const malo of [
        [],
        { color: "rojo" },
        { red: "tiktok" },
        { pilar_id: "no" },
        { tipo: "Dato" },
        { tipo: 3 },
      ]) {
        const error = await fallaCon(c, "select public.validar_filtros_de_busqueda($1::jsonb)", [JSON.stringify(malo)])
        expect([error.code, error.message]).toEqual(["22023", "filtro_invalido"])
      }
    })
  })
})
