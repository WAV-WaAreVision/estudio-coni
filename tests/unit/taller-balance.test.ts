import { describe, expect, it } from "vitest"
import { avisosDeBalance, delUltimoMes, type PilarActivo, pilaresDeCombinacion } from "@/lib/dominio/taller/balance"

const ACTIVOS: PilarActivo[] = [
  { slug: "game-over-impostora", nombreCorto: "Game Over Impostora", red: "instagram" },
  { slug: "inteligencia-emocional", nombreCorto: "Inteligencia emocional", red: "instagram" },
  { slug: "mujeres-lideres", nombreCorto: "Mujeres líderes", red: "linkedin" },
  { slug: "diagnostico-doble", nombreCorto: "Diagnóstico doble", red: "linkedin" },
]
const toca = (...pilares: [string, "instagram" | "linkedin"][]) => ({
  pilares: pilares.map(([slug, red]) => ({ slug, red })),
})

describe("avisosDeBalance", () => {
  it("says a network had no combinations this month before naming pillars", () => {
    expect(avisosDeBalance([toca(["game-over-impostora", "instagram"])], ACTIVOS)).toEqual([
      "Este mes no combinaste nada para LinkedIn.",
      "Este mes no combinaste nada del pilar Inteligencia emocional en Instagram.",
    ])
  })

  it("names untouched pillars of networks she did combine, at most two lines", () => {
    expect(
      avisosDeBalance([toca(["game-over-impostora", "instagram"], ["mujeres-lideres", "linkedin"])], ACTIVOS),
    ).toEqual([
      "Este mes no combinaste nada del pilar Inteligencia emocional en Instagram.",
      "Este mes no combinaste nada del pilar Diagnóstico doble en LinkedIn.",
    ])
  })

  it("says nothing when every active pillar had a combination", () => {
    const todo = toca(
      ["game-over-impostora", "instagram"],
      ["inteligencia-emocional", "instagram"],
      ["mujeres-lideres", "linkedin"],
      ["diagnostico-doble", "linkedin"],
    )
    expect(avisosDeBalance([todo], ACTIVOS)).toEqual([])
  })

  it("says nothing about a network without active pillars", () => {
    const soloInstagram = ACTIVOS.filter((p) => p.red === "instagram")
    expect(
      avisosDeBalance(
        [toca(["game-over-impostora", "instagram"], ["inteligencia-emocional", "instagram"])],
        soloInstagram,
      ),
    ).toEqual([])
  })
})

describe("delUltimoMes", () => {
  it("keeps the combinations of the last 30 days", () => {
    const ahora = Date.parse("2026-12-31T12:00:00Z")
    const lista = [{ creadaEn: "2026-12-01T12:00:00Z" }, { creadaEn: "2026-11-30T12:00:00Z" }]
    expect(delUltimoMes(lista, ahora)).toEqual([{ creadaEn: "2026-12-01T12:00:00Z" }])
  })
})

describe("pilaresDeCombinacion", () => {
  it("takes every pillar with a network of the combination's topics", () => {
    const temas = new Map([
      [
        "a",
        {
          pilares: [
            { slug: "game-over-impostora", red: "instagram" as const },
            { slug: "general", red: null },
          ],
        },
      ],
      ["b", { pilares: [{ slug: "mujeres-lideres", red: "linkedin" as const }] }],
    ])
    expect(pilaresDeCombinacion(["a", "b", "c"], temas)).toEqual([
      { slug: "game-over-impostora", red: "instagram" },
      { slug: "mujeres-lideres", red: "linkedin" },
    ])
  })

  it("counts a merged topic's combination for the topic that absorbed it", () => {
    const temas = new Map([["a", { pilares: [{ slug: "game-over-impostora", red: "instagram" as const }] }]])
    // "viejo" was merged into "medio", then "medio" into "a": the balance follows the chain to the live topic.
    const fusiones = new Map([
      ["viejo", "medio"],
      ["medio", "a"],
    ])
    expect(pilaresDeCombinacion(["viejo"], temas, fusiones)).toEqual([
      { slug: "game-over-impostora", red: "instagram" },
    ])
  })

  it("drops a merged topic whose chain loops instead of following it for ever", () => {
    const temas = new Map([["a", { pilares: [{ slug: "game-over-impostora", red: "instagram" as const }] }]])
    const fusiones = new Map([
      ["x", "y"],
      ["y", "x"],
    ])
    expect(pilaresDeCombinacion(["x"], temas, fusiones)).toEqual([])
  })
})
