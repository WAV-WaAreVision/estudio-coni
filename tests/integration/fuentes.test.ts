import type pg from "pg"
import { afterAll, describe, expect, it } from "vitest"
import {
  asumir,
  CONI,
  como,
  comoConi,
  comoMantenedor,
  comoOtra,
  comoPostgres,
  comoServicio,
  fallaCon,
  pool,
} from "./db"

afterAll(() => pool.end())

type Cliente = pg.PoolClient

async function crearFuente(c: Cliente, nombre: string, anio: number | null = null): Promise<string> {
  const { rows } = await c.query<{ id: string }>("select public.crear_fuente($1, $2, null, null) as id", [nombre, anio])
  const id = rows[0]?.id
  if (!id) throw new Error("No se creó la fuente")
  return id
}

/** Coni cannot write `anio` directly, so the material is seeded as the database owner and the actor is restored. */
async function sembrarMaterial(c: Cliente, anio: number | null): Promise<string> {
  await asumir(c, comoPostgres)
  const { rows } = await c.query<{ id: string }>(
    `insert into public.materiales (tipo, autor_id, texto_pegado, declaracion_sin_pacientes_en, subido_por, anio)
     values ('documento', (select id from public.autores where tipo = 'coni'), 'hola', now(), $1, $2) returning id`,
    [CONI, anio],
  )
  await asumir(c, comoConi)
  const id = rows[0]?.id
  if (!id) throw new Error("No se creó el material")
  return id
}

async function asignar(c: Cliente, material: string, fuente: string | null): Promise<void> {
  await c.query("select public.asignar_fuente($1, $2)", [material, fuente])
}

async function materialDe(c: Cliente, id: string): Promise<{ anio: number | null; fuente_id: string | null }> {
  const { rows } = await c.query<{ anio: number | null; fuente_id: string | null }>(
    "select anio, fuente_id from public.materiales where id = $1",
    [id],
  )
  const fila = rows[0]
  if (!fila) throw new Error("No está el material")
  return fila
}

