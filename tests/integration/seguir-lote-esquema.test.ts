import { randomUUID } from "node:crypto"
import type pg from "pg"
import { afterAll, describe, expect, it } from "vitest"
import {
  asumir,
  como,
  comoConi,
  comoMantenedor,
  comoOtra,
  comoPostgres,
  comoServicio,
  fallaCon,
  pool,
  type Sesion,
} from "./db"

afterAll(() => pool.end())

const AUTOR = "(select id from public.autores where tipo = 'coni')"
const EN_PAUSA = "La carpeta está en pausa."
type Fila = Record<string, unknown>

const huella = () => (randomUUID() + randomUUID()).replaceAll("-", "")

/** Runs one statement as `sesion` and goes back to Coni. */
async function con(c: pg.PoolClient, sesion: Sesion, sql: string, params: unknown[] = []): Promise<Fila[]> {
  await asumir(c, sesion)
  const { rows } = await c.query<Fila>(sql, params)
  await asumir(c, comoConi)
  return rows
}

async function nuevoLote(c: pg.PoolClient, max = 1): Promise<string> {
  const { rows } = await c.query(`select public.crear_lote(${AUTOR}, 'referente', true, 3, 0, 0, $1, '{}') as id`, [
    max,
  ])
  return rows[0].id
}

const registrar = (lote: string, id: string, h: string): [string, unknown[]] => [
  `select public.registrar_material($1, $2::jsonb || jsonb_build_object('autor_id', ${AUTOR}))`,
  [
    id,
    JSON.stringify({
      tipo: "documento",
      rol: "referente",
      declaracion: true,
      archivo_clave: `materiales/${id}/original.pdf`,
      lote_id: lote,
      huella: h,
    }),
  ],
]

async function nuevoMaterial(c: pg.PoolClient, lote: string, { confirmar = true, h = huella() } = {}): Promise<string> {
  const id = randomUUID()
  await c.query(...registrar(lote, id, h))
  if (confirmar) await c.query("select public.poner_material_en_cola($1)", [id])
  return id
}

const tomar = (c: pg.PoolClient, id: string, corrida: string) =>
  con(c, comoPostgres, "update public.materiales set corrida_id = $2, corrida_desde = now() where id = $1", [
    id,
    corrida,
  ])
const dejar = (c: pg.PoolClient, id: string, estado: string, motivo: string | null = null) =>
  con(
    c,
    comoPostgres,
    "update public.materiales set estado = $2, motivo_fallo = $3, corrida_id = null, corrida_desde = null where id = $1",
    [id, estado, motivo],
  )
/** A paid step, reserved the way the task does it and confirmed at `usd`. */
async function pagar(c: pg.PoolClient, material: string, usd: number): Promise<void> {
  const clave = `material:${material}:afirmaciones-0:${randomUUID()}`
  await con(c, comoServicio, "select public.reservar_gasto_general('anthropic', 'afirmaciones', 0.0001, $1)", [clave])
  await con(c, comoPostgres, "update public.gastos set estado = 'confirmado', real_usd = $2 where clave = $1", [
    clave,
    usd,
  ])
}
const revisar = async (c: pg.PoolClient, id: string) =>
  (await con(c, comoServicio, "select public.revisar_lote($1) as r", [id]))[0]?.r
const lote = async (c: pg.PoolClient, id: string): Promise<Fila> =>
  (await con(c, comoPostgres, "select * from public.lotes where id = $1", [id]))[0] ?? {}
const material = async (c: pg.PoolClient, id: string): Promise<Fila> =>
  (await con(c, comoPostgres, "select * from public.materiales where id = $1", [id]))[0] ?? {}

describe("permisos de 8a-2", () => {
  it.each([
    ["WAV", comoMantenedor],
    ["another account", comoOtra],
  ])("refuses Coni's doors to %s", async (_quien, sesion) => {
    await como(comoConi, async (c) => {
      const id = await nuevoLote(c)
      await asumir(c, sesion)
      for (const sql of [
        "select public.cerrar_subida_de_lote($1, 0)",
        "select public.pausar_lote($1)",
        "select public.seguir_lote($1)",
        "select public.cancelar_lote($1)",
        "select public.deshacer_cancelacion_de_lote($1)",
        "select public.reintentar_lote($1)",
      ])
        expect((await fallaCon(c, sql, [id])).code, sql).toBe("42501")
    })
  })

  it("keeps the task's functions and the internal ones away from Coni", async () => {
    await como(comoConi, async (c) => {
      const id = await nuevoLote(c)
      for (const sql of [
        "select public.revisar_lote($1)",
        "select public.soltar_material_de_lote($1, 'run')",
        "select public.terminar_lote($1)",
        "select public.detener_lote($1, 'coni')",
        "select public.tomar_lote($1)",
        "select public.gastado_de_lote($1)",
      ])
        expect((await fallaCon(c, sql, [id])).code, sql).toBe("42501")
      expect((await fallaCon(c, "select public.mantener_lotes()")).code).toBe("42501")
    })
  })

  it("answers lote_inexistente for a folder that is not there", async () => {
    await como(comoConi, async (c) => {
      const error = await fallaCon(c, "select public.pausar_lote($1)", [randomUUID()])
      expect([error.code, error.message]).toEqual(["P0002", "lote_inexistente"])
    })
  })
})

