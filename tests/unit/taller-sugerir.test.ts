import { describe, expect, it } from "vitest"
import type { ComunCrudo } from "@/lib/dominio/taller/comun"
import {
  aprender,
  type CombinacionRegistrada,
  clave,
  type IdeaDelMotor,
  type Perfil,
} from "@/lib/dominio/taller/perfil"
import { type ParPosible, type Sugerencia, sugerir, type TemaParaSugerir } from "@/lib/dominio/taller/sugerencias"

// Ids in key order: impostor < tdah < liderazgo < autocuidado.
const IMP = "a-imp"
const TDAH = "b-tdah"
const LID = "c-lid"
const AUTO = "d-auto"

type Pilar = ComunCrudo["pilares"][number]
const pilar = (temaId: string, slug: string, nombre: string, red: Pilar["red"], fuerza: Pilar["fuerza"]): Pilar => ({
  temaId,
  slug,
  nombre,
  red,
  fuerza,
})
const tema = (nombre: string, pilares: Pilar[], extra: Partial<TemaParaSugerir> = {}): TemaParaSugerir => ({
  nombre,
  pilares,
  interes: null,
  territorioNuevo: null,
  ...extra,
})
const TEMAS = new Map<string, TemaParaSugerir>([
  [
    IMP,
    tema("Síndrome del impostor", [
      pilar(IMP, "game-over-impostora", "Game Over Impostora", "instagram", "alta"),
      pilar(IMP, "mujeres-lideres", "Mujeres líderes", "linkedin", "media"),
    ]),
  ],
  [TDAH, tema("TDAH en adultas", [pilar(TDAH, "mi-nueva-partida", "Mi nueva partida", "instagram", "alta")])],
  [
    LID,
    tema("Liderazgo femenino", [
      pilar(LID, "mujeres-lideres", "Mujeres líderes", "linkedin", "alta"),
      pilar(LID, "bienestar-e-impacto", "Bienestar e impacto", "linkedin", "media"),
    ]),
  ],
  [AUTO, tema("Autocuidado", [pilar(AUTO, "inteligencia-emocional", "Inteligencia emocional", "instagram", "alta")])],
])
const par = (a: string, b: string, autoresComunes: number, puente = 0): ParPosible => ({ a, b, puente, autoresComunes })
const PARES: ParPosible[] = [
  par(IMP, TDAH, 2),
  par(IMP, LID, 3),
  par(IMP, AUTO, 1),
  par(TDAH, LID, 2),
  par(TDAH, AUTO, 0),
  par(LID, AUTO, 0),
]

const combinaciones = (temas: string[], n: number): CombinacionRegistrada[] =>
  Array.from({ length: n }, (_, i) => ({
    id: `${temas.join("-")}-${i}`,
    temas,
    propuestaPor: "coni",
    creadaEn: "2026-12-01T12:00:00Z",
    opciones: [{ enfoque: "contraste", reaccion: "guardada", motivo: null }],
  }))

const perfil = (lista: CombinacionRegistrada[], ideasDelMotor: IdeaDelMotor[] = []): Perfil =>
  aprender({
    combinaciones: lista,
    ideasDelMotor,
    sugerenciasDescartadas: [],
    puentes: new Map(),
    pilaresDeTema: new Map(),
  })

const diez = () => perfil(combinaciones([IMP, TDAH], 10))
const claves = (lista: Sugerencia[]) => lista.map((s) => clave(s.temas[0], s.temas[1]))

function proponer(e: Partial<Parameters<typeof sugerir>[0]> = {}): Sugerencia[] {
  return sugerir({ perfil: diez(), pares: PARES, temas: TEMAS, descartadas: new Set(), ...e })
}

