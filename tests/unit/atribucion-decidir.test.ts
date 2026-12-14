import { describe, expect, it } from "vitest"
import type { Calce } from "@/lib/atribucion/calce"
import { decidir } from "@/lib/atribucion/decidir"

const SEGURO: Calce = {
  clase: "seguro",
  puntaje: 0.93,
  segundoPuntaje: 0.2,
  etiqueta: "speaker_1",
  segundo: 100,
  hasta: 119,
}
const UBICACION = { segundo: 100, hasta: 119, hablante: "speaker_1", pista: "voz" }

describe("decidir", () => {
  it("writes voice, author and minute for a safe match on a confirmed person", () => {
    expect(decidir(SEGURO, { id: "v1", autorId: "a1", rol: "expositor", deConi: false })).toEqual({
      tipo: "autor",
      ubicacion: UBICACION,
      vozId: "v1",
      autorId: "a1",
    })
  })

  it("writes only the minute when the voice waits for Coni, so the claim keeps its author", () => {
    expect(decidir(SEGURO, { id: "v1", autorId: null, rol: "moderador", deConi: false })).toEqual({
      tipo: "minuto",
      ubicacion: UBICACION,
    })
  })

  it("writes only the minute for the audience, even confirmed", () => {
    expect(decidir(SEGURO, { id: "v1", autorId: null, rol: "publico", deConi: true })).toEqual({
      tipo: "minuto",
      ubicacion: UBICACION,
    })
  })

  it("writes only the minute when the material has no voices", () => {
    expect(decidir(SEGURO, null)).toEqual({ tipo: "minuto", ubicacion: UBICACION })
  })

  it("writes nothing for a doubtful match or none", () => {
    expect(decidir({ ...SEGURO, clase: "dudoso" }, null)).toEqual({ tipo: "nada" })
    expect(decidir({ ...SEGURO, clase: "sin_calce" }, null)).toEqual({ tipo: "nada" })
  })
})
