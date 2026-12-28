import { randomUUID } from "node:crypto"
import { readFileSync } from "node:fs"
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

const AUTOR = "(select id from public.autores where tipo = 'coni')"
const LOTE = `select public.crear_lote(${AUTOR}, 'referente', true, 2, 0, 0.01, 0.5, '{}') as id`
const registrar = (id: string, datos: Record<string, unknown>, archivos: unknown[] = []): [string, unknown[]] => [
  `select public.registrar_material($1, $2::jsonb || jsonb_build_object('autor_id', ${AUTOR}), $3::jsonb) as r`,
  [id, JSON.stringify({ tipo: "documento", rol: "referente", declaracion: true, ...datos }), JSON.stringify(archivos)],
]

const REINTENTAR = "select public.reintentar_material($1)"
const conHuella = (id: string, huella: string) => ({ archivo_clave: `materiales/${id}/original.pdf`, huella })
const detener = async (c: Parameters<typeof asumir>[0], id: string) => {
  await asumir(c, comoPostgres)
  await c.query("update public.materiales set motivo_fallo = 'subida_incompleta' where id = $1", [id])
  await asumir(c, comoConi)
}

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
      expect((await fallaCon(c, "select public.exigir_material_sin_repetir(gen_random_uuid())")).code).toBe("42501")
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

describe("confirmación", () => {
  it("confirms a material that is retried before it was ever confirmed", async () => {
    await como(comoConi, async (c) => {
      const id = randomUUID()
      const huella = "c".repeat(64)
      await c.query(...registrar(id, conHuella(id, huella)))
      await detener(c, id)
      await c.query(REINTENTAR, [id])
      const { rows } = await c.query("select public.buscar_repetidos($1, '{}') as r", [[huella]])
      expect(rows[0]?.r).toMatchObject([{ material_id: id }])
    })
  })

  it("refuses to retry an unconfirmed material whose file is already confirmed, and leaves it as it was", async () => {
    await como(comoConi, async (c) => {
      const [uno, dos] = [randomUUID(), randomUUID()]
      const huella = "d".repeat(64)
      await c.query(...registrar(uno, conHuella(uno, huella)))
      await c.query(...registrar(dos, conHuella(dos, huella)))
      await c.query("select public.poner_material_en_cola($1)", [uno])
      await detener(c, dos)
      const error = await fallaCon(c, REINTENTAR, [dos])
      expect([error.code, error.message]).toEqual(["22023", "material_repetido"])
      const { rows } = await c.query("select motivo_fallo, confirmado_en from public.materiales where id = $1", [dos])
      expect(rows).toEqual([{ motivo_fallo: "subida_incompleta", confirmado_en: null }])
    })
  })

  it("holds the row before looking for duplicates, so nothing moves it in between", async () => {
    const [confirmado, nuevo] = [randomUUID(), randomUUID()]
    const insertar = `insert into public.materiales
        (id, tipo, autor_id, texto_pegado, declaracion_sin_pacientes_en, subido_por, huella, confirmado_en)
      values ($1, 'documento', ${AUTOR}, 'x', now(), $2, $3, $4)`
    await pool.query(insertar, [confirmado, CONI, "e".repeat(64), new Date()])
    await pool.query(insertar, [nuevo, CONI, "e".repeat(64), null])
    const otra = await pool.connect()
    try {
      await otra.query("begin")
      await otra.query("select 1 from public.materiales where id = $1 for update", [nuevo])
      await como(comoConi, async (c) => {
        await c.query("set local lock_timeout = '200ms'")
        expect((await fallaCon(c, "select public.poner_material_en_cola($1)", [nuevo])).code).toBe("55P03")
      })
    } finally {
      await otra.query("rollback")
      otra.release()
      await pool.query("delete from public.materiales where id = any($1)", [[confirmado, nuevo]])
    }
  })
})

describe("backfill de 8a-1", () => {
  const migracion = readFileSync("supabase/migrations/20261230000100_material_de_lote.sql", "utf8")
  // The backfill and the two unique indexes that must still build on what it leaves.
  const relleno = migracion.slice(
    migracion.indexOf("-- Backfill:"),
    migracion.indexOf("-- The confirmed materials, not marked"),
  )

  it("accepts the newer copies of a link, never counting a marked or an unconfirmed one", async () => {
    await como(comoPostgres, async (c) => {
      await c.query("drop index public.materiales_huella_unica, public.materiales_enlace_unico")
      const insertar = async (dia: number, url: string, estado: string, marcado: boolean) => {
        const id = randomUUID()
        await c.query(
          `insert into public.materiales
             (id, tipo, autor_id, origen_url, declaracion_sin_pacientes_en, subido_por, estado, creado_en, borrar_desde)
           values ($1, 'link', ${AUTOR}, $2, now(), $3, $4, make_date(2020, 1, $5), case when $6 then now() end)`,
          [id, url, CONI, estado, dia, marcado],
        )
        return id
      }
      const marcado = await insertar(1, "https://youtu.be/backfill8a1", "listo", true)
      const sinConfirmar = await insertar(2, "https://youtu.be/backfill8a1", "procesando", false)
      const primero = await insertar(3, "https://www.youtube.com/watch?v=backfill8a1", "listo", false)
      const copia = await insertar(4, "https://youtube.com/shorts/backfill8a1", "listo", false)

      await c.query(relleno)

      const { rows } = await c.query(
        `select id, enlace_normalizado as enlace, confirmado_en = creado_en as confirmado,
                repetido_aceptado_en is not null as aceptado
           from public.materiales where id = any($1) order by creado_en`,
        [[marcado, sinConfirmar, primero, copia]],
      )
      const enlace = "youtube:backfill8a1"
      expect(rows).toEqual([
        { id: marcado, enlace, confirmado: true, aceptado: false },
        { id: sinConfirmar, enlace, confirmado: null, aceptado: false },
        { id: primero, enlace, confirmado: true, aceptado: false },
        { id: copia, enlace, confirmado: true, aceptado: true },
      ])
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
