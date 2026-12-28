import { randomUUID } from "node:crypto"
import { afterAll, describe, expect, it } from "vitest"
import { como, comoConi, comoMantenedor, comoOtra, comoServicio, fallaCon, pool } from "./db"

afterAll(() => pool.end())

const AUTOR = "(select id from public.autores where tipo = 'coni')"
const LOTE = `select public.crear_lote(${AUTOR}, 'referente', true, 2, 0, 0.01, 0.5, '{}') as id`
const registrar = (id: string, datos: Record<string, unknown>, archivos: unknown[] = []): [string, unknown[]] => [
  `select public.registrar_material($1, $2::jsonb || jsonb_build_object('autor_id', ${AUTOR}), $3::jsonb) as r`,
  [id, JSON.stringify({ tipo: "documento", rol: "referente", declaracion: true, ...datos }), JSON.stringify(archivos)],
]

describe("permisos de 8a-1", () => {
  it.each([
    ["WAV", comoMantenedor],
    ["another account", comoOtra],
  ])("refuses the four doors to %s", async (_quien, sesion) => {
    await como(sesion, async (c) => {
      for (const sql of [
        LOTE,
        "select public.buscar_repetidos('{}', '{}')",
        "select public.registrar_material(gen_random_uuid(), '{}')",
        "select public.pedir_lectura_de_pantalla(gen_random_uuid())",
      ])
        expect((await fallaCon(c, sql)).message).toBe("sin_permiso")
      expect((await c.query("select 1 from public.lotes")).rowCount).toBe(0)
    })
  })

  it("keeps the internal search closed and lets nobody write a batch by hand", async () => {
    await como(comoConi, async (c) => {
      expect((await fallaCon(c, "select * from public.materiales_repetidos('{}', '{}')")).code).toBe("42501")
      expect((await fallaCon(c, "delete from public.lotes")).code).toBe("42501")
    })
  })
})

describe("registrar_material", () => {
  it("requires the declaration, for the batch too", async () => {
    await como(comoConi, async (c) => {
      expect((await fallaCon(c, ...registrar(randomUUID(), { declaracion: false }))).message).toBe("falta_declaracion")
      expect((await fallaCon(c, LOTE.replace("true", "false"))).message).toBe("falta_declaracion")
    })
  })

  it("creates the material with its batch, its images and their fingerprints", async () => {
    await como(comoConi, async (c) => {
      const lote = (await c.query<{ id: string }>(LOTE)).rows[0]?.id
      const id = randomUUID()
      const clave = `materiales/${id}/original-01.jpg`
      const foto = { orden: 1, archivo_clave: clave, huella: "a".repeat(64) }
      const { rows } = await c.query(...registrar(id, { tipo: "imagen", archivo_clave: clave, lote_id: lote }, [foto]))
      expect(rows).toEqual([{ r: { estado: "creado" } }])
      const guardado = await c.query(
        `select m.lote_id, m.confirmado_en, a.huella from public.materiales m
           join public.materiales_archivos a on a.material_id = m.id where m.id = $1`,
        [id],
      )
      expect(guardado.rows).toEqual([{ lote_id: lote, confirmado_en: null, huella: "a".repeat(64) }])
    })
  })

  it("counts a duplicate only once confirmed, and stamps the confirmation", async () => {
    await como(comoConi, async (c) => {
      const datos = (id: string) => ({ archivo_clave: `materiales/${id}/original.pdf`, huella: "b".repeat(64) })
      const [uno, dos, tres] = [randomUUID(), randomUUID(), randomUUID()]
      await c.query(...registrar(uno, datos(uno)))
      await c.query(...registrar(dos, datos(dos)))
      await c.query("select public.poner_material_en_cola($1)", [uno])
      const { rows } = await c.query("select confirmado_en is not null as si from public.materiales where id = $1", [
        uno,
      ])
      expect(rows).toEqual([{ si: true }])
      expect((await fallaCon(c, "select public.poner_material_en_cola($1)", [dos])).message).toBe("material_repetido")
      const { rows: repetido } = await c.query(...registrar(tres, datos(tres)))
      expect(repetido[0]?.r).toMatchObject({ estado: "repetido", repetidos: [{ material_id: uno }] })
    })
  })

  it("refuses more than 500 fingerprints in one search", async () => {
    await como(comoConi, async (c) => {
      const error = await fallaCon(c, "select public.buscar_repetidos(array_fill('x'::text, array[501]), '{}')")
      expect(error.message).toBe("demasiados")
    })
  })
})

describe("recalcular_tema", () => {
  it("waits for the run that holds the topic instead of writing over it", async () => {
    const vector = `[${Array.from({ length: 1024 }, (_, i) => (i === 0 ? 1 : 0)).join(",")}]`
    const { rows } = await pool.query<{ id: string }>(
      "insert into public.temas (nombre, descripcion, centroide) values ('Tema 8a', 'd', $1::extensions.vector) returning id",
      [vector],
    )
    const id = rows[0]?.id
    const otra = await pool.connect()
    try {
      await otra.query("begin")
      await otra.query("select 1 from public.temas where id = $1 for update", [id])
      await como(comoServicio, async (c) => {
        await c.query("set local lock_timeout = '200ms'")
        expect((await fallaCon(c, "select public.recalcular_tema($1)", [id])).code).toBe("55P03")
      })
    } finally {
      await otra.query("rollback")
      otra.release()
      await pool.query("delete from public.temas where id = $1", [id])
    }
  })
})