describe("el gasto de una carpeta", () => {
  it("links the spend to the folder and keeps it when the material is deleted", async () => {
    await como(comoConi, async (c) => {
      const id = await nuevoLote(c)
      const m = await nuevoMaterial(c, id)
      await pagar(c, m, 0.3)
      await con(c, comoPostgres, "delete from public.materiales where id = $1", [m])
      expect(
        await con(c, comoPostgres, "select real_usd::float8 as usd from public.gastos where lote_id = $1", [id]),
      ).toEqual([{ usd: 0.3 }])
    })
  })

  it("leaves out what is reprocessed after the folder ended, and any other spend", async () => {
    await como(comoConi, async (c) => {
      const id = await nuevoLote(c)
      const m = await nuevoMaterial(c, id)
      await dejar(c, m, "listo")
      await c.query("select public.cerrar_subida_de_lote($1, 0)", [id])
      await c.query("select public.reprocesar_material($1)", [m])
      await pagar(c, m, 0.3)
      await con(
        c,
        comoServicio,
        "select public.reservar_gasto_general('anthropic', 'temas', 0.0001, 'material:no-es-uuid:x')",
      )
      expect(await con(c, comoPostgres, "select 1 from public.gastos where lote_id = $1", [id])).toEqual([])
    })
  })
})

describe("el freno", () => {
  it("goes on at exactly 1.2 times the maximum and pauses just over it", async () => {
    await como(comoConi, async (c) => {
      const id = await nuevoLote(c, 1)
      const [corre, espera] = [await nuevoMaterial(c, id), await nuevoMaterial(c, id)]
      await tomar(c, corre, "run_1")
      await pagar(c, corre, 1.2)
      expect(await revisar(c, corre)).toBe("sigue")
      await pagar(c, corre, 0.0001)
      expect(await revisar(c, corre)).toBe("pausado")
      expect(await lote(c, id)).toMatchObject({ motivo_pausa: "desvio" })
      expect(await material(c, espera)).toMatchObject({ motivo_fallo: EN_PAUSA })
      expect(await material(c, corre)).toMatchObject({ motivo_fallo: null, corrida_id: "run_1" })
    })
  })

  it.each([
    ["at least US$ 1 more", 1, 1.3, 2.3],
    ["20% of the maximum when that is more", 10, 13, 15],
  ])("lets her go on with %s", async (_caso, max, gastado, tope) => {
    await como(comoConi, async (c) => {
      const id = await nuevoLote(c, max)
      const m = await nuevoMaterial(c, id)
      await pagar(c, m, gastado)
      expect(await revisar(c, m)).toBe("pausado")
      const { rows } = await c.query("select public.seguir_lote($1) as ids", [id])
      // Nobody had taken it: it waited with the reason, so it is started again.
      expect(rows[0].ids).toEqual([m])
      expect(Number((await lote(c, id)).tope_usd)).toBeCloseTo(tope, 4)
      expect(await revisar(c, m)).toBe("sigue")
    })
  })

  it("keeps the ceiling when the pause was hers", async () => {
    await como(comoConi, async (c) => {
      const id = await nuevoLote(c)
      await nuevoMaterial(c, id)
      await c.query("select public.pausar_lote($1)", [id])
      await c.query("select public.seguir_lote($1)", [id])
      expect((await lote(c, id)).tope_usd).toBeNull()
    })
  })

  it("does not touch a material without a folder", async () => {
    await como(comoConi, async (c) => expect(await revisar(c, randomUUID())).toBe("sigue"))
  })
})

