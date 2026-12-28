// @vitest-environment node
import { describe, expect, it } from "vitest"
import { casiSinVoz } from "@/lib/ingesta/procesar"

const palabras = (n: number) => Array.from({ length: n }, () => "hola").join(" ")

describe("casiSinVoz", () => {
  it("draws the line at 20 words a minute, over all the segments", () => {
    expect(casiSinVoz([palabras(20), palabras(19)], 120)).toBe(true)
    expect(casiSinVoz([palabras(20), palabras(20)], 120)).toBe(false)
  })

  it("counts no transcript, or one with only spaces, as no speech", () => {
    expect(casiSinVoz([], 600)).toBe(true)
    expect(casiSinVoz(["", "  \n "], 600)).toBe(true)
  })

  it("goes by whether anything was said when the duration is zero", () => {
    expect(casiSinVoz([], 0)).toBe(true)
    expect(casiSinVoz(["Hola."], 0)).toBe(false)
  })
})