describe("fuentes", () => {
  it("lets Coni create an event and answers the same id for a repeated name", async () => {
    await como(comoConi, async (c) => {
      const { rows } = await c.query<{ id: string }>(
        "select public.crear_fuente('Simposio de Salud Digital', 2025::smallint, ' UC ', 'https://uc.cl') as id",
      )
      const id = rows[0]?.id
      const repetida = await crearFuente(c, "  simposio de salud DÍGITAL ")
      expect(repetida).toBe(id)
      const fila = await c.query("select nombre, anio, organizador, enlace from public.fuentes where id = $1", [id])
      expect(fila.rows[0]).toEqual({
        nombre: "Simposio de Salud Digital",
        anio: 2025,
        organizador: "UC",
        enlace: "https://uc.cl",
      })
    })
  })

  it("refuses the maintainer, another member and anon on every function", async () => {
    for (const sesion of [comoMantenedor, comoOtra]) {
      await como(sesion, async (c) => {
        for (const sql of [
          "select public.crear_fuente('X', null, null, null)",
          "select public.editar_fuente(gen_random_uuid(), 'X', null, null, null)",
          "select public.asignar_fuente(gen_random_uuid(), null)",
        ]) {
          const error = await fallaCon(c, sql)
          expect(error.code).toBe("42501")
          expect(error.message).toBe("solo_coni")
        }
      })
    }
    await como(comoConi, async (c) => {
      await c.query("set local role anon")
      const error = await fallaCon(c, "select public.crear_fuente('X', null, null, null)")
      expect(error.code).toBe("42501")
    })
  })

  it("lets Coni and the maintainer read events and hides them from other members", async () => {
    await como(comoConi, async (c) => {
      await crearFuente(c, "Leído")
      expect((await c.query("select 1 from public.fuentes")).rowCount).toBe(1)
      await asumir(c, comoMantenedor)
      expect((await c.query("select 1 from public.fuentes")).rowCount).toBe(1)
      await asumir(c, comoOtra)
      expect((await c.query("select 1 from public.fuentes")).rowCount).toBe(0)
    })
  })

  it("does not let members write the table or the material's event directly", async () => {
    await como(comoConi, async (c) => {
      expect((await fallaCon(c, "insert into public.fuentes (nombre) values ('X')")).code).toBe("42501")
      expect((await fallaCon(c, "update public.fuentes set nombre = 'X'")).code).toBe("42501")
      expect((await fallaCon(c, "delete from public.fuentes")).code).toBe("42501")
      expect((await fallaCon(c, "update public.materiales set fuente_id = null")).code).toBe("42501")
    })
  })

  it("rejects an empty name, a bad link and a year out of range", async () => {
    await como(comoConi, async (c) => {
      const vacia = await fallaCon(c, "select public.crear_fuente('  ', null, null, null)")
      expect(vacia).toMatchObject({ code: "22023", message: "fuente_vacia" })
      expect((await fallaCon(c, "select public.crear_fuente('A', null, null, 'uc.cl')")).code).toBe("23514")
      expect((await fallaCon(c, "select public.crear_fuente('B', 1800::smallint, null, null)")).code).toBe("23514")
    })
  })

  it("gives a material without year the event's year and never overwrites one", async () => {
    await como(comoConi, async (c) => {
      const fuente = await crearFuente(c, "Congreso 2024", 2024)
      const sinAnio = await sembrarMaterial(c, null)
      const conAnio = await sembrarMaterial(c, 2019)
      await asignar(c, sinAnio, fuente)
      await asignar(c, conAnio, fuente)
      expect(await materialDe(c, sinAnio)).toEqual({ anio: 2024, fuente_id: fuente })
      expect(await materialDe(c, conAnio)).toEqual({ anio: 2019, fuente_id: fuente })
      await asignar(c, sinAnio, null)
      expect(await materialDe(c, sinAnio)).toEqual({ anio: 2024, fuente_id: null })
    })
  })

  it("leaves the year empty when the event has none", async () => {
    await como(comoConi, async (c) => {
      const fuente = await crearFuente(c, "Sin año")
      const material = await sembrarMaterial(c, null)
      await asignar(c, material, fuente)
      expect(await materialDe(c, material)).toEqual({ anio: null, fuente_id: fuente })
    })
  })

  it("refuses an unknown event and a material that is gone or marked for deletion", async () => {
    await como(comoConi, async (c) => {
      const fuente = await crearFuente(c, "Existe")
      const material = await sembrarMaterial(c, null)
      const sinFuente = await fallaCon(c, "select public.asignar_fuente($1, gen_random_uuid())", [material])
      expect(sinFuente).toMatchObject({ code: "P0002", message: "fuente_no_existe" })
      const sinMaterial = await fallaCon(c, "select public.asignar_fuente(gen_random_uuid(), $1)", [fuente])
      expect(sinMaterial).toMatchObject({ code: "P0002", message: "material_no_existe" })
      await c.query("select public.marcar_material_para_borrar($1, true)", [material])
      const marcado = await fallaCon(c, "select public.asignar_fuente($1, $2)", [material, fuente])
      expect(marcado).toMatchObject({ code: "P0002", message: "material_no_existe" })
    })
  })

  it("edits an event, keeps the materials' own year and refuses another event's name", async () => {
    await como(comoConi, async (c) => {
      const a = await crearFuente(c, "Evento A", 2020)
      await crearFuente(c, "Evento B")
      const material = await sembrarMaterial(c, null)
      await asignar(c, material, a)
      await c.query("select public.editar_fuente($1, ' Evento A2 ', 2021::smallint, ' Org ', 'http://a.cl')", [a])
      const fila = await c.query("select nombre, anio, organizador, enlace from public.fuentes where id = $1", [a])
      expect(fila.rows[0]).toEqual({ nombre: "Evento A2", anio: 2021, organizador: "Org", enlace: "http://a.cl" })
      expect((await materialDe(c, material)).anio).toBe(2020)
      const repetida = await fallaCon(c, "select public.editar_fuente($1, 'evento b', null, null, null)", [a])
      expect(repetida).toMatchObject({ code: "23505", message: "fuente_repetida" })
      const vacia = await fallaCon(c, "select public.editar_fuente($1, ' ', null, null, null)", [a])
      expect(vacia).toMatchObject({ code: "22023", message: "fuente_vacia" })
      const noExiste = await fallaCon(c, "select public.editar_fuente(gen_random_uuid(), 'Z', null, null, null)")
      expect(noExiste).toMatchObject({ code: "P0002", message: "fuente_no_existe" })
    })
  })

  it("keeps an event in use from being deleted", async () => {
    await como(comoConi, async (c) => {
      const fuente = await crearFuente(c, "En uso")
      const material = await sembrarMaterial(c, null)
      await asignar(c, material, fuente)
      await asumir(c, comoServicio)
      const error = await fallaCon(c, "delete from public.fuentes where id = $1", [fuente])
      expect(error.code).toBe("23503")
    })
  })

  it("counts only visible materials of an event", async () => {
    await como(comoConi, async (c) => {
      const fuente = await crearFuente(c, "Contado")
      const m1 = await sembrarMaterial(c, null)
      const m2 = await sembrarMaterial(c, null)
      await asignar(c, m1, fuente)
      await asignar(c, m2, fuente)
      await c.query("select public.marcar_material_para_borrar($1, true)", [m2])
      const { rows } = await c.query<{ n: number }>("select public.materiales_de_fuente($1) as n", [fuente])
      expect(rows[0]?.n).toBe(1)
      await asumir(c, comoOtra)
      const otra = await fallaCon(c, "select public.materiales_de_fuente($1)", [fuente])
      expect(otra.code).toBe("42501")
    })
  })

  it("logs every change of an event in eventos", async () => {
    await como(comoConi, async (c) => {
      const fuente = await crearFuente(c, "Registrado")
      await c.query("select public.editar_fuente($1, 'Registrado 2', null, null, null)", [fuente])
      await asumir(c, comoPostgres)
      const { rows } = await c.query<{ operacion: string }>(
        "select operacion from public.eventos where tabla = 'fuentes' and datos ->> 'id' = $1 order by id",
        [fuente],
      )
      expect(rows.map((r) => r.operacion)).toEqual(["insert", "update"])
    })
  })
})