describe("pausar y seguir", () => {
  it("makes a material confirmed during the pause wait, and starts it on Seguir", async () => {
    await como(comoConi, async (c) => {
      const id = await nuevoLote(c)
      const m = await nuevoMaterial(c, id, { confirmar: false })
      await c.query("select public.pausar_lote($1)", [id])
      expect((await material(c, m)).motivo_fallo).toBeNull()
      await c.query("select public.poner_material_en_cola($1)", [m])
      expect((await material(c, m)).motivo_fallo).toBe(EN_PAUSA)
      expect((await c.query("select public.seguir_lote($1) as ids", [id])).rows[0].ids).toEqual([m])
      expect((await material(c, m)).motivo_fallo).toBeNull()
    })
  })

  it("leaves a run that stops waiting, or tells it to start again when she already went on", async () => {
    await como(comoConi, async (c) => {
      const id = await nuevoLote(c)
      const [uno, dos] = [await nuevoMaterial(c, id), await nuevoMaterial(c, id)]
      await tomar(c, uno, "run_1")
      await tomar(c, dos, "run_2")
      const soltar = async (m: string, corrida: string) =>
        (await con(c, comoServicio, "select public.soltar_material_de_lote($1, $2) as r", [m, corrida]))[0]?.r
      await c.query("select public.pausar_lote($1)", [id])
      expect(await soltar(uno, "run_1")).toBe("pausado")
      expect(await material(c, uno)).toMatchObject({ motivo_fallo: EN_PAUSA, corrida_id: null })
      expect((await c.query("select public.seguir_lote($1) as ids", [id])).rows[0].ids).toEqual([uno])
      expect(await soltar(dos, "run_otra")).toBe("ajeno")
      expect(await soltar(dos, "run_2")).toBe("sigue")
      expect(await material(c, dos)).toMatchObject({ motivo_fallo: null, corrida_id: null })
    })
  })

  it("refuses to pause twice, to go on without a pause, and a single retry while paused", async () => {
    await como(comoConi, async (c) => {
      const id = await nuevoLote(c)
      const m = await nuevoMaterial(c, id)
      expect((await fallaCon(c, "select public.seguir_lote($1)", [id])).message).toBe("lote_no_pausado")
      await c.query("select public.pausar_lote($1)", [id])
      expect((await fallaCon(c, "select public.pausar_lote($1)", [id])).message).toBe("lote_no_pausable")
      expect((await fallaCon(c, "select public.reintentar_material($1)", [m])).message).toBe("lote_en_pausa")
      expect((await fallaCon(c, "select public.reintentar_lote($1)", [id])).message).toBe("lote_no_reintentable")
    })
  })
})

describe("cancelar y deshacer", () => {
  it("keeps the ready ones, marks the rest and lets the same file go up again", async () => {
    await como(comoConi, async (c) => {
      const id = await nuevoLote(c)
      const h = huella()
      const [listo, espera, fallido] = [
        await nuevoMaterial(c, id),
        await nuevoMaterial(c, id, { h }),
        await nuevoMaterial(c, id),
      ]
      await dejar(c, listo, "listo")
      await dejar(c, fallido, "fallido", "x")
      expect((await c.query("select public.cancelar_lote($1) as n", [id])).rows[0].n).toBe(2)
      expect((await material(c, listo)).borrar_desde).toBeNull()
      expect((await material(c, espera)).borrar_desde).not.toBeNull()
      expect(await revisar(c, espera)).toBe("cancelado")
      const error = await fallaCon(c, ...registrar(id, randomUUID(), huella()))
      expect([error.code, error.message]).toEqual(["22023", "lote_cancelado"])
      await nuevoMaterial(c, await nuevoLote(c), { h })
    })
  })

  it("refuses to confirm a material of a cancelled folder", async () => {
    await como(comoConi, async (c) => {
      const id = await nuevoLote(c)
      const m = await nuevoMaterial(c, id, { confirmar: false })
      await c.query("select public.cancelar_lote($1)", [id])
      expect((await fallaCon(c, "select public.poner_material_en_cola($1)", [m])).message).toBe("lote_cancelado")
    })
  })

  it("brings back only what the cancellation marked, paused, and Seguir starts it", async () => {
    await como(comoConi, async (c) => {
      const id = await nuevoLote(c)
      const [espera, borrado, fallido] = [
        await nuevoMaterial(c, id),
        await nuevoMaterial(c, id),
        await nuevoMaterial(c, id),
      ]
      await dejar(c, fallido, "fallido", "x")
      await con(
        c,
        comoPostgres,
        "update public.materiales set borrar_desde = now() - interval '5 seconds' where id = $1",
        [borrado],
      )
      await c.query("select public.cancelar_lote($1)", [id])
      await c.query("select public.deshacer_cancelacion_de_lote($1)", [id])
      expect(await lote(c, id)).toMatchObject({ cancelado_en: null, motivo_pausa: "coni" })
      expect(await material(c, espera)).toMatchObject({ borrar_desde: null, motivo_fallo: EN_PAUSA })
      expect(await material(c, fallido)).toMatchObject({ borrar_desde: null, estado: "fallido", motivo_fallo: "x" })
      expect((await material(c, borrado)).borrar_desde).not.toBeNull()
      expect((await c.query("select public.seguir_lote($1) as ids", [id])).rows[0].ids).toEqual([espera])
    })
  })

  it("says it can no longer be undone once the materials are gone", async () => {
    await como(comoConi, async (c) => {
      const id = await nuevoLote(c)
      const m = await nuevoMaterial(c, id)
      await c.query("select public.cancelar_lote($1)", [id])
      await con(c, comoPostgres, "delete from public.materiales where id = $1", [m])
      const error = await fallaCon(c, "select public.deshacer_cancelacion_de_lote($1)", [id])
      expect(error.message).toBe("ya_no_se_puede_deshacer")
    })
  })
})

