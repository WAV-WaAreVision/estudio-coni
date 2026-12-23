import type pg from "pg"
import { afterAll, beforeEach, describe, expect, it } from "vitest"
import { asumir, como, comoConi, comoMantenedor, comoOtra, comoPostgres, comoServicio, fallaCon, pool } from "./db"
import { afirmacion, reiniciarHuellas, texto, vec } from "./huellas-comun"

async function limpiar(): Promise<void> {
  await pool.query("delete from public.busquedas")
  await pool.query("delete from public.busqueda_terminos")
  await reiniciarHuellas()
}

beforeEach(limpiar)
afterAll(async () => {
  await limpiar()
  await pool.end()
})

async function busqueda(c: pg.PoolClient): Promise<string> {
  const { rows } = await c.query<{ id: string }>(
    `insert into public.busquedas (frase, filtros, ver_ocultas, modo, motivo_modo, con_reranker, costo_usd)
     values ('soledad', '{}', false, 'completo', null, true, 0.0002) returning id`,
  )
  return rows[0]?.id ?? ""
}

async function resultado(c: pg.PoolClient, busquedaId: string, afirmacionId: string): Promise<void> {
  await c.query(
    `insert into public.busqueda_resultados
       (busqueda_id, afirmacion_id, puesto, puesto_sin_reranker, via, similitud, puntaje_reranker, bajo_umbral)
     values ($1, $2, 1, 2, 'ambas', 0.8, 0.9, false)`,
    [busquedaId, afirmacionId],
  )
}

describe("busquedas, busqueda_resultados and busqueda_eventos", () => {
  it("let Coni write and read her own log, and nobody else see it", async () => {
    const idea = await afirmacion(null, { texto: "La soledad duele." })
    await como(comoConi, async (c) => {
      const id = await busqueda(c)
      await resultado(c, id, idea)
      await c.query(
        "insert into public.busqueda_eventos (busqueda_id, afirmacion_id, tipo) values ($1, $2, 'abierto')",
        [id, idea],
      )
      for (const tabla of ["busquedas", "busqueda_resultados", "busqueda_eventos"]) {
        expect((await c.query(`select 1 from public.${tabla}`)).rowCount).toBe(1)
      }
      expect((await fallaCon(c, "update public.busquedas set frase = 'otra'")).message).toMatch(/permission denied/)
      expect((await fallaCon(c, "delete from public.busquedas")).message).toMatch(/permission denied/)
      for (const otra of [comoMantenedor, comoOtra]) {
        await asumir(c, otra)
        for (const tabla of ["busquedas", "busqueda_resultados", "busqueda_eventos"]) {
          expect((await c.query(`select 1 from public.${tabla}`)).rowCount).toBe(0)
        }
        expect(
          (
            await fallaCon(
              c,
              "insert into public.busquedas (frase, filtros, ver_ocultas, modo, con_reranker, costo_usd) values ('x', '{}', false, 'completo', false, 0)",
            )
          ).message,
        ).toMatch(/row-level security/)
      }
    })
  })

  it("checks the shape of a search, a result and an event", async () => {
    const idea = await afirmacion(null, { texto: "La soledad duele." })
    const otra = await afirmacion(null, { texto: "Otra idea." })
    await como(comoConi, async (c) => {
      const insertar = (modo: string, motivo: string | null, frase: string | null) =>
        fallaCon(
          c,
          "insert into public.busquedas (frase, filtros, ver_ocultas, modo, motivo_modo, con_reranker, costo_usd) values ($1, '{}', false, $2, $3, false, 0)",
          [frase, modo, motivo],
        )
      expect((await insertar("completo", "limite", "x")).message).toMatch(/modo_con_motivo/)
      expect((await insertar("solo_palabras", null, "x")).message).toMatch(/modo_con_motivo/)
      expect((await insertar("solo_palabras", "cansancio", "x")).message).toMatch(/busquedas_motivo_modo_check/)
      expect((await insertar("completo", null, "a".repeat(301))).message).toMatch(/busquedas_frase_check/)
      const id = await busqueda(c)
      await resultado(c, id, idea)
      const evento = (afirmacionId: string, tipo: string) =>
        fallaCon(c, "insert into public.busqueda_eventos (busqueda_id, afirmacion_id, tipo) values ($1, $2, $3)", [
          id,
          afirmacionId,
          tipo,
        ])
      expect((await evento(otra, "abierto")).message).toMatch(/foreign key/)
      expect((await evento(idea, "compartido")).message).toMatch(/busqueda_eventos_tipo_check/)
    })
  })

  it("goes away with its search, and a result goes away with its claim", async () => {
    const idea = await afirmacion(null, { texto: "La soledad duele." })
    const otra = await afirmacion(null, { texto: "Otra idea." })
    await como(comoPostgres, async (c) => {
      const id = await busqueda(c)
      await resultado(c, id, idea)
      await resultado(c, id, otra)
      await c.query(
        "insert into public.busqueda_eventos (busqueda_id, afirmacion_id, tipo) values ($1, $2, 'abierto')",
        [id, idea],
      )
      await c.query("delete from public.afirmaciones where id = $1", [otra])
      expect((await c.query("select 1 from public.busqueda_resultados")).rowCount).toBe(1)
      await c.query("delete from public.busquedas where id = $1", [id])
      expect((await c.query("select 1 from public.busqueda_resultados")).rowCount).toBe(0)
      expect((await c.query("select 1 from public.busqueda_eventos")).rowCount).toBe(0)
    })
  })
})

