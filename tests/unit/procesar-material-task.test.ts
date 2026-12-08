// @vitest-environment node
import { describe, expect, it } from "vitest"
import { marcarCobro } from "@/lib/proveedores/anthropic"
import { procesarMaterialTask, reintentoDeMaterial } from "../../trigger/procesar-material"

describe("procesarMaterialTask", () => {
  it("loads with the id the app triggers", () => {
    expect(procesarMaterialTask.id).toBe("procesar-material")
  })
})

describe("reintentoDeMaterial", () => {
  it("never retries an answer Claude billed, even one out of schema, so it is not paid again", () => {
    const fueraDeEsquema = marcarCobro(new Error("Claude devolvió una respuesta que no tiene el formato pedido."), {
      uso: { input_tokens: 10, output_tokens: 10 },
      modelo: "claude-sonnet-5-5",
    })
    expect(reintentoDeMaterial({ error: fueraDeEsquema })).toEqual({ skipRetrying: true })
  })

  it("keeps the retry policy for an error Claude did not bill", () => {
    expect(reintentoDeMaterial({ error: new Error("Anthropic respondió HTTP 529") })).toBeUndefined()
  })
})
