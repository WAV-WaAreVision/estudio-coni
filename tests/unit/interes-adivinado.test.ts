import { describe, expect, it } from "vitest"
import {
  type Adivinanza,
  lineaDeAciertos,
  lineaDeAdivinanza,
  lineaDePocosCalificados,
  MINIMO_CALIFICADOS,
} from "@/lib/dominio/interes-adivinado"

const base: Adivinanza = { nivel: null, territorioNuevo: false, seguridad: null, vecinos: [], motivo: "sin_adivinar" }

describe("lineaDeAdivinanza", () => {
  it("names the level and up to two neighbours", () => {
    expect(
      lineaDeAdivinanza({ ...base, nivel: "alto", motivo: "adivinado", vecinos: ["Duelo", "Pareja"] }, "linkedin"),
    ).toBe("Probablemente alto · se parece a Duelo y Pareja")
    expect(lineaDeAdivinanza({ ...base, nivel: "bajo", motivo: "adivinado", vecinos: ["Duelo"] }, "linkedin")).toBe(
      "Probablemente bajo · se parece a Duelo",
    )
  })

  it("explains new territory per network", () => {
    expect(lineaDeAdivinanza({ ...base, territorioNuevo: true, motivo: "territorio_nuevo" }, "instagram")).toBe(
      "No se parece a nada que hayas calificado en Instagram",
    )
  })

  it("says sin adivinar only when asked for the long form", () => {
    expect(lineaDeAdivinanza(base, "linkedin")).toBeNull()
    expect(lineaDeAdivinanza(base, "linkedin", { completa: true })).toBe(
      "Sin adivinar: tus temas parecidos no coinciden",
    )
  })

  it("has no line while she has fewer than 10 ratings or the topic has no centroid", () => {
    expect(lineaDeAdivinanza({ ...base, motivo: "pocos_calificados" }, "linkedin", { completa: true })).toBeNull()
    expect(lineaDeAdivinanza({ ...base, motivo: "sin_centroide" }, "linkedin", { completa: true })).toBeNull()
  })
})

describe("lineaDePocosCalificados", () => {
  it("counts what she has and disappears at 10", () => {
    expect(MINIMO_CALIFICADOS).toBe(10)
    expect(lineaDePocosCalificados("linkedin", 3)).toBe(
      "Califica unos 10 temas de LinkedIn y empiezo a adivinar (llevas 3).",
    )
    expect(lineaDePocosCalificados("linkedin", 10)).toBeNull()
  })
})

describe("lineaDeAciertos", () => {
  it("needs 5 guesses in the month", () => {
    expect(lineaDeAciertos("linkedin", { aciertos: 8, total: 10 })).toBe("Este mes acerté 8 de 10 en LinkedIn")
    expect(lineaDeAciertos("linkedin", { aciertos: 3, total: 4 })).toBeNull()
  })
})
