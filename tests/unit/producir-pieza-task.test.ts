// @vitest-environment node
import { describe, expect, it } from "vitest"
import { marcarCobro } from "@/lib/proveedores/anthropic"
import { CONFIGURACION_PRODUCIR, producirPiezaTask, reintentoDeProducir } from "../../trigger/producir-pieza"

describe("producirPiezaTask", () => {
  it("loads with the id the rest of the system triggers", () => {
    expect(producirPiezaTask.id).toBe("producir-pieza")
  })

  it("has time for Claude's worst case and her voice of the draft, one run at a time", () => {
    expect(CONFIGURACION_PRODUCIR).toEqual({ id: "producir-pieza", maxDuration: 1200, queue: { concurrencyLimit: 1 } })
  })
})

describe("reintentoDeProducir", () => {
  it("never retries an answer Claude billed, even one out of schema, so it is not paid again", () => {
    const fueraDeEsquema = marcarCobro(new Error("Claude devolvió una respuesta que no tiene el formato pedido."), {
      uso: { input_tokens: 10, output_tokens: 10 },
      modelo: "claude-opus-5-5",
    })
    expect(reintentoDeProducir({ error: fueraDeEsquema })).toEqual({ skipRetrying: true })
  })

  it("keeps the retry policy for an error Claude did not bill", () => {
    expect(reintentoDeProducir({ error: new Error("Anthropic respondió HTTP 529") })).toBeUndefined()
  })
})
