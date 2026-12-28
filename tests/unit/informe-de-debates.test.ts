// @vitest-environment node
import { describe, expect, it } from "vitest"
import { armarInforme, bandaDe, type ParRevisado } from "@/lib/dominio/informe-de-debates"

let n = 0
function par(extra: Partial<ParRevisado> = {}): ParRevisado {
  n += 1
  const idea = (lado: string) => ({
    id: `${lado}${n}`,
    texto: "Una idea.",
    postura: null,
    autor: "Ana",
    material: "Charla",
  })
  return {
    a: idea("a"),
    b: idea("b"),
    veredicto: "coinciden",
    razon: "Una razón.",
    dependeDe: [],
    seguro: true,
    similitud: 0.72,
    mismoTema: false,
    ...extra,
  }
}

describe("bandaDe", () => {
  it.each([
    [0.8, "0,80 o más"],
    [0.7999, "0,75 a 0,80"],
    [0.75, "0,75 a 0,80"],
    [0.7, "0,70 a 0,75"],
    [0.6999, "menos de 0,70"],
  ])("puts %d in «%s»", (similitud, banda) => {
    expect(bandaDe(similitud)).toBe(banda)
  })
})

describe("armarInforme", () => {
  it("counts the verdicts in all, by band and by topic", () => {
    const informe = armarInforme([
      par({ veredicto: "contradicen", similitud: 0.82, mismoTema: true }),
      par({ veredicto: "coinciden", similitud: 0.82 }),
      par({ veredicto: "no_comparables", similitud: 0.4, mismoTema: true }),
    ])
    const cero = { contradicen: 0, matizan: 0, coinciden: 0, no_comparables: 0 }
    expect(informe.pares).toBe(3)
    expect(informe.porVeredicto).toEqual({ ...cero, contradicen: 1, coinciden: 1, no_comparables: 1 })
    expect(informe.porBanda).toEqual({
      "0,80 o más": { ...cero, contradicen: 1, coinciden: 1 },
      "0,75 a 0,80": cero,
      "0,70 a 0,75": cero,
      "menos de 0,70": { ...cero, no_comparables: 1 },
    })
    expect(informe.porTema).toEqual({
      mismoTema: { ...cero, contradicen: 1, no_comparables: 1 },
      otroTema: { ...cero, coinciden: 1 },
    })
  })

  it("lists every debate: contradictions first, then the sure ones, then the closest", () => {
    const matiz = par({ veredicto: "matizan", similitud: 0.9 })
    const dudosa = par({ veredicto: "contradicen", seguro: false, similitud: 0.9 })
    const lejana = par({ veredicto: "contradicen", similitud: 0.71 })
    const cercana = par({ veredicto: "contradicen", similitud: 0.78 })
    const informe = armarInforme([matiz, dudosa, par(), lejana, cercana])
    expect(informe.debates).toEqual([cercana, lejana, dudosa, matiz])
  })

  it("samples ten of each discarded verdict spread over the bands", () => {
    const cerca = Array.from({ length: 12 }, () => par({ similitud: 0.81 }))
    const lejos = Array.from({ length: 3 }, () => par({ similitud: 0.5 }))
    const { muestra } = armarInforme([...lejos, ...cerca, par({ veredicto: "no_comparables" })])
    expect(muestra.coinciden).toHaveLength(10)
    expect(muestra.coinciden.filter((p) => p.similitud === 0.5)).toHaveLength(3)
    expect(muestra.noComparables).toHaveLength(1)
  })

  it("samples ten no_comparables, one of each band in turn and closest first", () => {
    const de = (similitud: number) => par({ veredicto: "no_comparables", similitud })
    const altas = [0.81, 0.89, 0.83, 0.87, 0.85, 0.82, 0.88].map(de)
    const medias = [0.71, 0.73].map(de)
    const bajas = [0.4, 0.6, 0.5].map(de)
    const { muestra } = armarInforme([...bajas, ...altas, ...medias])
    expect(muestra.noComparables.map((p) => p.similitud)).toEqual([
      0.89, 0.73, 0.6, 0.88, 0.71, 0.5, 0.87, 0.4, 0.85, 0.83,
    ])
  })
})
