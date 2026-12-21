// @vitest-environment node
import { describe, expect, it } from "vitest"
import type { CatalogoDeEtiquetas } from "@/lib/dominio/biblioteca/etiquetas-de-afirmacion"
import {
  type Candidato,
  conReranker,
  costoDeBusqueda,
  EntradaDeBusqueda,
  etiquetaDeVia,
  FILTROS_VACIOS,
  filtrosDeFormulario,
  hrefDeBusqueda,
  hrefDeIdeaEnMaterial,
  LARGO_MAXIMO_DE_FRASE,
  loMasCercano,
  MAXIMO_DE_RESULTADOS,
  normalizarFrase,
  opcionesDeFiltros,
  pareceNombre,
  UMBRAL_DE_SIMILITUD,
} from "@/lib/dominio/buscador"
import { ESTIMADO_BUSQUEDA_USD } from "@/lib/dominio/estimados"

const UUID = "c0000000-0000-4000-8000-000000000001"

const candidato = (n: number, extra: Partial<Candidato> = {}): Candidato => ({
  afirmacionId: `idea-${n}`,
  via: "ambas",
  similitud: 0.8,
  puestoSinReranker: n,
  ...extra,
})

describe("normalizarFrase", () => {
  it("trims, joins spaces, lowers and drops accents", () => {
    expect(normalizarFrase("  Depresión   POSTPARTO ")).toBe("depresion postparto")
    expect(normalizarFrase("Niño")).toBe("nino")
  })
})

describe("pareceNombre", () => {
  const AUTORES = [{ nombre: "Brené Brown", alias: ["B. Brown"] }]

  it("sees a person in two capitalised words in a row", () => {
    expect(pareceNombre("lo que dijo Juan Pérez sobre la culpa", AUTORES)).toBe(true)
    expect(pareceNombre("(María José) y el burnout", AUTORES)).toBe(true)
  })

  it("sees compound, apostrophe and Mc surnames", () => {
    expect(pareceNombre("la libertad en Jean-Paul Sartre", AUTORES)).toBe(true)
    expect(pareceNombre("lo que escribe Ana McDonald", AUTORES)).toBe(true)
    expect(pareceNombre("cartas de Pedro O'Higgins", AUTORES)).toBe(true)
  })

  it("leaves out a known author inside a longer capitalised run, not an unknown person", () => {
    expect(pareceNombre("Según Brené Brown", AUTORES)).toBe(false)
    expect(pareceNombre("Brené Brown Dice", AUTORES)).toBe(false)
    expect(pareceNombre("Juan Pérez habló", AUTORES)).toBe(true)
    expect(pareceNombre("Juan Pérez y Brené Brown", AUTORES)).toBe(true)
  })

  it("flags an unknown title-case pair even if it is a topic, on purpose (privacy first)", () => {
    expect(pareceNombre("Depresión Postparto", AUTORES)).toBe(true)
  })

  it("lets a single capitalised word, an acronym or a known author through", () => {
    expect(pareceNombre("Soledad en personas mayores", AUTORES)).toBe(false)
    expect(pareceNombre("OMS salud mental", AUTORES)).toBe(false)
    expect(pareceNombre("OMS OPS", AUTORES)).toBe(false)
    expect(pareceNombre("vulnerabilidad según Brené Brown", AUTORES)).toBe(false)
    expect(pareceNombre("vulnerabilidad según brene brown", AUTORES)).toBe(false)
  })
})

describe("conReranker", () => {
  it("orders by the reranker's score and keeps the fused position", () => {
    const ordenados = conReranker(
      [candidato(1), candidato(2), candidato(3)],
      [
        { indice: 2, puntaje: 0.9 },
        { indice: 0, puntaje: 0.5 },
        { indice: 1, puntaje: 0.7 },
      ],
    )
    expect(ordenados.map((o) => [o.afirmacionId, o.puestoSinReranker, o.puntajeReranker])).toEqual([
      ["idea-3", 3, 0.9],
      ["idea-2", 2, 0.7],
      ["idea-1", 1, 0.5],
    ])
  })

  it("keeps the fused order without scores, and puts an unscored one last", () => {
    expect(conReranker([candidato(1), candidato(2)], null).map((o) => o.puntajeReranker)).toEqual([null, null])
    expect(conReranker([candidato(1), candidato(2)], [{ indice: 1, puntaje: 0.2 }]).map((o) => o.afirmacionId)).toEqual(
      ["idea-2", "idea-1"],
    )
  })
})

describe("loMasCercano", () => {
  it("drops what was found only by meaning below the threshold, never what a word found", () => {
    const bajo = UMBRAL_DE_SIMILITUD - 0.01
    const { mostrados, registro } = loMasCercano(
      conReranker(
        [
          candidato(1, { via: "significado", similitud: bajo }),
          candidato(2, { via: "palabra", similitud: null }),
          candidato(3, { via: "ambas", similitud: bajo }),
          candidato(4, { via: "significado", similitud: UMBRAL_DE_SIMILITUD }),
        ],
        null,
      ),
    )
    expect(mostrados.map((m) => m.afirmacionId)).toEqual(["idea-2", "idea-3", "idea-4"])
    expect(registro.map((r) => [r.puesto, r.bajoUmbral])).toEqual([
      [1, true],
      [2, false],
      [3, false],
      [4, false],
    ])
  })

  it("shows at most twenty", () => {
    const muchos = Array.from({ length: 30 }, (_, i) => candidato(i + 1))
    const { mostrados, registro } = loMasCercano(conReranker(muchos, null))
    expect(mostrados).toHaveLength(MAXIMO_DE_RESULTADOS)
    expect(registro).toHaveLength(30)
  })
})