describe("terminar y reintentar", () => {
  it("ends only with the upload closed and nothing working or waiting", async () => {
    await como(comoConi, async (c) => {
      const id = await nuevoLote(c)
      const [uno, dos] = [await nuevoMaterial(c, id), await nuevoMaterial(c, id)]
      const terminar = async () => (await con(c, comoServicio, "select public.terminar_lote($1) as r", [id]))[0]?.r
      await dejar(c, uno, "listo")
      await dejar(c, dos, "procesando", "tope_mensual")
      expect(await terminar()).toBe(false)
      await dejar(c, dos, "procesando")
      await c.query("select public.cerrar_subida_de_lote($1, 2)", [id])
      expect(await lote(c, id)).toMatchObject({ terminado_en: null, sin_subir: 2 })
      await dejar(c, dos, "fallido", "x")
      expect(await terminar()).toBe(true)
      expect((await lote(c, id)).terminado_en).not.toBeNull()
    })
  })

  it("retries everything that failed or stopped, leaves the ready ones and opens the folder", async () => {
    await como(comoConi, async (c) => {
      const id = await nuevoLote(c)
      const [listo, fallido, detenido] = [
        await nuevoMaterial(c, id),
        await nuevoMaterial(c, id),
        await nuevoMaterial(c, id),
      ]
      await dejar(c, listo, "listo")
      await dejar(c, fallido, "fallido", "x")
      await dejar(c, detenido, "procesando", "tope_mensual")
      await c.query("select public.cerrar_subida_de_lote($1, 0)", [id])
      const { rows } = await c.query("select public.reintentar_lote($1) as ids", [id])
      expect([...rows[0].ids].sort()).toEqual([fallido, detenido].sort())
      expect((await lote(c, id)).terminado_en).toBeNull()
      expect((await material(c, listo)).estado).toBe("listo")
    })
  })

  it("skips a copy of something uploaded since and retries the rest", async () => {
    await como(comoConi, async (c) => {
      const id = await nuevoLote(c)
      const h = huella()
      const copia = await nuevoMaterial(c, id, { confirmar: false, h })
      const otro = await nuevoMaterial(c, id)
      await nuevoMaterial(c, await nuevoLote(c), { h })
      await dejar(c, copia, "procesando", "subida_incompleta")
      await dejar(c, otro, "fallido", "x")
      expect((await c.query("select public.reintentar_lote($1) as ids", [id])).rows[0].ids).toEqual([otro])
      expect((await material(c, copia)).motivo_fallo).toBe("subida_incompleta")
    })
  })

  it("closes the upload of a closed tab after 30 quiet minutes, never one still going", async () => {
    await como(comoConi, async (c) => {
      const [vieja, viva] = [await nuevoLote(c), await nuevoLote(c)]
      const [a, b] = [await nuevoMaterial(c, vieja), await nuevoMaterial(c, viva)]
      for (const m of [a, b]) await dejar(c, m, "listo")
      await con(c, comoPostgres, "update public.lotes set creado_en = now() - interval '1 hour' where id = any($1)", [
        [vieja, viva],
      ])
      await con(
        c,
        comoPostgres,
        "update public.materiales set creado_en = now() - interval '1 hour', confirmado_en = now() - interval '31 minutes' where id = $1",
        [a],
      )
      await con(c, comoServicio, "select public.mantener_lotes()")
      expect(await lote(c, vieja)).toMatchObject({ terminado_en: expect.any(Date), subida_cortada: true })
      expect(await lote(c, viva)).toMatchObject({ subida_cerrada_en: null, terminado_en: null, subida_cortada: false })
      // The tab was only slow: its own count is the good one.
      await c.query("select public.cerrar_subida_de_lote($1, 1)", [vieja])
      expect(await lote(c, vieja)).toMatchObject({ sin_subir: 1, subida_cortada: false })
    })
  })
})

