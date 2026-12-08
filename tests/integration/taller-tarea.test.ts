import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { FallaDeConfiguracion } from "@/lib/dominio/falla"
import { notificadorEnMemoria } from "@/lib/proveedores/avisos"
import { alFallarElTaller, ejecutarTaller, MOTIVO_DE_FALLA, motivoDeFalla } from "@/lib/taller/tarea"
import { CONI, pool } from "./db"
import { clienteDeServicio } from "./servicio"
import { limpiarTaller, sembrarPar } from "./taller-siembra"

async function ronda(): Promise<string> {
  const { impostor, tdah } = await sembrarPar()
  const { rows } = await pool.query<{ id: string }>(
    "insert into public.combinaciones (temas, entrada, creada_por) values ($1, 'temas', $2) returning id",
    [[impostor, tdah], CONI],
  )
  const r = await pool.query<{ id: string }>(
    "insert into public.rondas_taller (combinacion_id, numero) values ($1, 1) returning id",
    [rows[0]?.id],
  )
  return r.rows[0]?.id ?? ""
}

const estado = async (id: string) =>
  (await pool.query("select estado, motivo_fallo from public.rondas_taller where id = $1", [id])).rows[0]

beforeEach(limpiarTaller)
afterEach(async () => {
  await limpiarTaller()
  await pool.query("delete from public.pausas_de_proveedor")
})

describe("the Taller task", () => {
  it("fails the round with the pause text and calls nobody when Claude is paused", async () => {
    const id = await ronda()
    await pool.query(
      "insert into public.pausas_de_proveedor (proveedor, motivo, detalle) values ('claude', 'pago', 'x')",
    )
    const r = await ejecutarTaller(
      { rondaId: id, intento: 1 },
      async () => {
        throw new Error("must not build Claude's client while paused")
      },
      async () => clienteDeServicio(),
    )
    expect(r).toMatchObject({ resultado: "fallida" })
    expect((await estado(id)).estado).toBe("fallida")
  })

  it("marks the round failed and then alerts WAV when the run fails for good", async () => {
    const id = await ronda()
    const avisos = notificadorEnMemoria()
    await alFallarElTaller(() => ({ db: clienteDeServicio(), avisos }))({
      payload: { rondaId: id, intento: 1 },
      error: new Error("boom"),
      ctx: { run: { id: "run_prueba" } },
    })
    expect(await estado(id)).toEqual({ estado: "fallida", motivo_fallo: MOTIVO_DE_FALLA })
    expect(avisos.aWavEnviados).toHaveLength(1)
    expect(avisos.aConiEnviados).toHaveLength(0)
  })

  it("says Claude is not connected when the key is missing", () => {
    expect(motivoDeFalla(new FallaDeConfiguracion("sin llave"))).toBe(
      "Claude todavía no está conectado. WAV ya está avisado.",
    )
  })
})
