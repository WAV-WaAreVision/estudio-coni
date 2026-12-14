import { describe, expect, it } from "vitest"
import { normalizar, palabrasDe } from "@/lib/atribucion/calce"

describe("normalizar", () => {
  it("drops fillers, punctuation and accents and lowercases", () => {
    expect(normalizar("Uh, what LLMs have brought (um) is Émotion!")).toEqual([
      "what",
      "llms",
      "have",
      "brought",
      "is",
      "emotion",
    ])
  })

  it("collapses a word or a pair said twice in a row, as auto-captions repeat them", () => {
    expect(normalizar("we do see a high a high association from what the the scales")).toEqual([
      "we",
      "do",
      "see",
      "a",
      "high",
      "association",
      "from",
      "what",
      "the",
      "scales",
    ])
  })

  it("drops uh-huh written with a hyphen", () => {
    expect(normalizar("uh-huh right")).toEqual(["right"])
  })
})

describe("palabrasDe", () => {
  it("gives every word its part's start, end and speaker, and skips parts without a minute", () => {
    expect(
      palabrasDe([
        { texto: "Hello there.", ubicacion: { segundo: 10, hasta: 12, hablante: "speaker_1", pista: "voz" } },
        { texto: "No minute.", ubicacion: { pagina: null } },
        { texto: "Bye", ubicacion: { segundo: 20, pista: "voz" } },
      ]),
    ).toEqual([
      { palabra: "hello", segundo: 10, hasta: 12, hablante: "speaker_1" },
      { palabra: "there", segundo: 10, hasta: 12, hablante: "speaker_1" },
      { palabra: "bye", segundo: 20, hasta: 20, hablante: null },
    ])
  })
})
