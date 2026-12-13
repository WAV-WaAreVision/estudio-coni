import { afterAll, describe, expect, it } from "vitest"
import { asumir, CONI, como, comoConi, comoPostgres, comoServicio, fallaCon, pool } from "./db"

afterAll(() => pool.end())

async function crearMaterialDeYoutube(c: Parameters<Parameters<typeof como>[1]>[0]): Promise<string> {
  const { rows } = await c.query<{ id: string }>(
    `insert into public.materiales (autor_id, tipo, origen_url, declaracion_sin_pacientes_en, subido_por)
     values ((select id from public.autores where tipo = 'coni'), 'link', 'https://www.youtube.com/watch?v=abc', now(), $1)
     returning id`,
    [CONI],
  )
  const id = rows[0]?.id
  if (!id) throw new Error("no se creó el material")
  return id
}

describe("Google as a paid provider (5c)", () => {
  it("records a Gemini spend as provider google", async () => {
    await como(comoServicio, async (c) => {
      const { rows } = await c.query<{ proveedor: string }>(
        `insert into public.gastos (proveedor, paso, mes, estimado_usd, clave)
         values ('google', 'transcripcion', date_trunc('month', now())::date, 0.1, 'prueba-gemini-1') returning proveedor`,
      )
      expect(rows[0]?.proveedor).toBe("google")
    })
  })

  it("still refuses an unknown provider in gastos", async () => {
    await como(comoServicio, async (c) => {
      const error = await fallaCon(
        c,
        `insert into public.gastos (proveedor, paso, mes, estimado_usd, clave)
         values ('openai', 'x', date_trunc('month', now())::date, 0.1, 'prueba-gemini-2')`,
      )
      expect(error.code).toBe("23514")
    })
  })

  it("opens a provider pause for google", async () => {
    await como(comoPostgres, async (c) => {
      const { rows } = await c.query<{ nueva: boolean }>(
        "select * from public.abrir_pausa_de_proveedor('google', 'cuota', 'HTTP 429 RESOURCE_EXHAUSTED')",
      )
      expect(rows[0]?.nueva).toBe(true)
    })
  })
})

describe("materiales.minutos_faltantes", () => {
  it("is null by default and readable by Coni", async () => {
    await como(comoConi, async (c) => {
      const id = await crearMaterialDeYoutube(c)
      const { rows } = await c.query<{ minutos_faltantes: unknown }>(
        "select minutos_faltantes from public.materiales where id = $1",
        [id],
      )
      expect(rows[0]).toEqual({ minutos_faltantes: null })
    })
  })

  it("is written by the service role only", async () => {
    await como(comoConi, async (c) => {
      const id = await crearMaterialDeYoutube(c)
      const error = await fallaCon(
        c,
        `update public.materiales set minutos_faltantes = '[{"desde": 1, "hasta": 2}]' where id = $1`,
        [id],
      )
      expect(error.code).toBe("42501")
      await asumir(c, comoServicio)
      await c.query(
        `update public.materiales set minutos_faltantes = '[{"desde": 2490, "hasta": 2690}]' where id = $1`,
        [id],
      )
      const { rows } = await c.query<{ minutos_faltantes: unknown }>(
        "select minutos_faltantes from public.materiales where id = $1",
        [id],
      )
      expect(rows[0]?.minutos_faltantes).toEqual([{ desde: 2490, hasta: 2690 }])
    })
  })
})
