import { describe, expect, it } from "vitest"
import { MOTIVO_LOTE_EN_PAUSA, sePuedeReintentar } from "@/lib/dominio/biblioteca/estado"
import {
  type AvanceDeMaterial,
  accionesDeLote,
  contarAvance,
  contarPorBorrar,
  contarPorTerminar,
  estadoDeLote,
  type FechasDeLote,
  siguienteTope,
} from "@/lib/dominio/lotes/estado"
import { preguntaDeCancelar, textoDeGasto, textoDePausa, textoDeResumen } from "@/lib/dominio/lotes/palabras"
import { type IdeaDeLote, resumirIdeas } from "@/lib/dominio/lotes/resumen"

const FECHA = "2026-12-29T12:00:00Z"
const fechas = (extra: Partial<FechasDeLote> = {}): FechasDeLote => ({
  subida_cerrada_en: null,
  pausado_en: null,
  cancelado_en: null,
  terminado_en: null,
  ...extra,
})
const material = (extra: Partial<AvanceDeMaterial> = {}): AvanceDeMaterial => ({
  estado: "procesando",
  motivo_fallo: null,
  corrida_desde: null,
  ...extra,
})

describe("estadoDeLote", () => {
  it.each([
    ["subiendo", {}],
    ["procesando", { subida_cerrada_en: FECHA }],
    ["terminado", { subida_cerrada_en: FECHA, terminado_en: FECHA }],
    ["pausado", { pausado_en: FECHA }],
    ["cancelado", { cancelado_en: FECHA, subida_cerrada_en: FECHA }],
  ] as const)("reads %s from its dates", (estado, extra) => expect(estadoDeLote(fechas(extra))).toBe(estado))
})

describe("contarAvance", () => {
  it("tells working, waiting (also for the folder's pause), ready and with problems apart", () => {
    expect(
      contarAvance([
        material({ estado: "listo" }),
        material({ corrida_desde: FECHA }),
        material(),
        material({ motivo_fallo: MOTIVO_LOTE_EN_PAUSA }),
        material({ motivo_fallo: "Llegaste al límite" }),
        material({ estado: "fallido", motivo_fallo: "x" }),
      ]),
    ).toEqual({ listos: 1, enProceso: 1, enEspera: 2, conProblemas: 2, total: 6 })
  })
})

describe("sePuedeReintentar", () => {
  it("leaves out a material that only waits for its folder", () => {
    const base = { estado: "procesando", costo_estimado_usd: null }
    expect(sePuedeReintentar({ ...base, motivo_fallo: MOTIVO_LOTE_EN_PAUSA })).toBe(false)
    expect(sePuedeReintentar({ ...base, motivo_fallo: "x" })).toBe(true)
  })
})

describe("accionesDeLote", () => {
  const NINGUNA = { pausar: false, seguir: false, cancelar: false, reintentar: false }
  it.each([
    ["subiendo", 1, { ...NINGUNA, pausar: true, cancelar: true, reintentar: true }],
    ["procesando", 0, { ...NINGUNA, pausar: true, cancelar: true }],
    ["pausado", 1, { ...NINGUNA, seguir: true, cancelar: true }],
    ["terminado", 2, { ...NINGUNA, reintentar: true }],
    ["terminado", 0, NINGUNA],
    ["cancelado", 1, NINGUNA],
  ] as const)("%s with %i problems", (estado, problemas, acciones) =>
    expect(accionesDeLote(estado, problemas)).toEqual(acciones),
  )
})

