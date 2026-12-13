// @vitest-environment node

import Anthropic from "@anthropic-ai/sdk"
import { HttpResponse, http } from "msw"
import { describe, expect, it } from "vitest"
import { Falla, FallaDeConfiguracion } from "@/lib/dominio/falla"
import { PausaDeProveedor } from "@/lib/dominio/pausas"
import { decisionDeReintento, decisionSinRepetirCobro } from "@/lib/produccion/reintentos"
import { acortarLaminas, RechazoDeClaude, RespuestaCortada } from "@/lib/proveedores/anthropic"
import { RespuestaInservibleDeGemini, SinRespuestaDeGemini } from "@/lib/proveedores/gemini"
import { LAMINAS_DE_PRUEBA } from "../fixtures/carrusel"
import { servidor } from "../msw"

describe("decisionDeReintento", () => {
  it("skips the retries of a provider pause, which only WAV can fix", () => {
    expect(decisionDeReintento(new PausaDeProveedor("heygen", "cuota", "HeyGen respondió HTTP 402", 402))).toEqual({
      skipRetrying: true,
    })
  })

  it("skips the retries of a configuration problem", () => {
    expect(decisionDeReintento(new FallaDeConfiguracion("Falta la llave"))).toEqual({ skipRetrying: true })
  })

  it("skips the retries when Claude refused, because asking again gets the same answer", () => {
    expect(decisionDeReintento(new RechazoDeClaude())).toEqual({ skipRetrying: true })
  })

  it("skips the retries when Claude's answer was cut at max_tokens", () => {
    expect(decisionDeReintento(new RespuestaCortada())).toEqual({ skipRetrying: true })
  })

  it("keeps the retry policy for a plain error, which may be transient", () => {
    expect(decisionDeReintento(new Error("ElevenLabs respondió HTTP 503"))).toBeUndefined()
  })

  it("keeps the retry policy for an error written for Coni", () => {
    expect(decisionDeReintento(new Falla("Esta pieza cambió mientras la mirabas."))).toBeUndefined()
  })

  it("keeps the retry policy for something that is not an error", () => {
    expect(decisionDeReintento("boom")).toBeUndefined()
    expect(decisionDeReintento(undefined)).toBeUndefined()
  })
})

/** The error `acortarLaminas` throws when Claude answers (and bills) a text that breaks the schema. */
async function errorFueraDeEsquema(): Promise<unknown> {
  servidor.use(
    http.post("https://api.anthropic.com/v1/messages", () =>
      HttpResponse.json({
        id: "msg_prueba",
        type: "message",
        role: "assistant",
        model: "claude-opus-5-5",
        content: [{ type: "text", text: JSON.stringify({ laminas: "ninguna" }) }],
        stop_reason: "end_turn",
        stop_sequence: null,
        usage: { input_tokens: 10, output_tokens: 10, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 },
      }),
    ),
  )
  return acortarLaminas({
    cliente: new Anthropic({ apiKey: "sk-ant-prueba", maxRetries: 0 }),
    guia: "GUIA",
    laminas: LAMINAS_DE_PRUEBA,
    largas: [0],
  }).then(
    () => null,
    (error: unknown) => error,
  )
}

describe("decisionSinRepetirCobro", () => {
  it("skips the retries when Claude billed an answer that breaks the schema, so a run never pays it again", async () => {
    const error = await errorFueraDeEsquema()
    expect(error).toBeInstanceOf(Error)
    expect(decisionDeReintento(error)).toBeUndefined()
    expect(decisionSinRepetirCobro(error)).toEqual({ skipRetrying: true })
  })

  it("keeps the shared decision for a refusal and a pause", () => {
    expect(decisionSinRepetirCobro(new RechazoDeClaude())).toEqual({ skipRetrying: true })
    expect(decisionSinRepetirCobro(new PausaDeProveedor("claude", "cuota", "HTTP 400", 400))).toEqual({
      skipRetrying: true,
    })
  })

  it("keeps the retry policy for an error Claude did not bill, which may be transient", () => {
    expect(decisionSinRepetirCobro(new Error("Anthropic respondió HTTP 529"))).toBeUndefined()
  })
})

describe("decisionSinRepetirCobro with Gemini (5c)", () => {
  it("does not pay again for an answer Gemini billed and nobody could use", () => {
    const inservible = new RespuestaInservibleDeGemini("Gemini devolvió una transcripción que no es JSON.", {
      entrada: 1000,
      salida: 100,
    })
    expect(decisionSinRepetirCobro(inservible)).toEqual({ skipRetrying: true })
  })

  it("keeps retrying a connection that dropped or timed out", () => {
    expect(decisionSinRepetirCobro(SinRespuestaDeGemini.desde(new TypeError("fetch failed")))).toBeUndefined()
    expect(decisionSinRepetirCobro(SinRespuestaDeGemini.desde(new DOMException("x", "TimeoutError")))).toBeUndefined()
  })
})