describe("etiquetaDeVia", () => {
  it("says how a claim arrived in her words", () => {
    expect(etiquetaDeVia("palabra")).toBe("Por palabra")
    expect(etiquetaDeVia("significado")).toBe("Por significado")
    expect(etiquetaDeVia("ambas")).toBe("Por palabra y significado")
  })
})

describe("costoDeBusqueda", () => {
  it("is zero when nothing paid was called, else at least the column's minimum", () => {
    expect(costoDeBusqueda(0, 0)).toBe(0)
    expect(costoDeBusqueda(0.00000024, 0.000006)).toBe(0.0001)
    expect(costoDeBusqueda(0.00006, 0.00012)).toBe(0.0002)
    expect(ESTIMADO_BUSQUEDA_USD).toBe(0.0003)
  })
})

describe("EntradaDeBusqueda", () => {
  it("trims the phrase and accepts known filters", () => {
    expect(
      EntradaDeBusqueda.parse({ frase: "  soledad ", filtros: { red: "linkedin", tipo: "dato" }, verOcultas: true }),
    ).toEqual({ frase: "soledad", filtros: { red: "linkedin", tipo: "dato" }, verOcultas: true, origen: "frase" })
  })

  it("refuses an empty or long phrase, an unknown filter and a malformed value", () => {
    const mala = (entrada: unknown) => EntradaDeBusqueda.safeParse(entrada).success
    expect(mala({ frase: "   ", filtros: {}, verOcultas: false })).toBe(false)
    expect(mala({ frase: "a".repeat(LARGO_MAXIMO_DE_FRASE + 1), filtros: {}, verOcultas: false })).toBe(false)
    expect(mala({ frase: "x", filtros: { color: "rojo" }, verOcultas: false })).toBe(false)
    expect(mala({ frase: "x", filtros: { red: "tiktok" }, verOcultas: false })).toBe(false)
    expect(mala({ frase: "x", filtros: { pilar_id: "no" }, verOcultas: false })).toBe(false)
    expect(mala({ frase: "x", filtros: { tipo: "DATO" }, verOcultas: false })).toBe(false)
  })
})

describe("filtrosDeFormulario", () => {
  it("keeps only the chosen filters", () => {
    expect(filtrosDeFormulario(FILTROS_VACIOS)).toEqual({})
    expect(filtrosDeFormulario({ ...FILTROS_VACIOS, red: "instagram", autor_id: UUID })).toEqual({
      red: "instagram",
      autor_id: UUID,
    })
  })
})

describe("hrefs", () => {
  it("puts the phrase in ?q= and points at the claim inside its material", () => {
    expect(hrefDeBusqueda("OMS salud mental")).toBe("/biblioteca/buscar?q=OMS%20salud%20mental")
    expect(hrefDeIdeaEnMaterial("m1", "a1")).toBe("/biblioteca/materiales/m1#idea-a1")
  })
})

describe("opcionesDeFiltros", () => {
  const valor = (v: string, activo = true) => ({ valor: v, etiqueta: v.toUpperCase(), activo })
  const CATALOGO: CatalogoDeEtiquetas = {
    tipo: [valor("dato"), valor("viejo", false)],
    evidencia: [valor("estudio")],
    publico: {
      linkedin: [valor("gerencia"), valor("academia")],
      instagram: [valor("academia"), valor("se_reinventa")],
    },
    dolor: { linkedin: [valor("rrhh_tarde")], instagram: [valor("techo_profesional")] },
    emocion: [valor("culpa")],
    gancho: [valor("confesion")],
  }

  it("offers the active values, both networks' audiences once each, pillars with their network and authors", () => {
    const opciones = opcionesDeFiltros(
      CATALOGO,
      [{ id: "p1", slug: "diagnostico-doble", nombreCorto: "Diagnóstico doble", red: "linkedin", esCapa: false }],
      [{ id: "a1", nombre: "Brené Brown" }],
    )
    expect(opciones.tipo).toEqual([{ valor: "dato", etiqueta: "DATO" }])
    expect(opciones.publico.map((o) => o.valor)).toEqual(["gerencia", "academia", "se_reinventa"])
    expect(opciones.dolor.map((o) => o.valor)).toEqual(["rrhh_tarde", "techo_profesional"])
    expect(opciones.pilares).toEqual([{ valor: "p1", etiqueta: "Diagnóstico doble (LinkedIn)", red: "linkedin" }])
    expect(opciones.autores).toEqual([{ valor: "a1", etiqueta: "Brené Brown" }])
  })
})
