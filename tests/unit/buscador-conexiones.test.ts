// @vitest-environment node
import { describe, expect, it } from "vitest"
import {
  type Candidato,
  type CandidatoDeConexion,
  caminoEnPalabras,
  conexionesNuevas,
  conReranker,
  loMasCercano,
  PARAMETROS_PROVISORIOS,
  PASOS_DE_PERILLA,
  Perilla,
  pasoDeIndice,
  pasoDePerilla,
  puntuarConexion,
  TEXTOS_DEL_BUSCADOR,
  tamanosDeBloques,
} from "@/lib/dominio/buscador"

const conexion = (n: number, extra: Partial<CandidatoDeConexion> = {}): CandidatoDeConexion => ({
  afirmacionId: `idea-${n}`,
  temaPuente: { id: `tema-${n}`, nombre: `Tema ${n}` },
  salto1: 0.6,
  salto2: 0.6,
  pertinencia: 0.5,
  novedad: 0.5,
  otroPilar: false,
  otroAutor: false,
  solida: false,
  ...extra,
})

const candidato = (n: number): Candidato => ({
  afirmacionId: `idea-${n}`,
  via: "ambas",
  similitud: 0.8,
  puestoSinReranker: n,
})

describe("the slider", () => {
  it("has five steps, starts in the middle and reads as «paso N de 5», naming the ends", () => {
    expect(PASOS_DE_PERILLA).toEqual([0, 0.25, 0.5, 0.75, 1])
    expect(PARAMETROS_PROVISORIOS).toEqual({ haz: 4, pisoConexiones: 0.4, perilla: 0.5 })
    expect(Perilla.safeParse(0.75).success).toBe(true)
    expect(Perilla.safeParse(0.6).success).toBe(false)
    expect(pasoDePerilla(0)).toBe("paso 1 de 5, Cerca")
    expect(pasoDePerilla(0.5)).toBe("paso 3 de 5")
    expect(pasoDePerilla(0.75)).toBe("paso 4 de 5")
    expect(pasoDePerilla(1)).toBe("paso 5 de 5, Explorar")
    expect(pasoDeIndice(4)).toBe(1)
    expect(pasoDeIndice(9)).toBe(0.5)
  })
})

describe("tamanosDeBloques", () => {
  it("gives 20 + 5 at Cerca, 16 + 7 in the middle and 12 + 8 at Explorar", () => {
    expect(PASOS_DE_PERILLA.map((paso) => [paso, tamanosDeBloques(paso)])).toEqual([
      [0, { cercanos: 20, conexiones: 5 }],
      [0.25, { cercanos: 18, conexiones: 6 }],
      [0.5, { cercanos: 16, conexiones: 7 }],
      [0.75, { cercanos: 14, conexiones: 7 }],
      [1, { cercanos: 12, conexiones: 8 }],
    ])
  })
})

describe("loMasCercano with a size", () => {
  it("shows the given number and keeps every candidate in the log", () => {
    const muchos = Array.from({ length: 30 }, (_, i) => candidato(i + 1))
    const { mostrados, registro } = loMasCercano(conReranker(muchos, null), 16)
    expect(mostrados).toHaveLength(16)
    expect(registro).toHaveLength(30)
  })
})

describe("puntuarConexion", () => {
  it("drops a candidate under the relevance floor", () => {
    expect(puntuarConexion(conexion(1, { pertinencia: 0.39 }), 0.5)).toBeNull()
    expect(puntuarConexion(conexion(1, { pertinencia: 0.4 }), 0.5)).not.toBeNull()
  })

  it("weighs closeness at Cerca and novelty at Explorar", () => {
    const c = conexion(1, { pertinencia: 0.8, salto1: 0.6, salto2: 0.4, novedad: 0.2 })
    const cerca = 0.5 * 0.8 + 0.25 * (0.6 + 0.4)
    expect(puntuarConexion(c, 0)).toBeCloseTo(cerca, 10)
    expect(puntuarConexion(c, 1)).toBeCloseTo(0.2, 10)
    expect(puntuarConexion(c, 0.5)).toBeCloseTo(0.5 * cerca + 0.5 * 0.2, 10)
  })

  it("adds 0.05 each for solid evidence, another pillar and another author", () => {
    const base = puntuarConexion(conexion(1), 0.5) ?? Number.NaN
    expect(puntuarConexion(conexion(1, { otroAutor: true }), 0.5)).toBeCloseTo(base + 0.05, 10)
    expect(puntuarConexion(conexion(1, { solida: true, otroPilar: true, otroAutor: true }), 0.5)).toBeCloseTo(
      base + 0.15,
      10,
    )
  })
})

describe("conexionesNuevas", () => {
  it("keeps the best path per claim, leaves out what «Lo más cercano» shows, and numbers them", () => {
    const elegidas = conexionesNuevas(
      [
        conexion(1, { novedad: 0.2 }),
        conexion(1, { novedad: 0.9, temaPuente: { id: "tema-9", nombre: "Tema 9" } }),
        conexion(2, { novedad: 0.5 }),
        conexion(3, { novedad: 1 }),
        conexion(4, { pertinencia: 0.1, novedad: 1 }),
      ],
      new Set(["idea-3"]),
      0.5,
    )
    expect(elegidas.map((e) => [e.afirmacionId, e.temaPuente.id, e.puesto])).toEqual([
      ["idea-1", "tema-9", 1],
      ["idea-2", "tema-2", 2],
    ])
    expect(elegidas[0]?.puntaje).toBeCloseTo(puntuarConexion(conexion(1, { novedad: 0.9 }), 0.5) ?? Number.NaN, 10)
  })

  it("breaks ties by relevance, then by id", () => {
    const elegidas = conexionesNuevas(
      [conexion(3, { pertinencia: 0.5 }), conexion(2, { pertinencia: 0.5 }), conexion(1, { pertinencia: 0.45 })],
      new Set(),
      1,
    )
    expect(elegidas.map((e) => e.afirmacionId)).toEqual(["idea-2", "idea-3", "idea-1"])
  })

  it("returns at most the block's size", () => {
    const muchas = Array.from({ length: 20 }, (_, i) => conexion(i + 1))
    expect(conexionesNuevas(muchas, new Set(), 0)).toHaveLength(5)
    expect(conexionesNuevas(muchas, new Set(), 1)).toHaveLength(8)
  })
})

describe("caminoEnPalabras", () => {
  it("says the path as a sentence", () => {
    expect(caminoEnPalabras("Soledad")).toBe("de tu frase, por el tema Soledad, a esta idea")
  })
})

describe("the new copy", () => {
  it("has no long dashes", () => {
    // Escaped, so this file passes the branch-wide dash check of Task 11.
    expect(Object.values(TEXTOS_DEL_BUSCADOR).join(" ")).not.toMatch(/[\u2013\u2014]/)
  })
})
