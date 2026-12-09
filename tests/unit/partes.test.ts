import { describe, expect, it } from "vitest"
import { Ubicacion } from "@/lib/ingesta/partes"

describe("Ubicacion", () => {
  it("accepts a voice stretch with end and speaker", () => {
    expect(Ubicacion.parse({ segundo: 4, hasta: 9.5, hablante: "speaker_1", pista: "voz" })).toEqual({
      segundo: 4,
      hasta: 9.5,
      hablante: "speaker_1",
      pista: "voz",
    })
  })

  it("still accepts a voice stretch stored before 5a", () => {
    expect(Ubicacion.parse({ segundo: 4, pista: "voz" })).toEqual({ segundo: 4, pista: "voz" })
  })

  it("keeps the screen track without speaker", () => {
    expect(Ubicacion.safeParse({ segundo: 4, hablante: "speaker_1", pista: "pantalla" }).success).toBe(false)
  })
})
