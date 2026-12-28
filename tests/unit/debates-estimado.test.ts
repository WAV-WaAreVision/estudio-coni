// @vitest-environment node
import { describe, expect, it } from "vitest"
import { estimarLote } from "@/lib/debates/revisar"
import { TOPE_DE_LA_PRUEBA_USD } from "@/lib/debates/tareas"
import { enLotes } from "@/lib/dominio/debates"

/** The library of 28-12-2026: 189 ideas of 181 characters with a stance of 45, 16 authors and 559 pairs. */
const IDEAS = Array.from({ length: 189 }, (_, i) => ({
  id: `idea-${i}`,
  autor: "Nombre Apellido Apellido",
  texto: "x".repeat(181),
  postura: "x".repeat(45),
}))

const estimar = (lotes: { a: string; b: string }[][]) =>
  lotes.reduce((suma, pares) => {
    const ids = new Set(pares.flatMap((p) => [p.a, p.b]))
    return suma + estimarLote({ pares, ideas: IDEAS.filter((idea) => ids.has(idea.id)) })
  }, 0)

describe("estimarLote", () => {
  it("prices what is sent and 150 tokens of answer per pair", () => {
    const uno = estimar([[{ a: "idea-0", b: "idea-1" }]])
    const dos = estimar([
      [
        { a: "idea-0", b: "idea-1" },
        { a: "idea-1", b: "idea-0" },
      ],
    ])
    expect(uno).toBeGreaterThan(0)
    expect(dos - uno).toBeGreaterThanOrEqual((150 * 10) / 1_000_000)
  })

  it("keeps the 559 pairs of the real library under the trial's cap, however they are batched", () => {
    const pares = Array.from({ length: 559 }, (_, i) => ({
      a: `idea-${i % 189}`,
      b: `idea-${(i + 1 + Math.floor(i / 189)) % 189}`,
    }))
    const agrupados = estimar(enLotes(pares))
    // The worst case: 25 pairs that share no idea, 50 ideas in every batch.
    const sueltos = Array.from({ length: 25 }, (_, i) => ({ a: `idea-${2 * i}`, b: `idea-${2 * i + 1}` }))
    const peor = estimar(Array.from({ length: Math.ceil(559 / 25) }, () => sueltos))
    expect(agrupados).toBeLessThan(peor)
    expect(peor).toBeLessThan(TOPE_DE_LA_PRUEBA_USD)
  })
})
