import { describe, expect, it } from "vitest"
import type { PilarDeGancho } from "@/lib/dominio/biblioteca/ganchos"
import {
  lineaDePilarProvisorio,
  MARCA_PROVISORIO,
  SIN_TEMA_AUN,
  textoDePilaresProvisorios,
} from "@/lib/dominio/biblioteca/pilar-provisorio"

const instagram = { red: "instagram" as const, pilarId: "p-ig", nombre: "Game Over Impostora" }
const linkedin = { red: "linkedin" as const, pilarId: "p-li", nombre: "Mujeres líderes" }
const otroDeLinkedin = { red: "linkedin" as const, pilarId: "p-li-2", nombre: "Diagnóstico doble" }

describe("textoDePilaresProvisorios", () => {
  it("names each network's pillars after them, LinkedIn first whatever the order read", () => {
    expect(textoDePilaresProvisorios([instagram, linkedin])).toBe(
      "Mujeres líderes (LinkedIn) · Game Over Impostora (Instagram)",
    )
  })

  it("joins two pillars of one network with a comma, and leaves out a network without any", () => {
    expect(textoDePilaresProvisorios([linkedin, otroDeLinkedin])).toBe("Mujeres líderes, Diagnóstico doble (LinkedIn)")
  })

  it("is null without pillars", () => {
    expect(textoDePilaresProvisorios([])).toBeNull()
  })
})

describe("lineaDePilarProvisorio", () => {
  it("writes the line of a hook whose pillars are provisional", () => {
    const pilares: PilarDeGancho[] = [
      { ...linkedin, provisorio: true },
      { ...instagram, provisorio: true },
    ]
    expect(lineaDePilarProvisorio(pilares)).toBe(
      "Pilar provisorio: Mujeres líderes (LinkedIn) · Game Over Impostora (Instagram)",
    )
  })

  it("is null for a hook with real pillars or none", () => {
    expect(lineaDePilarProvisorio([linkedin])).toBeNull()
    expect(lineaDePilarProvisorio([])).toBeNull()
  })
})

describe("the texts", () => {
  it("are Coni's words", () => {
    expect(SIN_TEMA_AUN).toBe("Sin tema todavía")
    expect(MARCA_PROVISORIO).toBe("provisorio")
  })
})
