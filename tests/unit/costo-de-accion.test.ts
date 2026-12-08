// @vitest-environment node
import { describe, expect, it } from "vitest"
import { costoDeAccion, textoDePrecio } from "@/lib/dominio/costo-de-accion"
import {
  ESTIMADO_ACORTAR_CLAUDE_USD,
  ESTIMADO_CARRUSEL_CLAUDE_USD,
  ESTIMADO_CLASIFICAR_USD,
  ESTIMADO_GUION_CLAUDE_USD,
  ESTIMADO_REVISION_USD,
  estimarCostoVoz,
} from "@/lib/dominio/estimados"
import { textoParaVoz } from "@/lib/dominio/etiquetas"

describe("costoDeAccion", () => {
  it("pins each spending action to the estimate its server path reserves", () => {
    expect(costoDeAccion({ tipo: "carrusel" })).toBe(ESTIMADO_CARRUSEL_CLAUDE_USD)
    expect(costoDeAccion({ tipo: "pedir-cambios-carrusel" })).toBe(ESTIMADO_CARRUSEL_CLAUDE_USD)
    expect(costoDeAccion({ tipo: "pedir-cambios-guion" })).toBe(ESTIMADO_GUION_CLAUDE_USD)
    expect(costoDeAccion({ tipo: "clasificar" })).toBe(ESTIMADO_CLASIFICAR_USD)
    expect(costoDeAccion({ tipo: "acortar-carrusel" })).toBe(ESTIMADO_ACORTAR_CLAUDE_USD)
    expect(costoDeAccion({ tipo: "reintentar-guion", formato: "reel" })).toBe(ESTIMADO_GUION_CLAUDE_USD)
    expect(costoDeAccion({ tipo: "reintentar-guion", formato: "carrusel" })).toBe(ESTIMADO_CARRUSEL_CLAUDE_USD)
    expect(costoDeAccion({ tipo: "reintentar-video", estimadoUsd: 3.48 })).toBe(3.48)
    expect(costoDeAccion({ tipo: "material", estimadoUsd: 1.2 })).toBe(1.2)
  })

  it("prices a batch of scripts by Claude's estimate per script", () => {
    expect(costoDeAccion({ tipo: "guiones", cantidad: 0 })).toBe(0)
    expect(costoDeAccion({ tipo: "guiones", cantidad: 1 })).toBe(0.5)
    expect(costoDeAccion({ tipo: "guiones", cantidad: 5 })).toBe(2.5)
  })

  it("never gives a negative price", () => {
    expect(costoDeAccion({ tipo: "guiones", cantidad: -2 })).toBe(0)
    expect(costoDeAccion({ tipo: "material", estimadoUsd: -1 })).toBe(0)
    expect(costoDeAccion({ tipo: "reintentar-video", estimadoUsd: -0.5 })).toBe(0)
  })
})

describe("costoDeAccion, an edit of the script", () => {
  const MODELO = "eleven_v3"
  const GUARDADO = "Hola, hoy hablamos del deseo."
  const edicion = (editado: string, modeloDeVoz: string | null = MODELO) =>
    costoDeAccion({ tipo: "revisar-edicion", guardado: GUARDADO, editado, modeloDeVoz })

  it("adds her new voice when the text the voice reads changes, as trabajoDeEditar asks for it", () => {
    const editado = "Hola, hoy hablamos del deseo y del cansancio."
    expect(edicion(editado)).toBe(ESTIMADO_REVISION_USD + estimarCostoVoz(textoParaVoz(editado, MODELO)))
  })

  it("charges only the review when the voice would read the same text", () => {
    expect(edicion(GUARDADO)).toBe(ESTIMADO_REVISION_USD)
    // The server normalizes the edit (normalizarTexto) before comparing: spaces at the ends and CRLF change nothing.
    expect(edicion(`  ${GUARDADO}\r\n`)).toBe(ESTIMADO_REVISION_USD)
  })

  it("charges only the review when the production setup does not read, since the server then skips the voice", () => {
    expect(edicion("Otro guion entero.", null)).toBe(ESTIMADO_REVISION_USD)
  })
})

describe("textoDePrecio", () => {
  it("always says «cerca de», in pesos-style cents", () => {
    expect(textoDePrecio(0.9)).toBe("cerca de US$ 0,90")
    expect(textoDePrecio(3.456)).toBe("cerca de US$ 3,46")
    expect(textoDePrecio(12)).toBe("cerca de US$ 12,00")
  })
})
