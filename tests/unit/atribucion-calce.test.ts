import { describe, expect, it } from "vitest"
import { calzar, normalizar, type Palabra, palabrasDe } from "@/lib/atribucion/calce"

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

  it("splits words joined by hyphens, dashes or slashes, as auto-captions write them apart", () => {
    expect(normalizar("self-harm and well\u2010being \u2013 risk\u2014now and/or")).toEqual([
      "self",
      "harm",
      "and",
      "well",
      "being",
      "risk",
      "now",
      "and",
      "or",
    ])
  })

  it("drops uh-huh and mm-hmm however they are written", () => {
    expect(normalizar("Uh-huh, uh huh, mm-hmm, mhm right")).toEqual(["right"])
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
  it("collapses a word or a pair repeated across two parts, keeping the first one's time and speaker", () => {
    expect(
      palabrasDe([
        { texto: "we see a high", ubicacion: { segundo: 10, hablante: "speaker_1", pista: "voz" } },
        { texto: "a high high association", ubicacion: { segundo: 20, hablante: "speaker_2", pista: "voz" } },
      ]).map((p) => [p.palabra, p.segundo, p.hablante]),
    ).toEqual([
      ["we", 10, "speaker_1"],
      ["see", 10, "speaker_1"],
      ["a", 10, "speaker_1"],
      ["high", 10, "speaker_1"],
      ["association", 20, "speaker_2"],
    ])
  })
})

const tramo = (texto: string, segundo: number, hablante: string) => ({
  texto,
  ubicacion: { segundo, hasta: segundo + 9, hablante, pista: "voz" as const },
})

const TRANSCRIPCION: Palabra[] = palabrasDe([
  tramo("Welcome everyone to the symposium on AI for mental health.", 0, "speaker_0"),
  tramo("What LLMs have brought is a way to understand the language", 100, "speaker_1"),
  tramo("and to quantify the language in a way that was not possible before.", 110, "speaker_1"),
  tramo("First, we want the model to be able to recognize risk in the moment and over time.", 300, "speaker_2"),
  tramo("Thank you, we have a question from the audience.", 400, "speaker_0"),
])

describe("calzar", () => {
  it("keeps a cita that lost a stretch of words as doubtful, with its speaker", () => {
    const c = calzar(
      "what LLM have brought is a way to understand the language to systematically turn the language uh to quantify the language in a way that",
      TRANSCRIPCION,
    )
    expect(c.clase).toBe("dudoso")
    expect(c.etiqueta).toBe("speaker_1")
  })

  it("is safe when nearly every word is there, in order, from one speaker", () => {
    const c = calzar(
      "First, we want the model to be able to recognize risk both in the moment and over time.",
      TRANSCRIPCION,
    )
    expect(c).toMatchObject({ clase: "seguro", etiqueta: "speaker_2", segundo: 300, hasta: 309 })
    expect(c.puntaje).toBeGreaterThanOrEqual(0.8)
  })

  it("has no match when the words are not in the transcript", () => {
    expect(calzar("Infinite scroll, autoplay and algorithmic feeds harm developing minds.", TRANSCRIPCION).clase).toBe(
      "sin_calce",
    )
  })

  it("is doubtful when the same words appear twice far apart, from different speakers", () => {
    const repetida = palabrasDe([
      tramo("we want the model to recognize risk over time", 0, "speaker_1"),
      tramo("something else entirely said in between by someone", 50, "speaker_0"),
      tramo("we want the model to recognize risk over time", 100, "speaker_2"),
    ])
    expect(calzar("we want the model to recognize risk over time", repetida).clase).toBe("dudoso")
  })

  it("is doubtful when the match spans two speakers without a clear majority", () => {
    const partida = palabrasDe([
      tramo("we want the model", 0, "speaker_1"),
      tramo("to recognize risk over time", 5, "speaker_2"),
    ])
    expect(calzar("we want the model to recognize risk over time", partida).clase).toBe("dudoso")
  })
})

const TROZOS = [
  "alpha bravo charlie",
  "delta echo foxtrot",
  "golf hotel india",
  "juliet kilo lima",
  "mike november oscar",
  "papa quebec romeo",
]
const RELLENO = ["sierra", "tango", "uniform", "victor", "whiskey"]
const conRelleno = TROZOS.map((t, i) => (i < RELLENO.length ? `${t} ${RELLENO[i]}` : t)).join(" ")

describe("calzar, prefilter", () => {
  it("finds the cita when the transcript has one extra word between every three", () => {
    const palabras = palabrasDe([
      tramo(`one two three four five six seven eight nine ten ${conRelleno} closing words`, 0, "speaker_1"),
    ])
    const c = calzar(TROZOS.join(" "), palabras)
    expect(c.clase).not.toBe("sin_calce")
    expect(c.puntaje).toBeGreaterThanOrEqual(0.8)
  })

  it("finds the transcript when the cita has one extra word between every three", () => {
    const palabras = palabrasDe([
      tramo(`one two three four five six seven eight nine ten ${TROZOS.join(" ")} closing words`, 0, "speaker_1"),
    ])
    expect(calzar(conRelleno, palabras).clase).not.toBe("sin_calce")
  })
})

describe("calzar, edges", () => {
  const FRASE = "to quantify the language in a way that was not possible before"

  it("starts at the speaker's segment when a lone leading word only matches the previous segment", () => {
    const palabras = palabrasDe([
      tramo("thanks for having me and", 0, "speaker_0"),
      tramo(`so yes ${FRASE}`, 10, "speaker_1"),
    ])
    expect(calzar(`and ${FRASE}`, palabras)).toMatchObject({ clase: "seguro", etiqueta: "speaker_1", segundo: 10 })
  })

  it("ends at the speaker's segment when a lone trailing word only matches the next segment", () => {
    const palabras = palabrasDe([tramo(FRASE, 10, "speaker_1"), tramo("yes indeed the next question", 20, "speaker_0")])
    expect(calzar(`${FRASE} the`, palabras)).toMatchObject({ clase: "seguro", etiqueta: "speaker_1", hasta: 19 })
  })
})

describe("calzar, margin", () => {
  it("is safe when the best place beats the runner-up by exactly the minimum margin", () => {
    const cita = Array.from({ length: 20 }, (_, n) => `w${n}`)
    const cambiando = (posiciones: number[]) => cita.map((p, n) => (posiciones.includes(n) ? `x${n}` : p)).join(" ")
    const lejos = Array.from({ length: 40 }, (_, n) => `f${n}`).join(" ")
    const palabras = palabrasDe([
      tramo(cambiando([10]), 0, "speaker_1"),
      tramo(lejos, 50, "speaker_0"),
      tramo(cambiando([4, 8, 12, 16]), 100, "speaker_2"),
    ])
    expect(calzar(cita.join(" "), palabras)).toMatchObject({
      clase: "seguro",
      puntaje: 0.95,
      segundoPuntaje: 0.8,
      etiqueta: "speaker_1",
    })
  })
})