describe("sugerir", () => {
  it("suggests nothing while Coni has fewer than 10 combinations of her own", () => {
    expect(proponer({ perfil: perfil(combinaciones([IMP, TDAH], 9)) })).toEqual([])
  })

  it("suggests three pairs by score and exactly one exploration after 10", () => {
    const lista = proponer()
    expect(lista).toHaveLength(4)
    expect(lista.filter((s) => s.exploracion)).toHaveLength(1)
    expect(lista.at(-1)).toMatchObject({
      temas: [LID, AUTO],
      exploracion: true,
      origen: "aprendizaje",
      razon: "Algo distinto a lo habitual: Autocuidado con Liderazgo femenino.",
    })
  })

  it("orders by score: her habit, then shared authors capped at three", () => {
    const lista = proponer()
    expect(claves(lista.slice(0, 3))).toEqual([clave(IMP, LID), clave(TDAH, LID), clave(IMP, AUTO)])
    expect(lista[0]?.puntaje).toBeCloseTo(1)
    expect(lista[0]?.razon).toBe(
      "Combinas seguido Síndrome del impostor con TDAH en adultas. ¿Probaste Síndrome del impostor con Liderazgo femenino? Comparten 3 personas citadas y en LinkedIn calzan bien.",
    )
  })

  it("never returns a pair she combined or discarded as a suggestion", () => {
    const lista = proponer({ descartadas: new Set([clave(IMP, LID)]) })
    expect(claves(lista)).not.toContain(clave(IMP, LID))
    expect(claves(lista)).not.toContain(clave(IMP, TDAH))
  })

  it("leaves out a pair the weekly engine taught her to dislike, and keeps one it taught her to like", () => {
    const lista = proponer({
      perfil: perfil(combinaciones([IMP, TDAH], 10), [
        { temas: [TDAH, LID], estado: "descartada", fijada: false },
        { temas: [IMP, AUTO], estado: "usada", fijada: false },
      ]),
    })
    expect(claves(lista)).not.toContain(clave(TDAH, LID))
    expect(claves(lista)).toContain(clave(IMP, AUTO))
  })

  it("uses her closeness preference when it is known", () => {
    const pares = PARES.map((p) => (p.a === IMP && p.b === AUTO ? { ...p, puente: 0.9 } : p))
    const lista = proponer({ perfil: { ...diez(), prefiereCercanos: true }, pares })
    expect(claves(lista)[0]).toBe(clave(IMP, AUTO))
  })

  it("uses interest when change 3 provides it", () => {
    const temas = new Map(TEMAS)
    const auto = TEMAS.get(AUTO)
    const lid = TEMAS.get(LID)
    if (!auto || !lid) throw new Error("faltan temas")
    temas.set(AUTO, { ...auto, interes: 1 })
    temas.set(LID, { ...lid, interes: -1 })
    expect(claves(proponer({ temas }).slice(0, 2))).toEqual([clave(IMP, AUTO), clave(TDAH, AUTO)])
  })

  it("explores a «territorio nuevo» topic when change 3 marks one", () => {
    const temas = new Map(TEMAS)
    const auto = TEMAS.get(AUTO)
    if (!auto) throw new Error("falta autocuidado")
    temas.set(AUTO, { ...auto, territorioNuevo: true })
    const exploracion = proponer({ temas }).filter((s) => s.exploracion)
    expect(exploracion.map((s) => s.temas)).toEqual([[IMP, AUTO]])
    expect(exploracion[0]?.razon).toBe("Algo distinto a lo habitual: Autocuidado con Síndrome del impostor.")
  })

  it("explores the most distant free pair when every topic is already habitual", () => {
    const pares = [
      par(IMP, TDAH, 2),
      par(IMP, LID, 1, 0.4),
      par(IMP, AUTO, 1, 0.1),
      par(TDAH, LID, 1, 0.3),
      par(TDAH, AUTO, 1, 0.2),
      par(LID, AUTO, 0),
    ]
    const lista = proponer({
      perfil: perfil([...combinaciones([IMP, TDAH], 10), ...combinaciones([LID, AUTO], 1)]),
      pares,
    })
    expect(lista).toHaveLength(4)
    expect(lista.filter((s) => s.exploracion).map((s) => s.temas)).toEqual([[IMP, AUTO]])
  })

  it("returns fewer when few pairs are free, still with one exploration", () => {
    const lista = proponer({ pares: [par(IMP, TDAH, 2), par(IMP, LID, 3), par(LID, AUTO, 0)] })
    expect(lista.map((s) => [s.temas, s.exploracion])).toEqual([
      [[IMP, LID], false],
      [[LID, AUTO], true],
    ])
  })

  it("returns nothing after 10 when every pair is combined or discarded", () => {
    const lista = proponer({
      pares: [par(IMP, TDAH, 2), par(LID, AUTO, 0)],
      descartadas: new Set([clave(LID, AUTO)]),
    })
    expect(lista).toEqual([])
  })

  it("gives the same answer when the same pairs come in another order", () => {
    const mezclados = [
      par(TDAH, LID, 2),
      par(IMP, TDAH, 2),
      par(LID, AUTO, 0),
      par(IMP, LID, 3),
      par(TDAH, AUTO, 0),
      par(IMP, AUTO, 1),
    ]
    expect(proponer({ pares: PARES.toReversed() })).toEqual(proponer())
    expect(proponer({ pares: mezclados })).toEqual(proponer())
  })

  it("breaks a tie of scores by the pair's key", () => {
    const empatados = [par(TDAH, LID, 0), par(IMP, AUTO, 0), par(TDAH, AUTO, 0), par(IMP, LID, 0)]
    const lista = proponer({ pares: [...empatados, par(LID, AUTO, 0), par(IMP, TDAH, 0)] })
    const porPuntaje = lista.filter((s) => !s.exploracion)
    expect(new Set(porPuntaje.map((s) => s.puntaje)).size).toBe(1)
    expect(claves(porPuntaje)).toEqual([clave(IMP, LID), clave(IMP, AUTO), clave(TDAH, LID)])
  })

  it("breaks ties by the pair's key in code-unit order, not by locale", () => {
    const ZETA = "Zeta"
    const temas = new Map(TEMAS).set(ZETA, tema("Zeta", []))
    const lista = proponer({ temas, pares: [par(IMP, TDAH, 0), par(IMP, LID, 0), par(IMP, ZETA, 0)] })
    expect(lista.map((s) => [s.temas, s.exploracion])).toEqual([
      [[IMP, LID], false],
      [[ZETA, IMP], true],
    ])
  })
})
