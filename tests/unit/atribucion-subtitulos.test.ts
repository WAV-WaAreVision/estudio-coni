import { describe, expect, it } from "vitest"
import { lineasDeJson3, registroDeSubtitulos, subtitulosDe } from "@/lib/atribucion/subtitulos"

const JSON3 = {
  wireMagic: "pb3",
  events: [
    { tStartMs: 0, dDurationMs: 3142520, id: 1 },
    {
      tStartMs: 0,
      dDurationMs: 6960,
      segs: [{ utf8: "Our" }, { utf8: " keynote", tOffsetMs: 800 }, { utf8: " panel" }],
    },
    { tStartMs: 3909, dDurationMs: 3051, aAppend: 1, segs: [{ utf8: "\n" }] },
    { tStartMs: 3919, dDurationMs: 1000, segs: [{ utf8: "brings\nleaders " }] },
    { tStartMs: 6950, dDurationMs: 100, segs: [{ utf8: "  " }] },
    { tStartMs: 6960, dDurationMs: 4485, segs: [{ utf8: "together." }] },
  ],
}

describe("lineasDeJson3", () => {
  it("keeps one line per caption event with text, joined and trimmed, ending where the next one starts", () => {
    expect(lineasDeJson3(JSON3)).toEqual([
      [0, 3.92, "Our keynote panel"],
      [3.92, 4.92, "brings leaders"],
      [6.96, 11.45, "together."],
    ])
  })

  it("never ends a line before it starts", () => {
    const json = {
      events: [
        { tStartMs: 5000, dDurationMs: 2000, segs: [{ utf8: "a" }] },
        { tStartMs: 4000, dDurationMs: 2000, segs: [{ utf8: "b" }] },
      ],
    }
    expect(lineasDeJson3(json)).toEqual([
      [5, 5, "a"],
      [4, 6, "b"],
    ])
  })

  it("rejects what is not a json3 file", () => {
    expect(() => lineasDeJson3({ eventos: [] })).toThrow()
  })
})

describe("subtitulosDe", () => {
  it("returns the committed captions of a symposium video", () => {
    const lineas = subtitulosDe("DyoA290EGtY")
    expect(lineas?.length).toBeGreaterThan(1000)
    expect(lineas?.[0]?.[2]).toMatch(/keynote panel/i)
  })

  it("returns null for a video without captions", () => {
    expect(subtitulosDe("noExiste123")).toBeNull()
  })
})

describe("registroDeSubtitulos", () => {
  it("refuses two files for the same video instead of keeping one at random", () => {
    const archivo = { idVideo: "abc", lineas: [[0, 1, "hola"]] }
    expect(() => registroDeSubtitulos([archivo, { ...archivo }])).toThrow("abc")
  })
})
