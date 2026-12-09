import { describe, expect, it } from "vitest"
import {
  ANIO_FUERA_DE_RANGO,
  anioDeTexto,
  buscarFuentes,
  ENLACE_INVALIDO,
  etiquetaDeFuente,
  FUENTE_VACIA,
  type FuenteDeLista,
  validarFuente,
} from "@/lib/dominio/biblioteca/fuentes"

const valida = { nombre: "Simposio de Salud Digital", anio: 2025, organizador: "UC", enlace: "https://uc.cl" }

describe("validarFuente", () => {
  it("accepts an event with only its name, and one with everything", () => {
    expect(validarFuente({ nombre: " Charla ", anio: null, organizador: "", enlace: "" })).toBeNull()
    expect(validarFuente(valida)).toBeNull()
  })

  it.each([
    ["an empty name", { ...valida, nombre: "   " }, FUENTE_VACIA],
    ["a year before 1900", { ...valida, anio: 1899 }, ANIO_FUERA_DE_RANGO],
    ["a year after 2100", { ...valida, anio: 2101 }, ANIO_FUERA_DE_RANGO],
    ["a link without http", { ...valida, enlace: "uc.cl" }, ENLACE_INVALIDO],
    ["a link with another scheme", { ...valida, enlace: "ftp://uc.cl" }, ENLACE_INVALIDO],
  ])("refuses %s in her words", (_, fuente, mensaje) => {
    expect(validarFuente(fuente)).toBe(mensaje)
  })

  it("says the messages the spec wrote", () => {
    expect([FUENTE_VACIA, ANIO_FUERA_DE_RANGO, ENLACE_INVALIDO]).toEqual([
      "Escribe el nombre del evento.",
      "El año tiene que estar entre 1900 y 2100.",
      "El enlace tiene que empezar con http:// o https://.",
    ])
  })
})

describe("anioDeTexto", () => {
  it("reads an empty field as no year and four digits as a year", () => {
    expect(anioDeTexto("  ")).toBeNull()
    expect(anioDeTexto(" 2025 ")).toBe(2025)
  })

  it("answers undefined for anything that is not a whole year", () => {
    for (const texto of ["20x5", "2025.5", "-2025", "dos mil"]) expect(anioDeTexto(texto)).toBeUndefined()
  })
})

describe("buscarFuentes", () => {
  const fuentes: FuenteDeLista[] = [
    { id: "1", nombre: "Simposio de Salud Digital", anio: 2025, organizador: null, enlace: null },
    { id: "2", nombre: "Congreso de Sexología", anio: null, organizador: "SOCHIS", enlace: null },
  ]

  it("finds events by name ignoring case and accents, and lists all with nothing typed", () => {
    expect(buscarFuentes(fuentes, "SEXOLOGIA").map((f) => f.id)).toEqual(["2"])
    expect(buscarFuentes(fuentes, "salud dígital").map((f) => f.id)).toEqual(["1"])
    expect(buscarFuentes(fuentes, " ")).toEqual(fuentes)
  })
})

describe("etiquetaDeFuente", () => {
  it("says the event's name with its year in parentheses when it has one", () => {
    const sinAnio = { id: "1", nombre: "Charla", anio: null, organizador: null, enlace: null }
    expect(etiquetaDeFuente({ ...sinAnio, anio: 2025 })).toBe("Charla (2025)")
    expect(etiquetaDeFuente(sinAnio)).toBe("Charla")
  })
})
