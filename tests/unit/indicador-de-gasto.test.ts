// @vitest-environment node
import { describe, expect, it, vi } from "vitest"
import { indicadorDeGasto, indicadorLeido, porcentajeDelTope } from "@/lib/presupuesto/indicador"
import { TEXTO_LIMITE } from "@/lib/presupuesto/texto-limite"

const mes = (usado: number, extra: { tope?: number; limite?: number } = {}) => ({
  tope: extra.tope ?? 40,
  limite: extra.limite ?? 80,
  usado,
})

describe("indicadorDeGasto", () => {
  it("under 80% says the amount in ink, only for Inicio", () => {
    expect(indicadorDeGasto(mes(0))).toEqual({ texto: "US$ 0 de 40", tono: "tinta", fueraDeInicio: false })
    expect(indicadorDeGasto(mes(31.6))).toEqual({ texto: "US$ 31 de 40", tono: "tinta", fueraDeInicio: false })
  })

  it("from 80% says the real percent, floored, on every screen", () => {
    expect(indicadorDeGasto(mes(32))).toEqual({
      texto: "Va en el 80% · US$ 32 de 40",
      tono: "aviso",
      fueraDeInicio: true,
    })
    expect(indicadorDeGasto(mes(36.9))?.texto).toBe("Va en el 92% · US$ 36 de 40")
    expect(indicadorDeGasto(mes(40))?.texto).toBe("Va en el 100% · US$ 40 de 40")
  })

  it("floors the percent on a cap that is not a round 40", () => {
    expect(indicadorDeGasto(mes(22.8, { tope: 25 }))?.texto).toBe("Va en el 91% · US$ 22 de 25")
  })

  it("floors the percent after removing float noise", () => {
    expect(porcentajeDelTope(22.8, 40)).toBe(57)
    expect(porcentajeDelTope(32, 40)).toBe(80)
  })

  it("takes the percent from the amount it shows, so the tone and the words agree", () => {
    expect(indicadorDeGasto(mes(31.998))).toEqual({
      texto: "Va en el 80% · US$ 32 de 40",
      tono: "aviso",
      fueraDeInicio: true,
    })
  })

  it("past the cap says so and rounds up", () => {
    expect(indicadorDeGasto(mes(40.2))).toEqual({
      texto: "Pasaste el tope · US$ 41 de 40",
      tono: "pasado",
      fueraDeInicio: true,
    })
  })

  it("at the hard limit (no room for one more script) says the limit text", () => {
    expect(indicadorDeGasto(mes(79))).toEqual({ texto: TEXTO_LIMITE, tono: "pasado", fueraDeInicio: true })
    expect(indicadorDeGasto(mes(5, { tope: 40, limite: 6 }))).toEqual({
      texto: TEXTO_LIMITE,
      tono: "aviso",
      fueraDeInicio: true,
    })
  })

  it("has nothing to measure against a cap of zero", () => {
    expect(indicadorDeGasto(mes(3, { tope: 0 }))).toBeNull()
  })
})

describe("indicadorLeido", () => {
  it("builds the indicator from the month it reads", async () => {
    expect(await indicadorLeido(async () => ({ tope: 40, limite: 80, usado: 34 }))).toEqual({
      texto: "Va en el 85% · US$ 34 de 40",
      tono: "aviso",
      fueraDeInicio: true,
    })
  })

  it("shows nothing when there is no month to read (not Coni's session)", async () => {
    expect(await indicadorLeido(async () => null)).toBeNull()
  })

  it("logs a failed read and shows no indicator, so a status line never breaks the screen", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {})
    const fallo = new Error("sin base")
    expect(await indicadorLeido(async () => Promise.reject(fallo))).toBeNull()
    expect(error).toHaveBeenCalledWith("No pude leer el gasto del mes para el indicador", fallo)
    error.mockRestore()
  })
})
