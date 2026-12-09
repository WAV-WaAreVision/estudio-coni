import { describe, expect, it } from "vitest"
import type { Parte } from "@/lib/ingesta/partes"
import { aTramos, CARACTERES_POR_TRAMO, type Tramo, trocear, ubicacionDeCita } from "@/lib/ingesta/tramos"

const SEPARADOR = "\n\n"

function unir(trozos: ReturnType<typeof trocear>): string {
  return trozos.map((t) => t.antes + t.texto).join("")
}

describe("trocear", () => {
  it("returns a single chunk when the text fits the limit", () => {
    expect(trocear("hola", 10)).toEqual([{ texto: "hola", antes: "" }])
  })

  it("puts the text back together exactly when it is split at paragraphs", () => {
    const texto = `${"a".repeat(30)}\n\n${"b".repeat(30)}\n\n${"c".repeat(30)}`
    const trozos = trocear(texto, 40)
    expect(trozos.length).toBeGreaterThan(1)
    expect(trozos.every((t) => t.texto.length <= 40)).toBe(true)
    expect(unir(trozos)).toBe(texto)
  })

  it("hard-cuts a text with no paragraph or sentence break", () => {
    const texto = "x".repeat(25)
    const trozos = trocear(texto, 10)
    expect(trozos.map((t) => t.texto.length)).toEqual([10, 10, 5])
    expect(unir(trozos)).toBe(texto)
  })
})

describe("aTramos", () => {
  const parte = (texto: string, pagina: number): Parte => ({ texto, ubicacion: { pagina } })

  it("returns no chunks for no parts", () => {
    expect(aTramos([])).toEqual([])
  })

  it("keeps every character exactly once when the parts fit one chunk", () => {
    const partes = [parte("uno", 1), parte("dos", 2), parte("tres", 3)]
    const tramos = aTramos(partes)
    expect(tramos).toEqual([
      {
        numero: 1,
        texto: ["uno", "dos", "tres"].join(SEPARADOR),
        ubicacion: { pagina: 1 },
        piezas: [
          { desde: 0, hasta: 3, ubicacion: { pagina: 1 } },
          { desde: 5, hasta: 8, ubicacion: { pagina: 2 } },
          { desde: 10, hasta: 14, ubicacion: { pagina: 3 } },
        ],
      },
    ])
  })

  it("never exceeds the limit and keeps every character exactly once across chunks", () => {
    const partes = Array.from({ length: 12 }, (_, i) => parte(String.fromCharCode(97 + i).repeat(5_000), i + 1))
    const tramos = aTramos(partes)
    expect(tramos.length).toBeGreaterThan(1)
    expect(tramos.every((t) => t.texto.length <= CARACTERES_POR_TRAMO)).toBe(true)
    const todo = tramos.map((t) => t.texto).join("")
    for (let i = 0; i < 12; i++) {
      const letra = String.fromCharCode(97 + i)
      expect(todo.split(letra).length - 1).toBe(5_000)
    }
  })

  it("splits a single part longer than the limit without losing characters", () => {
    const largo = "z".repeat(CARACTERES_POR_TRAMO * 2 + 7)
    const tramos = aTramos([parte(largo, 4)])
    expect(tramos.map((t) => t.texto).join("")).toBe(largo)
    expect(tramos.every((t) => t.texto.length <= CARACTERES_POR_TRAMO)).toBe(true)
    expect(tramos.every((t) => JSON.stringify(t.ubicacion) === JSON.stringify({ pagina: 4 }))).toBe(true)
  })

  it("numbers chunks from one and keeps the first location of each one", () => {
    const partes = [parte("a".repeat(7_000), 1), parte("b".repeat(7_000), 2), parte("c".repeat(7_000), 3)]
    const tramos = aTramos(partes)
    expect(tramos.map((t) => t.numero)).toEqual([1, 2, 3])
    expect(tramos.map((t) => t.ubicacion)).toEqual([{ pagina: 1 }, { pagina: 2 }, { pagina: 3 }])
  })

  it("is deterministic", () => {
    const partes = Array.from({ length: 8 }, (_, i) => parte(`${i}`.repeat(4_000), i))
    expect(aTramos(partes)).toEqual(aTramos(partes))
  })

  it("skips parts with no text", () => {
    expect(aTramos([parte("   ", 1), parte("", 2)])).toEqual([])
  })
  it("records the offsets and location of every piece of a chunk", () => {
    const [tramo] = aTramos([parte("aaaa", 1), parte("bb", 2)])
    expect(tramo?.piezas).toEqual([
      { desde: 0, hasta: 4, ubicacion: { pagina: 1 } },
      { desde: 6, hasta: 8, ubicacion: { pagina: 2 } },
    ])
  })
})

