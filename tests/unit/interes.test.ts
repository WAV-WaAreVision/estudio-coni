import { describe, expect, it } from "vitest"
import {
  anuncioDeInteres,
  contarInteres,
  esNivelDeInteres,
  etiquetaDeInteres,
  FILTROS_DE_INTERES,
  lineaDeCalificacion,
  NO_PUDE_GUARDAR_LA_CALIFICACION,
  NOMBRE_DE_FILTRO,
  nivelesEnRed,
  QUITASTE_TU_CALIFICACION,
  siguienteNivel,
  TEMA_NO_DISPONIBLE,
  valorDeInteres,
} from "@/lib/dominio/interes"

const RAYAS = /[\u2013\u2014]/
const ZONA = "America/Santiago"

describe("interest levels", () => {
  it("turns alto, medio and bajo into 1, 0 and -1", () => {
    expect([valorDeInteres("alto"), valorDeInteres("medio"), valorDeInteres("bajo")]).toEqual([1, 0, -1])
  })

  it("knows only the three levels a topic can show", () => {
    expect(["alto", "medio", "bajo"].every(esNivelDeInteres)).toBe(true)
    expect(esNivelDeInteres("sin")).toBe(false)
    expect(esNivelDeInteres(null)).toBe(false)
  })

  it("removes the rating when she taps the marked level, and changes it otherwise", () => {
    expect(siguienteNivel("alto", "alto")).toBe("sin")
    expect(siguienteNivel("alto", "bajo")).toBe("bajo")
    expect(siguienteNivel(null, "medio")).toBe("medio")
  })

  it("dates the rating in Santiago's day, or says it has none", () => {
    // 02:30 UTC on the 17th is still 23:30 on the 16th in Santiago (UTC-3 in December).
    expect(lineaDeCalificacion("2026-12-17T02:30:00Z", ZONA)).toBe("Lo calificaste el 16-12")
    expect(lineaDeCalificacion(null, ZONA)).toBe("Sin calificar")
  })

  it("names the group and announces the level per network", () => {
    expect(etiquetaDeInteres("linkedin")).toBe("Interés en LinkedIn")
    expect(anuncioDeInteres("linkedin", "alto")).toBe("Interés en LinkedIn: alto")
    expect(anuncioDeInteres("instagram", null)).toBe("Interés en Instagram: sin calificar")
  })

  it("keeps the levels of one network and counts each level, unrated topics as «sin»", () => {
    const interes = new Map([
      ["a", { linkedin: { nivel: "alto" as const, creadaEn: "2026-12-16T12:00:00Z" } }],
      ["b", { instagram: { nivel: "bajo" as const, creadaEn: "2026-12-16T12:00:00Z" } }],
    ])
    const niveles = nivelesEnRed(interes, "linkedin")
    expect([...niveles]).toEqual([["a", "alto"]])
    expect(contarInteres([{ id: "a" }, { id: "b" }, { id: "c" }], niveles)).toEqual({
      alto: 1,
      medio: 0,
      bajo: 0,
      sin: 2,
      nuevo: 0,
    })
  })

  it("counts the topics in new territory and names the filter (3b)", () => {
    expect(FILTROS_DE_INTERES).toEqual(["alto", "medio", "bajo", "sin", "nuevo"])
    expect(NOMBRE_DE_FILTRO.nuevo).toBe("Territorio nuevo")
    const niveles = new Map([["a", "alto" as const]])
    expect(contarInteres([{ id: "a" }, { id: "b" }, { id: "c" }], niveles, new Set(["b", "x"]))).toEqual({
      alto: 1,
      medio: 0,
      bajo: 0,
      sin: 2,
      nuevo: 1,
    })
  })

  it("writes its notices without dashes", () => {
    for (const texto of [QUITASTE_TU_CALIFICACION, NO_PUDE_GUARDAR_LA_CALIFICACION, TEMA_NO_DISPONIBLE]) {
      expect(texto).not.toMatch(RAYAS)
    }
  })
})
