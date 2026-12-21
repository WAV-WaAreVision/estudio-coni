import type pg from "pg"
import { afterAll, beforeEach, describe, expect, it } from "vitest"
import { como, comoConi, comoMantenedor, fallaCon, pool } from "./db"
import { afirmacion, reiniciarHuellas } from "./huellas-comun"

async function limpiar(): Promise<void> {
  await pool.query("delete from public.busquedas")
  await pool.query("update public.ajustes set perilla_del_buscador = 0.5 where id")
  await reiniciarHuellas()
}

beforeEach(limpiar)
afterAll(async () => {
  await limpiar()
  await pool.end()
})

async function perilla(c: pg.PoolClient): Promise<number | undefined> {
  const { rows } = await c.query<{ p: number }>("select perilla_del_buscador::float8 as p from public.ajustes")
  return rows[0]?.p
}

async function busqueda(c: pg.PoolClient, valor: string): Promise<string> {
  const { rows } = await c.query<{ id: string }>(
    `insert into public.busquedas (frase, filtros, ver_ocultas, modo, con_reranker, costo_usd, perilla)
     values ('soledad', '{}', false, 'completo', true, 0, ${valor}) returning id`,
  )
  return rows[0]?.id ?? ""
}

const CAMINO = JSON.stringify({
  tema_puente_id: "t",
  tema_puente_nombre: "Tema A",
  salto1: 0.7,
  salto2: 0.9,
  novedad: 1,
})

describe("ajustes.perilla_del_buscador", () => {
  it("starts in the middle and moves only to one of the five steps", async () => {
    await como(comoConi, async (c) => {
      expect(await perilla(c)).toBe(0.5)
      await c.query("select public.cambiar_perilla_del_buscador(0.75)")
      expect(await perilla(c)).toBe(0.75)
      for (const fuera of ["0.6", "-0.25", "1.25", "null"]) {
        const error = await fallaCon(c, `select public.cambiar_perilla_del_buscador(${fuera})`)
        expect([error.code, error.message], fuera).toEqual(["22023", "perilla_invalida"])
      }
      const directo = await fallaCon(c, "update public.ajustes set perilla_del_buscador = 0.6 where id")
      expect(directo.message).toMatch(/perilla_del_buscador_en_pasos/)
    })
  })

  it("lets WAV read the slider but not move it", async () => {
    await como(comoMantenedor, async (c) => {
      expect(await perilla(c)).toBe(0.5)
      const { rowCount } = await c.query("update public.ajustes set perilla_del_buscador = 0.75 where id")
      expect(rowCount).toBe(0)
    })
    await como(comoConi, async (c) => {
      expect(await perilla(c)).toBe(0.5)
    })
  })

  it("is for Coni only", async () => {
    await como(comoMantenedor, async (c) => {
      const error = await fallaCon(c, "select public.cambiar_perilla_del_buscador(0.25)")
      expect([error.code, error.message]).toEqual(["42501", "solo_coni"])
    })
  })
})

describe("busquedas.perilla and the blocks of busqueda_resultados", () => {
  it("logs the step of each search, null for the ones before 1-B", async () => {
    await como(comoConi, async (c) => {
      await busqueda(c, "0.75")
      await busqueda(c, "null")
      const { rows } = await c.query<{ perilla: number | null }>(
        "select perilla::float8 as perilla from public.busquedas order by perilla nulls last",
      )
      expect(rows).toEqual([{ perilla: 0.75 }, { perilla: null }])
      const error = await fallaCon(
        c,
        `insert into public.busquedas (frase, filtros, ver_ocultas, modo, con_reranker, costo_usd, perilla)
         values ('x', '{}', false, 'completo', false, 0, 0.6)`,
      )
      expect(error.message).toMatch(/perilla_en_pasos/)
    })
  })

  it("keeps 1-A's rows as close results and lets a connection carry its path and no channel", async () => {
    const cercana = await afirmacion(null, { texto: "Una idea cercana." })
    const conexion = await afirmacion(null, { texto: "Una conexión." })
    await como(comoConi, async (c) => {
      const id = await busqueda(c, "0.5")
      await c.query(
        `insert into public.busqueda_resultados (busqueda_id, afirmacion_id, puesto, puesto_sin_reranker, via, similitud)
         values ($1, $2, 1, 1, 'ambas', 0.8)`,
        [id, cercana],
      )
      await c.query(
        `insert into public.busqueda_resultados (busqueda_id, afirmacion_id, bloque, puesto, similitud, camino)
         values ($1, $2, 'conexion', 1, 0.41, $3::jsonb)`,
        [id, conexion, CAMINO],
      )
      const { rows } = await c.query<{ bloque: string; via: string | null }>(
        "select bloque, via from public.busqueda_resultados order by bloque",
      )
      expect(rows).toEqual([
        { bloque: "cercano", via: "ambas" },
        { bloque: "conexion", via: null },
      ])
      const repetida = await fallaCon(
        c,
        `insert into public.busqueda_resultados (busqueda_id, afirmacion_id, bloque, puesto, camino)
         values ($1, $2, 'conexion', 2, $3::jsonb)`,
        [id, cercana, CAMINO],
      )
      expect(repetida.message).toMatch(/duplicate key/)
    })
  })

  it("refuses a row that mixes the two blocks", async () => {
    const idea = await afirmacion(null, { texto: "Una idea." })
    await como(comoConi, async (c) => {
      const id = await busqueda(c, "0.5")
      const mezclas = [
        ["conexion with a channel", "bloque, puesto, via, camino", `'conexion', 1, 'ambas', '${CAMINO}'::jsonb`],
        ["conexion without a path", "bloque, puesto", "'conexion', 1"],
        ["cercano without a channel", "bloque, puesto, puesto_sin_reranker", "'cercano', 1, 1"],
        ["cercano with a path", "puesto, puesto_sin_reranker, via, camino", `1, 1, 'ambas', '${CAMINO}'::jsonb`],
      ]
      for (const [nombre, columnas, valores] of mezclas) {
        const error = await fallaCon(
          c,
          `insert into public.busqueda_resultados (busqueda_id, afirmacion_id, ${columnas}) values ($1, $2, ${valores})`,
          [id, idea],
        )
        expect(error.message, nombre).toMatch(/resultado_segun_bloque/)
      }
      const otro = await fallaCon(
        c,
        `insert into public.busqueda_resultados (busqueda_id, afirmacion_id, bloque, puesto, camino)
         values ($1, $2, 'otro', 1, $3::jsonb)`,
        [id, idea, CAMINO],
      )
      expect(otro.message).toMatch(/bloque_valido/)
    })
  })
})
