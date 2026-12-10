import { describe, expect, it } from "vitest"
import { PausaDeProveedor } from "@/lib/dominio/pausas"
import { asuntoDePausa, cuerpoDePausa } from "@/lib/pausas/abrir"

describe("WAV's email for a Gemini pause (5c)", () => {
  it.each([
    ["pago", "https://aistudio.google.com"],
    ["cuota", "https://aistudio.google.com"],
    ["llave", "GEMINI_API_KEY"],
  ] as const)("names Gemini and says how to fix %s", (motivo, arreglo) => {
    const pausa = new PausaDeProveedor("google", motivo, "Gemini respondió HTTP 402", 402)
    expect(asuntoDePausa(pausa)).toMatch(/^Gemini \(Google\) en pausa: /)
    expect(cuerpoDePausa(pausa)).toContain(arreglo)
  })
})
