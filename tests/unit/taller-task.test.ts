// @vitest-environment node
import Anthropic from "@anthropic-ai/sdk"
import { HttpResponse, http } from "msw"
import { describe, expect, it } from "vitest"
import { CLAUDE_ESPERA_MOTOR_MS } from "@/lib/produccion/deps-reales"
import { decisionSinRepetirCobro } from "@/lib/produccion/reintentos"
import { escribirOpcionesTaller } from "@/lib/proveedores/anthropic"
import { ENTRADA_DEL_TALLER } from "@/lib/taller/tarea"
import { COLA_DEL_TALLER, CONFIGURACION_TALLER, tallerCombinarTask } from "../../trigger/taller-combinar"
import { PILARES_DE_PRUEBA } from "../fixtures/pilares"
import { servidor } from "../msw"

describe("tallerCombinarTask", () => {
  it("loads with the id the app triggers, on a queue of its own with one run at a time", () => {
    expect(tallerCombinarTask.id).toBe("taller-combinar")
    expect(CONFIGURACION_TALLER.queue).toBe(COLA_DEL_TALLER)
    expect(COLA_DEL_TALLER.concurrencyLimit).toBe(1)
  })

  it("leaves room for one whole Claude wait inside its maximum duration", () => {
    expect(CLAUDE_ESPERA_MOTOR_MS).toBeLessThan(CONFIGURACION_TALLER.maxDuration * 1000)
  })

  it("accepts a round and an attempt and refuses anything else", () => {
    expect(ENTRADA_DEL_TALLER.safeParse({ rondaId: "11111111-1111-4111-8111-111111111111", intento: 2 }).success).toBe(
      true,
    )
    expect(ENTRADA_DEL_TALLER.safeParse({ rondaId: "x", intento: 0 }).success).toBe(false)
  })
})

/** The error `escribirOpcionesTaller` throws when Claude answers (and bills) a text that breaks the schema. */
async function errorFueraDeEsquema(): Promise<unknown> {
  servidor.use(
    http.post("https://api.anthropic.com/v1/messages", () =>
      HttpResponse.json({
        id: "msg_prueba",
        type: "message",
        role: "assistant",
        model: "claude-opus-5-5",
        content: [{ type: "text", text: JSON.stringify({ opciones: "ninguna" }) }],
        stop_reason: "end_turn",
        stop_sequence: null,
        usage: { input_tokens: 10, output_tokens: 10, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 },
      }),
    ),
  )
  return escribirOpcionesTaller({
    cliente: new Anthropic({ apiKey: "sk-ant-prueba", maxRetries: 0 }),
    pedido: {
      temas: [{ id: "a", nombre: "Tema" }],
      candidatas: [],
      yaPropuestas: [],
      contexto: { guia: "GUIA", estrategia: [], vozPropia: [], pilares: PILARES_DE_PRUEBA },
      cantidad: 5,
    },
  }).then(
    () => null,
    (error: unknown) => error,
  )
}

describe("the Taller's retry decision (decisionSinRepetirCobro)", () => {
  it("skips the retries when Claude billed an answer that breaks the schema, so a round never pays three times", async () => {
    const error = await errorFueraDeEsquema()
    expect(error).toBeInstanceOf(Error)
    expect(decisionSinRepetirCobro(error)).toEqual({ skipRetrying: true })
  })

  it("keeps the retry policy for an error Claude did not bill, which may be transient", () => {
    expect(decisionSinRepetirCobro(new Error("Anthropic respondió HTTP 529"))).toBeUndefined()
  })
})
