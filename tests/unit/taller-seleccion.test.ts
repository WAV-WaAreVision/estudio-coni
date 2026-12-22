import { describe, expect, it } from "vitest"
import {
  ENFOQUES,
  NOMBRE_DE_ENFOQUE,
  origenDeLaDireccion,
  rutaDeCombinacion,
  rutaDelTaller,
  temasDeLaDireccion,
  validarSeleccion,
} from "@/lib/dominio/taller/seleccion"

const A = "11111111-1111-4111-8111-111111111111"
const B = "22222222-2222-4222-8222-222222222222"
const C = "33333333-3333-4333-8333-333333333333"
const D = "44444444-4444-4444-8444-444444444444"

describe("temasDeLaDireccion", () => {
  it("handles ?temas=a,b when both are ids", () => {
    expect(temasDeLaDireccion(`${A},${B}`)).toEqual([A, B])
  })
  it("drops repeats, junk and a fourth topic when the address carries them", () => {
    expect(temasDeLaDireccion(`${A},${A},hola,${B},${C},${D}`)).toEqual([A, B, C])
  })
  it("handles a repeated search parameter when Next passes an array", () => {
    expect(temasDeLaDireccion([A, B])).toEqual([A, B])
  })
  it("returns nothing when the parameter is missing", () => {
    expect(temasDeLaDireccion(undefined)).toEqual([])
  })
})

describe("validarSeleccion", () => {
  it("accepts two or three topics", () => {
    expect(validarSeleccion([A, B])).toEqual({ ok: true })
    expect(validarSeleccion([A, B, C])).toEqual({ ok: true })
  })
  it("refuses one topic, four topics and a repeat with plain words", () => {
    expect(validarSeleccion([A])).toEqual({ ok: false, motivo: "Elige al menos dos temas." })
    expect(validarSeleccion([A, B, C, D])).toEqual({ ok: false, motivo: "Puedes combinar hasta tres temas." })
    expect(validarSeleccion([A, A])).toEqual({ ok: false, motivo: "Elegiste el mismo tema dos veces." })
  })
})

describe("routes", () => {
  it("builds the Taller address with and without topics", () => {
    expect(rutaDelTaller([])).toBe("/biblioteca/taller")
    expect(rutaDelTaller([A, B])).toBe(`/biblioteca/taller?temas=${A},${B}`)
    expect(rutaDeCombinacion(A)).toBe(`/biblioteca/taller/${A}`)
  })

  it("keeps where a combination came from when she adds a third topic, so the new one records its origin too", () => {
    const IDEA = "77777777-2222-4333-8444-555555555555"
    expect(rutaDelTaller([A, B], { entrada: "idea", ideaOrigen: IDEA })).toBe(
      `/biblioteca/taller?temas=${A},${B}&idea=${IDEA}`,
    )
    expect(rutaDelTaller([A, B], { entrada: "temas", ideaOrigen: null })).toBe(
      `/biblioteca/taller?temas=${A},${B}&desde=temas`,
    )
    expect(rutaDelTaller([A, B], { entrada: "buscador", ideaOrigen: null })).toBe(
      `/biblioteca/taller?temas=${A},${B}&desde=buscador`,
    )
    expect(rutaDelTaller([A, B], { entrada: "taller", ideaOrigen: null })).toBe(`/biblioteca/taller?temas=${A},${B}`)
    // An idea deleted since (idea_origen on delete set null) leaves nothing to carry.
    expect(rutaDelTaller([A, B], { entrada: "idea", ideaOrigen: null })).toBe(`/biblioteca/taller?temas=${A},${B}`)
  })
})

describe("labels", () => {
  it("names every enfoque without a dash", () => {
    for (const enfoque of ENFOQUES)
      expect(NOMBRE_DE_ENFOQUE[enfoque]).not.toMatch(new RegExp(`[${String.fromCharCode(0x2013, 0x2014)}]`))
  })
})

describe("origenDeLaDireccion", () => {
  it("knows the bank card, the Temas list and the Taller itself", () => {
    expect(origenDeLaDireccion({ idea: A })).toEqual({ entrada: "idea", ideaOrigen: A })
    expect(origenDeLaDireccion({ desde: "temas" })).toEqual({ entrada: "temas", ideaOrigen: null })
    expect(origenDeLaDireccion({ desde: "buscador" })).toEqual({ entrada: "buscador", ideaOrigen: null })
    expect(origenDeLaDireccion({ desde: "otra" })).toEqual({ entrada: "taller", ideaOrigen: null })
    expect(origenDeLaDireccion({ idea: "basura" })).toEqual({ entrada: "taller", ideaOrigen: null })
    expect(origenDeLaDireccion({})).toEqual({ entrada: "taller", ideaOrigen: null })
  })
})
