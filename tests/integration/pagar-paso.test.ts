import Anthropic from "@anthropic-ai/sdk"
import { HttpResponse, http } from "msw"
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest"
import { z } from "zod"
import { type ContextoDePago, pagarPaso } from "@/lib/ingesta/gasto-material"
import { almacenEnMemoria } from "@/lib/proveedores/almacen"
import { pedirJson } from "@/lib/proveedores/anthropic/nucleo"
import { servidor } from "../msw"
import { pool, sinLimiteFijado } from "./db"
import { COSTO_CLAUDE_SONNET, URL_CLAUDE, USO } from "./procesar-comun"
import { clienteDeServicio } from "./servicio"

const db = clienteDeServicio()
const PASO = "prueba_cobro_de_falla"

afterAll(() => pool.end())
const limpiar = () => pool.query("delete from public.gastos where paso = $1", [PASO])
beforeEach(async () => {
  await limpiar()
  await sinLimiteFijado()
})
afterEach(async () => {
  await limpiar()
  await sinLimiteFijado()
})

const contexto = (): ContextoDePago => ({
  db,
  almacen: almacenEnMemoria(),
  ahora: () => new Date().toISOString(),
  clave: (paso) => `${paso}:${crypto.randomUUID()}`,
  verificar: () => Promise.resolve(),
})

/** Claude answers, and bills, a text that breaks the schema. */
function claudeCobraFueraDeEsquema(): void {
  servidor.use(
    http.post(URL_CLAUDE, () =>
      HttpResponse.json({
        id: "msg_prueba",
        type: "message",
        role: "assistant",
        model: "claude-sonnet-5-5",
        content: [{ type: "text", text: JSON.stringify({ nombres: "no es una lista" }) }],
        stop_reason: "end_turn",
        stop_sequence: null,
        usage: USO,
      }),
    ),
  )
}

const llamarAClaude = async () => {
  const cliente = new Anthropic({ apiKey: "sk-ant-clave-de-prueba", maxRetries: 0 })
  await pedirJson(cliente, "nombrarTemas", {
    guia: "g",
    usuario: "u",
    esquema: z.object({ nombres: z.array(z.string()) }),
  })
  return { datos: null, realUsd: 0 }
}

async function gastos() {
  const { rows } = await pool.query<{ estado: string; real_usd: string | null }>(
    "select estado, real_usd::text from public.gastos where paso = $1",
    [PASO],
  )
  return rows.map((r) => ({ estado: r.estado, realUsd: r.real_usd === null ? null : Number(r.real_usd) }))
}

describe("pagarPaso when the call fails after Claude billed an answer", () => {
  it("confirms the billed cost by default when the provider is anthropic", async () => {
    claudeCobraFueraDeEsquema()

    await expect(
      pagarPaso(contexto(), { proveedor: "anthropic", paso: PASO, estimadoUsd: 0.01, llamar: llamarAClaude }),
    ).rejects.toThrow("formato pedido")

    expect(await gastos()).toEqual([{ estado: "confirmado", realUsd: COSTO_CLAUDE_SONNET }])
  })

  it("lets the step's own cobroDeFalla win over the default", async () => {
    claudeCobraFueraDeEsquema()

    await expect(
      pagarPaso(contexto(), {
        proveedor: "anthropic",
        paso: PASO,
        estimadoUsd: 0.01,
        llamar: llamarAClaude,
        cobroDeFalla: () => 0.0042,
      }),
    ).rejects.toThrow()

    expect(await gastos()).toEqual([{ estado: "confirmado", realUsd: 0.0042 }])
  })

  it("releases the reservation when Claude never answered", async () => {
    servidor.use(http.post(URL_CLAUDE, () => HttpResponse.json({ error: { type: "api_error" } }, { status: 500 })))

    await expect(
      pagarPaso(contexto(), { proveedor: "anthropic", paso: PASO, estimadoUsd: 0.01, llamar: llamarAClaude }),
    ).rejects.toThrow()

    expect(await gastos()).toEqual([{ estado: "liberado", realUsd: null }])
  })

  it("still releases the reservation of a provider other than anthropic", async () => {
    claudeCobraFueraDeEsquema()

    await expect(
      pagarPaso(contexto(), { proveedor: "voyage", paso: PASO, estimadoUsd: 0.01, llamar: llamarAClaude }),
    ).rejects.toThrow()

    expect(await gastos()).toEqual([{ estado: "liberado", realUsd: null }])
  })
})
