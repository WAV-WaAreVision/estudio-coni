import { describe, expect, it } from "vitest"
import {
  avisosDeRespaldo,
  type ComunCrudo,
  presentarComun,
  redSugerida,
  SIN_AFIRMACIONES,
} from "@/lib/dominio/taller/comun"

const PAR: ComunCrudo = {
  temas: [
    { id: "a", nombre: "Síndrome del impostor" },
    { id: "b", nombre: "TDAH en adultas" },
  ],
  pilares: [
    { temaId: "a", slug: "game-over-impostora", nombre: "Game over impostora", red: "instagram", fuerza: "alta" },
    { temaId: "a", slug: "mujeres-lideres", nombre: "Mujeres líderes", red: "linkedin", fuerza: "media" },
    { temaId: "b", slug: "mi-nueva-partida", nombre: "Mi nueva partida", red: "instagram", fuerza: "alta" },
  ],
  autoresEnComun: [{ nombre: "Ana Pérez" }, { nombre: "Beto Soto" }],
  afirmaciones: { total: 4, fuertes: 2, autores: 2 },
}

describe("redSugerida", () => {
  it("handles impostor and TDAH when both are strong on Instagram", () => {
    expect(redSugerida(PAR.pilares)).toBe("instagram")
  })
  it("returns null when both networks tie or nothing has a pillar", () => {
    expect(
      redSugerida([
        { temaId: "a", slug: "x", nombre: "X", red: "instagram", fuerza: "media" },
        { temaId: "b", slug: "y", nombre: "Y", red: "linkedin", fuerza: "media" },
      ]),
    ).toBeNull()
    expect(redSugerida([])).toBeNull()
  })
  it("counts each topic once per network when it has two pillars there", () => {
    expect(
      redSugerida([
        { temaId: "a", slug: "x", nombre: "X", red: "instagram", fuerza: "baja" },
        { temaId: "a", slug: "z", nombre: "Z", red: "instagram", fuerza: "baja" },
        { temaId: "b", slug: "y", nombre: "Y", red: "linkedin", fuerza: "media" },
      ]),
    ).toBe("linkedin")
  })
})

describe("avisosDeRespaldo", () => {
  it("says nothing when two authors and strong evidence back the pair", () => {
    expect(avisosDeRespaldo(PAR.afirmaciones)).toEqual([])
  })
  it("warns when one person backs it and nothing is strong", () => {
    expect(avisosDeRespaldo({ total: 3, fuertes: 0, autores: 1 })).toEqual([
      "Solo una persona respalda esta combinación: las opciones se apoyarán en una sola voz.",
      "Ninguna afirmación tiene evidencia fuerte (estudio, guía o clínica): las opciones quedarán marcadas como respaldo débil.",
    ])
  })
  it("asks for material when the topics have no claims", () => {
    expect(avisosDeRespaldo({ total: 0, fuertes: 0, autores: 0 })).toEqual([SIN_AFIRMACIONES])
    expect(SIN_AFIRMACIONES).toBe(
      "Estos temas todavía no tienen afirmaciones. Sube material sobre ellos antes de combinarlos.",
    )
  })
})

describe("presentarComun", () => {
  it("groups pillars by network with the summed strength and allows combining", () => {
    const p = presentarComun(PAR)
    expect(p.porRed.map((r) => [r.red, r.fuerza, r.pilares.map((x) => x.slug)])).toEqual([
      ["instagram", 6, ["game-over-impostora", "mi-nueva-partida"]],
      ["linkedin", 2, ["mujeres-lideres"]],
    ])
    expect(p.redSugerida).toBe("instagram")
    expect(p.puedeCombinar).toBe(true)
    expect(p.debate).toBeNull()
  })
  it("refuses to combine when there are no claims or fewer than two topics", () => {
    expect(presentarComun({ ...PAR, afirmaciones: { total: 0, fuertes: 0, autores: 0 } }).puedeCombinar).toBe(false)
    expect(presentarComun({ ...PAR, temas: PAR.temas.slice(0, 1) }).puedeCombinar).toBe(false)
  })
})
