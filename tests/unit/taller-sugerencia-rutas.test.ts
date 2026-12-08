import { describe, expect, it } from "vitest"
import { rutaDeSugerencia, sugerenciaDeLaDireccion, sugerenciaQueCalza } from "@/lib/dominio/taller/seleccion"

const A = "11111111-1111-4111-8111-111111111111"
const B = "22222222-2222-4222-8222-222222222222"
const C = "33333333-3333-4333-8333-333333333333"
const S = "55555555-5555-4555-8555-555555555555"

describe("rutaDeSugerencia", () => {
  it("opens the Taller with both topics picked and the suggestion attached", () => {
    expect(rutaDeSugerencia([A, B], S)).toBe(`/biblioteca/taller?temas=${A},${B}&sugerencia=${S}`)
  })
})

describe("sugerenciaDeLaDireccion", () => {
  it("handles ?sugerencia=<id> when it is an id, in lower case", () => {
    expect(sugerenciaDeLaDireccion({ sugerencia: S.toUpperCase() })).toBe(S)
  })
  it("returns nothing when it is missing, junk or repeated", () => {
    expect(sugerenciaDeLaDireccion({})).toBeNull()
    expect(sugerenciaDeLaDireccion({ sugerencia: "hola" })).toBeNull()
    expect(sugerenciaDeLaDireccion({ sugerencia: [S, S] })).toBeNull()
  })
})

describe("sugerenciaQueCalza", () => {
  it("keeps the suggestion while its two topics are picked, a third one included", () => {
    expect(sugerenciaQueCalza({ id: S, temas: [A, B] }, [B, A, C])).toBe(S)
  })
  it("drops it when one of its topics is no longer picked, or when there is none", () => {
    expect(sugerenciaQueCalza({ id: S, temas: [A, B] }, [A, C])).toBeNull()
    expect(sugerenciaQueCalza(null, [A, B])).toBeNull()
  })
})
