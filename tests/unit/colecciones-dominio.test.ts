import { describe, expect, it } from "vitest"
import {
  ideasEnPalabras,
  NombreDeColeccion,
  nombreDeColeccionValido,
  RUTA_DE_COLECCIONES,
  rutaDeColeccion,
  rutaParaCombinar,
  TEXTOS_DE_COLECCIONES,
} from "@/lib/dominio/colecciones"

const A = "11111111-2222-4333-8444-555555555555"
const B = "22222222-3333-4444-8555-666666666666"

describe("colecciones", () => {
  it("routes to the list and to one collection", () => {
    expect(RUTA_DE_COLECCIONES).toBe("/biblioteca/colecciones")
    expect(rutaDeColeccion(A)).toBe(`/biblioteca/colecciones/${A}`)
  })

  it("trims a name and takes 1 to 120 characters", () => {
    expect(NombreDeColeccion.parse("  Para el lunes ")).toBe("Para el lunes")
    expect(NombreDeColeccion.safeParse("   ").success).toBe(false)
    expect(NombreDeColeccion.safeParse("x".repeat(120)).success).toBe(true)
    expect(NombreDeColeccion.safeParse("x".repeat(121)).success).toBe(false)
  })

  it("measures a typed name in characters, not UTF-16 units, after trimming", () => {
    expect(nombreDeColeccionValido("   ")).toBe(false)
    expect(nombreDeColeccionValido(" Una ")).toBe(true)
    expect(nombreDeColeccionValido("😀".repeat(120))).toBe(true)
    expect(nombreDeColeccionValido("😀".repeat(121))).toBe(false)
  })

  it("combines the bridge topic with the idea's topic, from the search, only when both exist and differ", () => {
    expect(rutaParaCombinar({ temaPuenteId: A, temaId: B })).toBe(`/biblioteca/taller?temas=${A},${B}&desde=buscador`)
    expect(rutaParaCombinar({ temaPuenteId: null, temaId: B })).toBeNull()
    expect(rutaParaCombinar({ temaPuenteId: A, temaId: null })).toBeNull()
    expect(rutaParaCombinar({ temaPuenteId: A, temaId: A })).toBeNull()
  })

  it("counts ideas in words", () => {
    expect(ideasEnPalabras(1)).toBe("1 idea")
    expect(ideasEnPalabras(0)).toBe("0 ideas")
    expect(ideasEnPalabras(3)).toBe("3 ideas")
  })

  it("says its sentences with the name, and no dash anywhere", () => {
    expect(TEXTOS_DE_COLECCIONES.guardadaEn("Para el lunes")).toBe("Guardada en Para el lunes")
    expect(TEXTOS_DE_COLECCIONES.largoMaximo).toBe("Hasta 120 caracteres.")
    expect(TEXTOS_DE_COLECCIONES.preguntaDeBorrado("Para el lunes")).toBe(
      "¿Borrar “Para el lunes”? Las ideas siguen en tu biblioteca.",
    )
    const textos = Object.values(TEXTOS_DE_COLECCIONES).map((t) => (typeof t === "string" ? t : t("x")))
    for (const t of textos) expect(t).not.toMatch(new RegExp(`[${String.fromCharCode(0x2013, 0x2014)}]`))
  })
})
