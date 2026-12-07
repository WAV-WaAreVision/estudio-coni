import { describe, expect, it } from "vitest"
import { ESTADOS_TRAS_FIRMAR, firmaReciente } from "@/lib/dominio/firma-reciente"

const fila = { version: 6, estado: "programado" as const, explicacion: null }

describe("firmaReciente", () => {
  it("accepts the version the signature wrote, in a state that signature leaves", () => {
    expect(firmaReciente("6", fila, ESTADOS_TRAS_FIRMAR.puerta2)).toBe(true)
  })

  it("still accepts it once a run or a manual upload moved the version on", () => {
    expect(firmaReciente("6", { ...fila, version: 8 }, ESTADOS_TRAS_FIRMAR.puerta2)).toBe(true)
    expect(firmaReciente("6", { ...fila, estado: "subtitulando", version: 9 }, ESTADOS_TRAS_FIRMAR.guion)).toBe(true)
  })

  it("ignores a missing, unreadable or future version", () => {
    for (const firmada of [undefined, "", "abc", "0", "-1", "6.5", "7"]) {
      expect(firmaReciente(firmada, fila, ESTADOS_TRAS_FIRMAR.puerta2)).toBe(false)
    }
  })

  it("ignores it on any other state, or when the piece stopped with a reason", () => {
    expect(firmaReciente("6", { ...fila, estado: "video_por_aprobar" }, ESTADOS_TRAS_FIRMAR.puerta2)).toBe(false)
    expect(firmaReciente("6", { ...fila, explicacion: "La hora pasó." }, ESTADOS_TRAS_FIRMAR.puerta2)).toBe(false)
  })

  it("lists what each gate's signature leaves", () => {
    expect(ESTADOS_TRAS_FIRMAR).toEqual({
      guion: ["en_render", "subtitulando"],
      carrusel: ["armando_carrusel"],
      puerta2: ["programado"],
    })
  })
})
