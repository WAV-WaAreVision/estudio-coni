import { describe, expect, it } from "vitest"
import type { Linea } from "@/lib/atribucion/json3"
import { estimarTurnos, huellaDeTurnos } from "@/lib/atribucion/turnos"
import { GUIA_DE_TURNOS, pedidoDeTurnos } from "@/lib/proveedores/anthropic"

describe("estimarTurnos", () => {
  it("prices the sent text at 3 characters per token and one 20-token change every 3 lines, on Opus", () => {
    const lineas: Linea[] = Array.from({ length: 30 }, (_, n) => [n * 3, n * 3 + 3, "x".repeat(100)])
    const tokensDeEntrada = Math.ceil((GUIA_DE_TURNOS.length + pedidoDeTurnos(lineas).length) / 3)
    expect(estimarTurnos(lineas)).toBe(Number(((tokensDeEntrada * 4 + 10 * 20 * 20) / 1_000_000).toFixed(4)))
  })

  it("rounds an odd number of lines up to a whole change", () => {
    const una: Linea[] = [[0, 1, ""]]
    const tokensDeEntrada = Math.ceil((GUIA_DE_TURNOS.length + pedidoDeTurnos(una).length) / 3)
    expect(estimarTurnos(una)).toBe(Number(((tokensDeEntrada * 4 + 20 * 20) / 1_000_000).toFixed(4)))
  })
})

describe("huellaDeTurnos", () => {
  const base = { modelo: "claude-opus-5-5", guia: "guía", pedido: "pedido" }

  it("changes when the model, the guide or the request changes, so a new prompt pays again", () => {
    const h = huellaDeTurnos(base)
    expect(huellaDeTurnos({ ...base })).toBe(h)
    expect(huellaDeTurnos({ ...base, modelo: "claude-sonnet-5-5" })).not.toBe(h)
    expect(huellaDeTurnos({ ...base, guia: "otra guía" })).not.toBe(h)
    expect(huellaDeTurnos({ ...base, pedido: "otro pedido" })).not.toBe(h)
  })
})