describe("palabras", () => {
  it("compares what was spent with the estimate", () => {
    expect(textoDeGasto({ gastado: 0.034, min: 0.14, max: 0.28 })).toBe(
      "US$ 0,03 gastados. Estimado: entre US$ 0,14 y US$ 0,28.",
    )
    expect(textoDeGasto({ gastado: 0, min: 0.01, max: 0.01 })).toBe("US$ 0,00 gastados. Estimado: cerca de US$ 0,01.")
  })

  it("asks before going over the estimate, naming the next stop", () => {
    expect(siguienteTope(1.3, 1)).toBeCloseTo(2.3)
    expect(siguienteTope(13, 10)).toBeCloseTo(15)
    expect(textoDePausa({ motivo: "desvio", gastado: 1.3, max: 1, enProceso: 0 })).toBe(
      "Esta carpeta ya costó US$ 1,30 y el máximo estimado era US$ 1,00. Si sigo, te vuelvo a preguntar cuando pase de US$ 2,30.",
    )
  })

  it("says that what already started is ending", () => {
    expect(textoDePausa({ motivo: "coni", gastado: 0, max: 1, enProceso: 2 })).toBe(
      "En pausa. Termino el paso que ya empecé y no sigo. Lo que ya pagaste queda guardado.",
    )
    expect(textoDePausa({ motivo: "coni", gastado: 0, max: 1, enProceso: 0 })).toBe(
      "En pausa. Lo que ya pagaste queda guardado.",
    )
  })

  it("says before cancelling what goes and what stays", () => {
    expect(preguntaDeCancelar({ listos: 3, porBorrar: 2 })).toBe(
      "Borro los 2 materiales que no terminaron y se pierde lo que ya costaron. Los 3 listos se quedan en tu Biblioteca.",
    )
    expect(preguntaDeCancelar({ listos: 1, porBorrar: 1 })).toBe(
      "Borro el material que no terminó y se pierde lo que ya costó. El que está listo se queda en tu Biblioteca.",
    )
    expect(preguntaDeCancelar({ listos: 0, porBorrar: 2 })).toBe(
      "Borro los 2 materiales que no terminaron y se pierde lo que ya costaron.",
    )
    expect(preguntaDeCancelar({ listos: 2, porBorrar: 0 })).toBe(
      "Dejo de subir esta carpeta. Los 2 listos se quedan en tu Biblioteca.",
    )
  })

  it("names what did not go up only when there is some", () => {
    expect(textoDeResumen({ repetidos: 3, archivos: 17, sinSubir: 0 })).toEqual([
      "3 de 20 ya estaban en tu Biblioteca.",
    ])
    expect(textoDeResumen({ repetidos: 0, archivos: 5, sinSubir: 1 })).toEqual(["1 no se pudo subir."])
    expect(textoDeResumen({ repetidos: 0, archivos: 5, sinSubir: 0 })).toEqual([])
    expect(textoDeResumen({ repetidos: 0, archivos: 5, sinSubir: 0, subidaCortada: true })).toEqual([
      "La subida se cortó: puede que falten archivos.",
    ])
  })
})

describe("resumirIdeas", () => {
  const idea = (extra: Partial<IdeaDeLote>): IdeaDeLote => ({ autor: { id: "a", nombre: "Ana" }, tema: null, ...extra })
  it("groups by topic and author, most ideas first, and marks the topics born since the upload", () => {
    const viejo = { id: "t1", nombre: "Ansiedad", creado_en: "2026-12-01T00:00:00Z" }
    const nuevo = { id: "t2", nombre: "Pausa", creado_en: "2026-12-29T13:00:00Z" }
    const beto = { id: "b", nombre: "Beto" }
    const publico = { id: null, nombre: "" }
    expect(
      resumirIdeas(
        [
          idea({ tema: viejo }),
          idea({ tema: nuevo }),
          idea({ tema: nuevo, autor: beto }),
          idea({}),
          idea({ autor: publico }),
        ],
        FECHA,
      ),
    ).toEqual({
      total: 5,
      sinTema: 2,
      temas: [
        { id: "t2", nombre: "Pausa", ideas: 2, nuevo: true },
        { id: "t1", nombre: "Ansiedad", ideas: 1, nuevo: false },
      ],
      autores: [
        { id: "a", nombre: "Ana", ideas: 3 },
        { id: null, nombre: "", ideas: 1 },
        { id: "b", nombre: "Beto", ideas: 1 },
      ],
    })
  })
})

it("counts for «Cancelar» neither the ready ones nor what she is reprocessing", () => {
  const material = (estado: string, reprocesado_en: string | null = null) => ({ estado, reprocesado_en })
  expect(
    contarPorBorrar([
      material("listo"),
      material("procesando"),
      material("fallido"),
      material("procesando", "2026-12-29T12:00:00Z"),
    ]),
  ).toBe(2)
})

it("counts as ending with the pause only what the pause reaches", () => {
  const material = (corrida_desde: string | null, reprocesado_en: string | null = null) => ({
    estado: "procesando",
    motivo_fallo: null,
    corrida_desde,
    reprocesado_en,
  })
  const hoy = "2026-12-29T12:00:00Z"
  expect(contarPorTerminar([material(hoy), material(null), material(hoy, hoy)])).toBe(1)
})
