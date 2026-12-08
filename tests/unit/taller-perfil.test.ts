import { describe, expect, it } from "vitest"
import {
  aprender,
  aprenderAngulos,
  aprendizajeParaOrdenar,
  type CombinacionRegistrada,
  clave,
  type Historial,
  habituales,
  type OpcionRegistrada,
} from "@/lib/dominio/taller/perfil"
import type { Enfoque, MotivoDeDescarte } from "@/lib/dominio/taller/seleccion"

let siguiente = 0
function combinacion(
  temas: string[],
  opciones: OpcionRegistrada[],
  extra: Partial<CombinacionRegistrada> = {},
): CombinacionRegistrada {
  siguiente += 1
  return { id: `c${siguiente}`, temas, propuestaPor: "coni", creadaEn: "2026-12-01T12:00:00Z", opciones, ...extra }
}
const guardada = (enfoque: Enfoque = "contraste"): OpcionRegistrada => ({ enfoque, reaccion: "guardada", motivo: null })
const descartada = (motivo: MotivoDeDescarte, enfoque: Enfoque = "escena"): OpcionRegistrada => ({
  enfoque,
  reaccion: "descartada",
  motivo,
})
const sinReaccion = (enfoque: Enfoque = "caso"): OpcionRegistrada => ({ enfoque, reaccion: null, motivo: null })

const historial = (h: Partial<Historial>): Historial => ({
  combinaciones: [],
  ideasDelMotor: [],
  sugerenciasDescartadas: [],
  puentes: new Map(),
  pilaresDeTema: new Map(),
  ...h,
})

describe("clave", () => {
  it("handles a pair in either order when it builds its key", () => {
    expect(clave("b", "a")).toBe("a|b")
    expect(clave("a", "b")).toBe("a|b")
  })
})

describe("aprender: pairs", () => {
  it("counts a pair's combinations and saved options, and repeated or obvious discards against the pair", () => {
    const perfil = aprender(
      historial({
        combinaciones: [
          combinacion(["a", "b"], [guardada(), descartada("repetida")]),
          combinacion(["b", "a"], [descartada("muy_obvia"), descartada("debil")]),
        ],
      }),
    )
    expect(perfil.pares.get("a|b")).toEqual({ veces: 2, positivo: 1, negativo: 2 })
  })

  it("counts the three pairs when a combination has three topics", () => {
    const perfil = aprender(historial({ combinaciones: [combinacion(["a", "b", "c"], [guardada()])] }))
    for (const k of ["a|b", "a|c", "b|c"]) expect(perfil.pares.get(k)).toEqual({ veces: 1, positivo: 1, negativo: 0 })
  })

  it("weighs the weekly engine at half: used or pinned positive, discarded negative, idea and archived neutral", () => {
    const perfil = aprender(
      historial({
        ideasDelMotor: [
          { temas: ["a", "b"], estado: "usada", fijada: false },
          { temas: ["b", "a"], estado: "idea", fijada: true },
          { temas: ["c", "d"], estado: "descartada", fijada: true },
          { temas: ["e", "f"], estado: "archivada", fijada: false },
          { temas: ["e", "f"], estado: "idea", fijada: false },
          { temas: ["a", "b", "c"], estado: "usada", fijada: false },
        ],
      }),
    )
    expect(perfil.pares.get("a|b")).toEqual({ veces: 0, positivo: 1, negativo: 0 })
    expect(perfil.pares.get("c|d")).toEqual({ veces: 0, positivo: 0, negativo: 0.5 })
    expect(perfil.pares.has("e|f")).toBe(false)
    expect(perfil.pares.has("a|c")).toBe(false)
  })

  it("keeps an archived engine idea neutral even when it was pinned", () => {
    const perfil = aprender(historial({ ideasDelMotor: [{ temas: ["a", "b"], estado: "archivada", fijada: true }] }))
    expect(perfil.pares.has("a|b")).toBe(false)
  })

  it("counts a suggestion she discarded against its pair, once per discard", () => {
    const perfil = aprender(
      historial({
        sugerenciasDescartadas: [
          ["b", "a"],
          ["a", "b"],
        ],
      }),
    )
    expect(perfil.pares.get("a|b")).toEqual({ veces: 0, positivo: 0, negativo: 2 })
  })

  it("counts only Coni's combinations when it measures the threshold", () => {
    const perfil = aprender(
      historial({
        combinaciones: [
          combinacion(["a", "b"], []),
          combinacion(["a", "c"], []),
          combinacion(["b", "c"], [], { propuestaPor: "sugerencia" }),
        ],
      }),
    )
    expect(perfil.deConi).toBe(2)
  })

  it("leaves performance per network empty until change 13", () => {
    expect(aprender(historial({})).rinde).toEqual({ instagram: null, linkedin: null })
  })
})

describe("aprenderAngulos", () => {
  it("learns the save rate per angle, with weak, off-tone or other discards against the angle only", () => {
    const aprendizaje = aprenderAngulos([
      combinacion(["a", "b"], [guardada("contraste"), guardada("contraste"), descartada("debil", "contraste")]),
      combinacion(["a", "c"], [descartada("repetida", "escena"), guardada("escena"), sinReaccion("caso")]),
    ])
    expect(aprendizaje.angulos.get("contraste")).toBeCloseTo(2 / 3)
    expect(aprendizaje.angulos.get("escena")).toBe(1)
    expect(aprendizaje.angulos.has("caso")).toBe(false)
    expect(aprendizaje.reaccionadas).toBe(5)
  })

  it("leaves out the combination on screen when it learns the order, so its cards do not move", () => {
    const enPantalla = combinacion(["a", "b"], [guardada("escena"), guardada("escena")])
    const otra = combinacion(["a", "c"], [descartada("debil", "escena")])
    const aprendizaje = aprendizajeParaOrdenar([enPantalla, otra], enPantalla.id)
    expect(aprendizaje.angulos.get("escena")).toBe(0)
    expect(aprendizaje.reaccionadas).toBe(1)
  })
})