describe("ubicacionDeCita", () => {
  const [tramo] = aTramos([
    { texto: "Primera pagina de texto.", ubicacion: { pagina: 1 } },
    { texto: "Segunda pagina de texto.", ubicacion: { pagina: 2 } },
    { texto: "Tercera pagina con “comillas” raras.", ubicacion: { pagina: 3 } },
  ])
  if (!tramo) throw new Error("expected one chunk")

  it("returns the location of the piece that holds a quote from page 3", () => {
    expect(ubicacionDeCita(tramo, "con comillas".replace("comillas", "“comillas”"))).toEqual({ pagina: 3 })
  })

  it("matches tolerantly across typographic quotes", () => {
    expect(ubicacionDeCita(tramo, 'con "comillas" raras')).toEqual({ pagina: 3 })
  })

  it("returns the location of a quote from the middle piece", () => {
    expect(ubicacionDeCita(tramo, "Segunda pagina")).toEqual({ pagina: 2 })
  })

  it("falls back to the first location when the quote is not in the chunk", () => {
    expect(ubicacionDeCita(tramo, "nada que ver")).toEqual({ pagina: 1 })
  })
})

describe("ubicacionDeCita with voice stretches", () => {
  const voz = (segundo: number, hasta: number, hablante: string) =>
    ({ segundo, hasta, hablante, pista: "voz" }) as const
  const [tramo] = aTramos([
    { texto: "La ansiedad no es un defecto.", ubicacion: voz(10, 14, "speaker_1") },
    { texto: "Es una alarma que se puede calibrar.", ubicacion: voz(14.2, 19, "speaker_1") },
    { texto: "Gracias, Andrés.", ubicacion: voz(19.5, 21, "speaker_0") },
  ])
  if (!tramo) throw new Error("expected one chunk")

  it("takes the start of the first piece and the end of the piece where the quote ends", () => {
    expect(ubicacionDeCita(tramo, "defecto. Es una alarma")).toEqual(voz(10, 19, "speaker_1"))
  })

  it("keeps the starting speaker when the quote crosses into another voice", () => {
    expect(ubicacionDeCita(tramo, "calibrar. Gracias")).toEqual(voz(14.2, 21, "speaker_1"))
  })

  it("ends at least where the end piece starts when that piece has no end", () => {
    const [sinFinAlFinal] = aTramos([
      { texto: "La ansiedad no es un defecto.", ubicacion: voz(10, 14, "speaker_1") },
      { texto: "Es una alarma.", ubicacion: { segundo: 15, pista: "voz" } },
    ])
    if (!sinFinAlFinal) throw new Error("expected one chunk")
    expect(ubicacionDeCita(sinFinAlFinal, "defecto. Es una")).toEqual(voz(10, 15, "speaker_1"))
  })

  it("takes the last piece before the separator when the quote's end falls on it", () => {
    // posicionTalCual trims the quote, so today its end always lands in a piece: this chunk is built by hand.
    const aMano: Tramo = {
      numero: 1,
      texto: "Uno dos.\n\nTres.",
      ubicacion: voz(0, 4, "speaker_0"),
      piezas: [
        { desde: 0, hasta: 3, ubicacion: voz(0, 2, "speaker_0") },
        { desde: 4, hasta: 7, ubicacion: voz(2, 4, "speaker_0") },
        { desde: 10, hasta: 15, ubicacion: voz(5, 9, "speaker_0") },
      ],
    }
    expect(ubicacionDeCita(aMano, "Uno dos.")).toEqual(voz(0, 4, "speaker_0"))
  })

  it("leaves a location without end as it is", () => {
    const [sinFin] = aTramos([{ texto: "Hola a todos.", ubicacion: { segundo: 3, pista: "voz" } }])
    if (!sinFin) throw new Error("expected one chunk")
    expect(ubicacionDeCita(sinFin, "Hola")).toEqual({ segundo: 3, pista: "voz" })
  })
})
