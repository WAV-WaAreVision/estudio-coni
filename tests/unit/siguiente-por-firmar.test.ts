import { describe, expect, it } from "vitest"
import {
  etiquetaDeSiguiente,
  type PiezaPorFirmar,
  rutaDeFirma,
  siguientePorFirmar,
  TEXTOS_DESPUES_DE_FIRMAR,
} from "@/lib/dominio/siguiente-por-firmar"

const pieza = (cambios: Partial<PiezaPorFirmar> & { id: string }): PiezaPorFirmar => ({
  tipo: "reel",
  estado: "guion_por_aprobar",
  creadaEn: "2026-12-01T12:00:00.000Z",
  fechaPropuesta: null,
  ...cambios,
})

describe("siguientePorFirmar", () => {
  it("leaves out the piece just signed and any piece not waiting for a signature", () => {
    const piezas = [
      pieza({ id: "firmada" }),
      pieza({ id: "en-render", estado: "en_render" }),
      pieza({ id: "programada", estado: "programado" }),
    ]
    expect(siguientePorFirmar(piezas, "firmada")).toBeNull()
  })

  it("takes the one that goes out first, then the oldest; one without a date goes after every dated one", () => {
    const piezas = [
      pieza({ id: "sin-fecha-vieja", creadaEn: "2026-11-01T12:00:00.000Z" }),
      pieza({ id: "sale-despues", fechaPropuesta: "2026-12-10T22:00:00.000Z" }),
      pieza({
        id: "sale-antes-nueva",
        fechaPropuesta: "2026-12-08T22:00:00.000Z",
        creadaEn: "2026-12-05T12:00:00.000Z",
      }),
      pieza({
        id: "sale-antes-vieja",
        fechaPropuesta: "2026-12-08T22:00:00.000Z",
        creadaEn: "2026-12-02T12:00:00.000Z",
      }),
    ]
    expect(siguientePorFirmar(piezas, "otra")?.id).toBe("sale-antes-vieja")
    expect(siguientePorFirmar([piezas[0], pieza({ id: "sin-fecha-nueva" })], "otra")?.id).toBe("sin-fecha-vieja")
  })

  it("treats an unreadable proposed date as no date", () => {
    const piezas = [
      pieza({ id: "ilegible", fechaPropuesta: "no es fecha", creadaEn: "2026-11-01T12:00:00.000Z" }),
      pieza({ id: "con-fecha", fechaPropuesta: "2026-12-10T22:00:00.000Z" }),
    ]
    expect(siguientePorFirmar(piezas, "otra")?.id).toBe("con-fecha")
  })

  it("counts the three states Inicio asks to sign", () => {
    for (const estado of ["guion_por_aprobar", "video_por_aprobar", "carrusel_por_aprobar"] as const) {
      expect(siguientePorFirmar([pieza({ id: "a", estado })], "otra")?.id).toBe("a")
    }
  })
})

describe("etiquetaDeSiguiente", () => {
  it("names a carousel as LinkedIn's, with its day", () => {
    expect(etiquetaDeSiguiente({ tipo: "carrusel", estado: "guion_por_aprobar" }, "jueves 8")).toBe(
      "Siguiente: carrusel de LinkedIn · jueves 8",
    )
    expect(etiquetaDeSiguiente({ tipo: "carrusel", estado: "carrusel_por_aprobar" }, "jueves 8")).toBe(
      "Siguiente: carrusel de LinkedIn · jueves 8",
    )
  })

  it("names a reel by its gate, never by a network", () => {
    expect(etiquetaDeSiguiente({ tipo: "reel", estado: "guion_por_aprobar" }, "jueves 8")).toBe(
      "Siguiente: guion del reel · jueves 8",
    )
    expect(etiquetaDeSiguiente({ tipo: "reel", estado: "video_por_aprobar" }, "jueves 8")).toBe(
      "Siguiente: video del reel · jueves 8",
    )
  })

  it("ends before the dot when there is no proposed date", () => {
    expect(etiquetaDeSiguiente({ tipo: "reel", estado: "guion_por_aprobar" }, null)).toBe("Siguiente: guion del reel")
  })
})

describe("rutaDeFirma", () => {
  it("opens a carousel and a script on /guion and a video on /video", () => {
    expect(rutaDeFirma({ id: "c", tipo: "carrusel", estado: "carrusel_por_aprobar" })).toBe("/guion/c")
    expect(rutaDeFirma({ id: "g", tipo: "reel", estado: "guion_por_aprobar" })).toBe("/guion/g")
    expect(rutaDeFirma({ id: "v", tipo: "reel", estado: "video_por_aprobar" })).toBe("/video/v")
  })
})

describe("TEXTOS_DESPUES_DE_FIRMAR", () => {
  it("are the words of the post-signature view", () => {
    expect(TEXTOS_DESPUES_DE_FIRMAR).toEqual({
      listoPorAhora: "Listo por ahora",
      nadaPorFirmar: "No queda nada por firmar.",
      irAInicio: "Ir a Inicio",
    })
  })
})