describe("un material reprocesado ya no depende de su carpeta", () => {
  async function reprocesado(c: pg.PoolClient) {
    const id = await nuevoLote(c)
    const [m, otro] = [await nuevoMaterial(c, id), await nuevoMaterial(c, id)]
    await dejar(c, m, "listo")
    await c.query("select public.reprocesar_material($1)", [m])
    return { id, m, otro }
  }

  it("goes on in a paused folder, and the pause leaves no reason on it", async () => {
    await como(comoConi, async (c) => {
      const { id, m, otro } = await reprocesado(c)
      await c.query("select public.pausar_lote($1)", [id])
      expect([await revisar(c, m), await revisar(c, otro)]).toEqual(["sigue", "pausado"])
      expect((await material(c, m)).motivo_fallo).toBeNull()
    })
  })

  it("survives the cancellation of its folder, and goes on after it", async () => {
    await como(comoConi, async (c) => {
      const { id, m, otro } = await reprocesado(c)
      const { rows } = await c.query("select public.cancelar_lote($1) as n", [id])
      expect(rows).toEqual([{ n: 1 }])
      expect((await material(c, m)).borrar_desde).toBeNull()
      expect([await revisar(c, m), await revisar(c, otro)]).toEqual(["sigue", "cancelado"])
      await c.query("select public.deshacer_cancelacion_de_lote($1)", [id])
      expect((await material(c, m)).motivo_fallo).toBeNull()
    })
  })

  it("can be reprocessed after its folder was cancelled, and retried if it fails", async () => {
    await como(comoConi, async (c) => {
      const id = await nuevoLote(c)
      const m = await nuevoMaterial(c, id)
      await dejar(c, m, "listo")
      await c.query("select public.cancelar_lote($1)", [id])
      await c.query("select public.reprocesar_material($1)", [m])
      expect(await revisar(c, m)).toBe("sigue")
      await dejar(c, m, "fallido", "x")
      await c.query("select public.reintentar_material($1)", [m])
      expect(await revisar(c, m)).toBe("sigue")
    })
  })

  it("does not keep its folder open, nor open it again", async () => {
    await como(comoConi, async (c) => {
      const { id, m, otro } = await reprocesado(c)
      await dejar(c, otro, "listo")
      await c.query("select public.cerrar_subida_de_lote($1, 0)", [id])
      expect((await lote(c, id)).terminado_en).not.toBeNull()
      expect(await revisar(c, m)).toBe("sigue")
      await dejar(c, m, "fallido", "x")
      await c.query("select public.reintentar_material($1)", [m])
      expect((await lote(c, id)).terminado_en).not.toBeNull()
    })
  })
})

describe("una corrida que llega tarde", () => {
  it("opens its ended folder, so the spend, the brake and Pausar still hold", async () => {
    await como(comoConi, async (c) => {
      const id = await nuevoLote(c)
      const m = await nuevoMaterial(c, id)
      await dejar(c, m, "procesando", "No alcanzó a empezar. Toca Reintentar.")
      await c.query("select public.cerrar_subida_de_lote($1, 0)", [id])
      expect((await lote(c, id)).terminado_en).not.toBeNull()
      expect(await revisar(c, m)).toBe("sigue")
      expect((await lote(c, id)).terminado_en).toBeNull()
      await pagar(c, m, 1.3)
      expect(await revisar(c, m)).toBe("pausado")
    })
  })
})

it("keeps what could not go up when the folder was cancelled meanwhile", async () => {
  await como(comoConi, async (c) => {
    const id = await nuevoLote(c)
    await nuevoMaterial(c, id)
    await c.query("select public.cancelar_lote($1)", [id])
    await c.query("select public.cerrar_subida_de_lote($1, 2)", [id])
    await c.query("select public.deshacer_cancelacion_de_lote($1)", [id])
    expect(await lote(c, id)).toMatchObject({ sin_subir: 2, subida_cerrada_en: expect.any(Date) })
  })
})