describe("busquedas, the other roles", () => {
  it("lets WAV write neither a result nor an event of Coni's search", async () => {
    const idea = await afirmacion(null, { texto: "La soledad duele." })
    await como(comoConi, async (c) => {
      const id = await busqueda(c)
      await resultado(c, id, idea)
      await asumir(c, comoMantenedor)
      const insertarResultado = await fallaCon(
        c,
        `insert into public.busqueda_resultados (busqueda_id, afirmacion_id, puesto, puesto_sin_reranker, via)
         values ($1, $2, 2, 2, 'palabra')`,
        [id, idea],
      )
      expect(insertarResultado.message).toMatch(/row-level security/)
      const insertarEvento = await fallaCon(
        c,
        "insert into public.busqueda_eventos (busqueda_id, afirmacion_id, tipo) values ($1, $2, 'abierto')",
        [id, idea],
      )
      expect(insertarEvento.message).toMatch(/row-level security/)
    })
  })

  it("keeps anon out entirely", async () => {
    await como(comoPostgres, async (c) => {
      await c.query("set local role anon")
      for (const tabla of ["busquedas", "busqueda_resultados", "busqueda_eventos", "busqueda_terminos"]) {
        expect((await fallaCon(c, `select 1 from public.${tabla}`)).message).toMatch(/permission denied/)
      }
      expect(
        (
          await fallaCon(
            c,
            "insert into public.busquedas (frase, filtros, ver_ocultas, modo, con_reranker, costo_usd) values ('x', '{}', false, 'completo', false, 0)",
          )
        ).message,
      ).toMatch(/permission denied/)
    })
  })
})

describe("busqueda_terminos", () => {
  it("is for the server only", async () => {
    await como(comoConi, async (c) => {
      expect((await fallaCon(c, "select 1 from public.busqueda_terminos")).message).toMatch(/permission denied/)
      expect(
        (
          await fallaCon(c, "select public.anotar_termino('soledad', $1::extensions.vector, 'voyage-3.5')", [
            texto(vec({ 0: 1 })),
          ])
        ).message,
      ).toMatch(/permission denied/)
      expect((await fallaCon(c, "select public.usar_termino('soledad', 'voyage-3.5')")).message).toMatch(
        /permission denied/,
      )
    })
  })

  it("keeps one vector per phrase, counts its uses and gives it back only for its model", async () => {
    await como(comoServicio, async (c) => {
      await c.query("select public.anotar_termino('soledad', $1::extensions.vector, 'voyage-3.5')", [
        texto(vec({ 0: 1 })),
      ])
      await c.query("select public.anotar_termino('soledad', $1::extensions.vector, 'voyage-3.5')", [
        texto(vec({ 0: 1 })),
      ])
      const { rows: usada } = await c.query<{ vector: string | null }>(
        "select public.usar_termino('soledad', 'voyage-3.5') as vector",
      )
      expect(usada[0]?.vector).toMatch(/^\[1,0,0/)
      const { rows: otroModelo } = await c.query<{ vector: string | null }>(
        "select public.usar_termino('soledad', 'voyage-4') as vector",
      )
      expect(otroModelo[0]?.vector).toBeNull()
      const { rows } = await c.query<{ veces_usado: number }>(
        "select veces_usado from public.busqueda_terminos where texto_normalizado = 'soledad'",
      )
      expect(rows).toEqual([{ veces_usado: 3 }])
    })
  })
})
