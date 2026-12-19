import { describe, expect, it } from "vitest"
import {
  AYUDA_DEL_RITMO,
  anclasEn,
  esRitmoDeInteres,
  haceMeses,
  limiteDeAnclas,
  lineaDeSeApaga,
  marcaDeInteres,
  marcaDePeso,
  mesesDesde,
  nombreDeRitmo,
  type Peso,
  RITMOS_DE_INTERES,
} from "@/lib/dominio/interes-con-peso"

const DIA = 86_400_000
const AHORA = Date.parse("2026-12-19T12:00:00Z")
const hace = (dias: number) => new Date(AHORA - dias * DIA).toISOString()
const peso = (p: Partial<Peso> = {}): Peso => ({
  nivel: "alto",
  peso: 1,
  valor: 1,
  anclado: false,
  renovadoEn: hace(0),
  seApaga: false,
  ...p,
})

describe("months since the renewal", () => {
  it("counts whole 30-day months, rounded down, at least 1", () => {
    expect(mesesDesde(hace(31), AHORA)).toBe(1)
    expect(mesesDesde(hace(100), AHORA)).toBe(3)
    expect(mesesDesde(hace(10), AHORA)).toBe(1)
  })

  it("says «hace 1 mes» in singular and «hace N meses» otherwise", () => {
    expect(haceMeses(1)).toBe("hace 1 mes")
    expect(haceMeses(4)).toBe("hace 4 meses")
    expect(lineaDeSeApaga(hace(125), AHORA)).toBe("Se está apagando: lo calificaste hace 4 meses")
  })
})

describe("rhythms", () => {
  it("offers 1, 3, 6 and 12 months with their names and the help text", () => {
    expect(RITMOS_DE_INTERES.map(nombreDeRitmo)).toEqual(["1 mes", "3 meses", "6 meses", "12 meses"])
    expect(esRitmoDeInteres(6)).toBe(true)
    expect(esRitmoDeInteres(2)).toBe(false)
    expect(AYUDA_DEL_RITMO).toBe(
      "En ese tiempo una calificación pierde la mitad de su fuerza si no la usas. Combinar el tema en el Taller la renueva. Los temas anclados no se apagan.",
    )
  })
})

describe("marks", () => {
  it("shows «Anclado», «Se apaga» or nothing", () => {
    expect(marcaDePeso(peso({ anclado: true }))).toBe("Anclado")
    expect(marcaDePeso(peso({ seApaga: true, peso: 0.4 }))).toBe("Se apaga")
    expect(marcaDePeso(peso())).toBeNull()
    expect(marcaDePeso(null)).toBeNull()
  })

  it("names the strongest interest of a topic to upload and the anchor limit", () => {
    expect(marcaDeInteres({ nivel: "alto", red: "linkedin" })).toBe("Alto en LinkedIn")
    expect(marcaDeInteres({ nivel: "bajo", red: "instagram" })).toBe("Bajo en Instagram")
    expect(limiteDeAnclas("linkedin")).toBe("Ya tienes 10 temas anclados en LinkedIn. Suelta uno para anclar otro.")
  })

  it("counts the anchors of one network", () => {
    const pesos = new Map([
      ["a", { linkedin: peso({ anclado: true }), instagram: peso({ anclado: true }) }],
      ["b", { linkedin: peso({ anclado: true }) }],
      ["c", { linkedin: peso() }],
    ])
    expect(anclasEn(pesos, "linkedin")).toBe(2)
    expect(anclasEn(pesos, "instagram")).toBe(1)
  })
})
