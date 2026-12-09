// @vitest-environment node
import { describe, expect, it, vi } from "vitest"
import { type Accion, costoDeAccion, precioDeReintentarVideo, textoDePrecio } from "@/lib/dominio/costo-de-accion"
import {
  aCuatroDecimales,
  ESTIMADO_ACORTAR_CLAUDE_USD,
  ESTIMADO_CARRUSEL_CLAUDE_USD,
  ESTIMADO_CLASIFICAR_USD,
  ESTIMADO_COMBINAR_USD,
  ESTIMADO_GUION_CLAUDE_USD,
  ESTIMADO_REVISION_USD,
  estimarCostoVoz,
} from "@/lib/dominio/estimados"
import { textoParaVoz } from "@/lib/dominio/etiquetas"

// The real script and carousel estimates are both 0.5, so a swapped mapping would pass against them: every estimate
// gets its own value here.
vi.mock("@/lib/dominio/estimados", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/dominio/estimados")>()),
  ESTIMADO_GUION_CLAUDE_USD: 0.51,
  ESTIMADO_CARRUSEL_CLAUDE_USD: 0.52,
  ESTIMADO_CLASIFICAR_USD: 0.13,
  ESTIMADO_REVISION_USD: 0.14,
  ESTIMADO_ACORTAR_CLAUDE_USD: 0.25,
}))

describe("costoDeAccion", () => {
  it("pins each spending action to the estimate its server path reserves", () => {
    const esperado: [Accion, number][] = [
      [{ tipo: "carrusel" }, 0.52],
      [{ tipo: "pedir-cambios-carrusel" }, 0.52],
      [{ tipo: "pedir-cambios-guion" }, 0.51],
      [{ tipo: "clasificar" }, 0.13],
      [{ tipo: "revisar-edicion", guardado: "Hola.", editado: "Hola.", modeloDeVoz: "eleven_v3" }, 0.14],
      [{ tipo: "acortar-carrusel" }, 0.25],
      [{ tipo: "reintentar-guion", formato: "reel" }, 0.51],
      [{ tipo: "reintentar-guion", formato: "carrusel" }, 0.52],
      [{ tipo: "reintentar-video", estimadoUsd: 3.48 }, 3.48],
      [{ tipo: "material", estimadoUsd: 1.2 }, 1.2],
    ]
    for (const [accion, usd] of esperado) expect(costoDeAccion(accion), accion.tipo).toBe(usd)
    expect([
      ESTIMADO_GUION_CLAUDE_USD,
      ESTIMADO_CARRUSEL_CLAUDE_USD,
      ESTIMADO_CLASIFICAR_USD,
      ESTIMADO_REVISION_USD,
      ESTIMADO_ACORTAR_CLAUDE_USD,
    ]).toEqual([0.51, 0.52, 0.13, 0.14, 0.25])
  })

  it("prices a batch of scripts by Claude's estimate per script", () => {
    expect(costoDeAccion({ tipo: "guiones", cantidad: 0 })).toBe(0)
    expect(costoDeAccion({ tipo: "guiones", cantidad: 1 })).toBe(0.51)
    expect(costoDeAccion({ tipo: "guiones", cantidad: 5 })).toBe(2.55)
  })

  it("never gives a negative price", () => {
    expect(costoDeAccion({ tipo: "guiones", cantidad: -2 })).toBe(0)
    expect(costoDeAccion({ tipo: "material", estimadoUsd: -1 })).toBe(0)
    expect(costoDeAccion({ tipo: "reintentar-video", estimadoUsd: -0.5 })).toBe(0)
  })

  it("prices «Combinar» and «Pedir más opciones» at the Taller's estimate", () => {
    expect(costoDeAccion({ tipo: "combinar" })).toBe(ESTIMADO_COMBINAR_USD)
    expect(textoDePrecio(costoDeAccion({ tipo: "combinar" }))).toBe("cerca de US$ 0,30")
  })
})

describe("precioDeReintentarVideo", () => {
  it("prices a retry that goes back to the render at the new video's estimate", () => {
    expect(precioDeReintentarVideo({ vuelveA: "en_render", estimadoUsd: 3.48 })).toBe("cerca de US$ 3,48")
  })

  it("shows no price for a retry that goes back to subtitling, because the stored render is not paid again", () => {
    expect(precioDeReintentarVideo({ vuelveA: "subtitulando", estimadoUsd: 3.48 })).toBeUndefined()
  })

  it("shows no price when the setup cannot say what the render costs", () => {
    expect(precioDeReintentarVideo({ vuelveA: "en_render", estimadoUsd: null })).toBeUndefined()
  })
})

describe("costoDeAccion, an edit of the script", () => {
  const MODELO = "eleven_v3"
  const GUARDADO = "Hola, hoy hablamos del deseo."
  const edicion = (editado: string, modeloDeVoz: string | null = MODELO) =>
    costoDeAccion({ tipo: "revisar-edicion", guardado: GUARDADO, editado, modeloDeVoz })

  it("adds her new voice when the text the voice reads changes, as trabajoDeEditar asks for it", () => {
    const editado = "Hola, hoy hablamos del deseo y del cansancio."
    expect(edicion(editado)).toBe(
      aCuatroDecimales(ESTIMADO_REVISION_USD + estimarCostoVoz(textoParaVoz(editado, MODELO))),
    )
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