/** Five combinations of pairs `pN` (puente `alto`) saved, five of pairs `qN` (puente `bajo`) discarded as weak. */
function diezCombinaciones(alto: number, bajo: number): Historial {
  const combinaciones: CombinacionRegistrada[] = []
  const puentes = new Map<string, number>()
  for (let i = 0; i < 5; i += 1) {
    combinaciones.push(combinacion([`p${i}a`, `p${i}b`], [guardada()]))
    combinaciones.push(combinacion([`q${i}a`, `q${i}b`], [descartada("debil")]))
    puentes.set(clave(`p${i}a`, `p${i}b`), alto)
    puentes.set(clave(`q${i}a`, `q${i}b`), bajo)
  }
  return historial({ combinaciones, puentes })
}

describe("aprender: preferences", () => {
  it("prefers close topics when the closer half of her pairs keeps more options", () => {
    expect(aprender(diezCombinaciones(0.9, 0.1)).prefiereCercanos).toBe(true)
  })

  it("prefers far topics when the farther half keeps more", () => {
    expect(aprender(diezCombinaciones(0.1, 0.9)).prefiereCercanos).toBe(false)
  })

  it("has no preference with fewer than 5 data points on a side", () => {
    const h = diezCombinaciones(0.9, 0.1)
    const sinUna = historial({ ...h, combinaciones: h.combinaciones.slice(1) })
    expect(aprender(sinUna).prefiereCercanos).toBeNull()
  })

  it("has no preference when no pair has a known closeness", () => {
    expect(aprender(historial({ ...diezCombinaciones(0.9, 0.1), puentes: new Map() })).prefiereCercanos).toBeNull()
  })

  it("has no preference when both sides keep options at the same rate", () => {
    const h = diezCombinaciones(0.9, 0.1)
    const todasGuardadas = h.combinaciones.map((c) => ({ ...c, opciones: [guardada()] }))
    expect(aprender(historial({ ...h, combinaciones: todasGuardadas })).prefiereCercanos).toBeNull()
  })

  it("learns nothing from an empty history", () => {
    const perfil = aprender(historial({}))
    expect(perfil).toMatchObject({ deConi: 0, prefiereCercanos: null, prefiereMismoPilar: null, reaccionadas: 0 })
    expect(perfil.pares.size).toBe(0)
    expect(perfil.angulos.size).toBe(0)
  })

  it("leaves a combination out of «same pillar» when one of its topics has no pillar", () => {
    const h = diezCombinaciones(0.5, 0.5)
    const pilaresDeTema = new Map<string, ReadonlySet<string>>()
    for (let i = 0; i < 5; i += 1) {
      pilaresDeTema.set(`p${i}a`, new Set(["instagram:mi-nueva-partida"]))
      pilaresDeTema.set(`p${i}b`, new Set(["instagram:mi-nueva-partida"]))
      pilaresDeTema.set(`q${i}a`, new Set(["instagram:game-over-impostora"]))
      // q4b has no pillar: four «different» combinations remain, under the five a preference needs.
      if (i < 4) pilaresDeTema.set(`q${i}b`, new Set(["linkedin:mujeres-lideres"]))
    }
    expect(aprender(historial({ ...h, pilaresDeTema })).prefiereMismoPilar).toBeNull()
    pilaresDeTema.set("q4b", new Set(["linkedin:mujeres-lideres"]))
    expect(aprender(historial({ ...h, pilaresDeTema })).prefiereMismoPilar).toBe(true)
  })

  it("prefers different pillars when pairs that share a pillar keep fewer options", () => {
    const h = diezCombinaciones(0.5, 0.5)
    const pilaresDeTema = new Map<string, ReadonlySet<string>>()
    for (let i = 0; i < 5; i += 1) {
      pilaresDeTema.set(`p${i}a`, new Set(["instagram:game-over-impostora"]))
      pilaresDeTema.set(`p${i}b`, new Set(["linkedin:mujeres-lideres"]))
      pilaresDeTema.set(`q${i}a`, new Set(["instagram:mi-nueva-partida"]))
      pilaresDeTema.set(`q${i}b`, new Set(["instagram:mi-nueva-partida"]))
    }
    expect(aprender(historial({ ...h, pilaresDeTema })).prefiereMismoPilar).toBe(false)
  })
})

describe("habituales", () => {
  it("takes each topic's most combined partner from the Taller only, not from the engine", () => {
    const perfil = aprender(
      historial({
        combinaciones: [combinacion(["a", "b"], []), combinacion(["a", "b"], []), combinacion(["a", "c"], [])],
        ideasDelMotor: [{ temas: ["a", "d"], estado: "usada", fijada: false }],
      }),
    )
    const mapa = habituales(perfil)
    expect(mapa.get("a")).toBe("b")
    expect(mapa.get("c")).toBe("a")
    expect(mapa.has("d")).toBe(false)
  })

  it("breaks a tie by the pair's key in code-unit order, as the database sorts ids", () => {
    const perfil = aprender(historial({ combinaciones: [combinacion(["x", "a"], []), combinacion(["x", "B"], [])] }))
    expect(habituales(perfil).get("x")).toBe("B")
  })
})
