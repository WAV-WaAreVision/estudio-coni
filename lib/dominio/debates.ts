/** Change 2a (spec 2026-12-28): what Claude can answer about two ideas by different authors. */
export const VEREDICTOS_DE_DEBATE = ["contradicen", "matizan", "coinciden", "no_comparables"] as const
export type VeredictoDeDebate = (typeof VEREDICTOS_DE_DEBATE)[number]

/** Two ideas are reviewed when they share a topic or are at least this similar. */
export const UMBRAL_DE_DEBATE = 0.7
export const PARES_POR_CONSULTA = 25
export const PARES_POR_NOCHE = 100
/** The checks of `debate_pares`. */
export const MAXIMO_CARACTERES_DE_RAZON = 400
export const MAXIMO_DEPENDE_DE = 4

/** A candidate pair, with the ids in the order the database keeps them (`a < b`). */
export interface ParDeDebate {
  a: string
  b: string
  similitud: number
  mismoTema: boolean
}

/** What Claude is given of an idea; the text and the stance also tell the database whether it changed meanwhile. */
export interface IdeaDeDebate {
  id: string
  autor: string
  texto: string
  postura: string | null
}

export interface VeredictoDePar {
  a: string
  b: string
  veredicto: VeredictoDeDebate
  razon: string
  /** What settles a nuance (age, country, type of use); always empty unless `matizan`. */
  dependeDe: string[]
  seguro: boolean
}

const claveDePar = (a: string, b: string) => [a, b].sort().join("|")

/**
 * Whatever Claude writes, no long dash gets through: between two digits it is a range and becomes a hyphen; anywhere
 * else a comma (the rule of `sinRaya` of the provider). A NUL or a lone surrogate would make Postgres reject the whole
 * batch, so the text is made well formed and control characters become spaces.
 */
const limpio = (texto: string) =>
  texto
    .toWellFormed()
    .replace(/\p{Cc}/gu, " ")
    .replace(/(?<=\d)\s*[\u2013\u2014]\s*(?=\d)/g, "-")
    .replace(/\s*[\u2013\u2014]\s*/g, ", ")
    .trim()

/** Cut by code points, as Postgres counts them, so an emoji is never split. */
const recortado = (texto: string, maximo: number) => [...texto].slice(0, maximo).join("").trim()

/**
 * Claude's answer, read: only pairs that were sent, once each, in the order and with the sides they were sent. One it
 * left out, or answered without a reason, does not come back and stays pending. A nuance that names nothing it depends
 * on is kept as doubtful.
 */
export function leerVeredictos(
  pares: readonly { a: string; b: string }[],
  respuesta: readonly VeredictoDePar[],
): VeredictoDePar[] {
  const recibidos = new Map<string, VeredictoDePar>()
  for (const v of respuesta) {
    const clave = claveDePar(v.a, v.b)
    if (!recibidos.has(clave) && limpio(v.razon) !== "") recibidos.set(clave, v)
  }
  return pares.flatMap(({ a, b }): VeredictoDePar[] => {
    const v = recibidos.get(claveDePar(a, b))
    if (!v) return []
    const razon = recortado(limpio(v.razon), MAXIMO_CARACTERES_DE_RAZON)
    const matiza = v.veredicto === "matizan"
    const nombrado = matiza ? v.dependeDe.map(limpio).filter((texto) => texto !== "") : []
    const dependeDe = [...new Set(nombrado)].slice(0, MAXIMO_DEPENDE_DE)
    return [{ a, b, veredicto: v.veredicto, razon, dependeDe, seguro: v.seguro && (!matiza || dependeDe.length > 0) }]
  })
}

/**
 * Batches of up to `tamano` pairs. Each one starts with the first pair left and then takes, one at a time, the pair
 * that repeats the most ideas already in it (the first one on a tie), so the same idea is sent in fewer batches.
 */
export function enLotes<P extends { a: string; b: string }>(pares: readonly P[], tamano = PARES_POR_CONSULTA): P[][] {
  const restantes = [...pares]
  const lotes: P[][] = []
  while (restantes.length > 0) {
    const lote: P[] = []
    const ideas = new Set<string>()
    while (lote.length < tamano && restantes.length > 0) {
      let elegido = 0
      let repetidas = -1
      for (const [i, par] of restantes.entries()) {
        const suyas = Number(ideas.has(par.a)) + Number(ideas.has(par.b))
        if (suyas > repetidas) {
          elegido = i
          repetidas = suyas
        }
        if (repetidas === 2) break
      }
      for (const par of restantes.splice(elegido, 1)) {
        lote.push(par)
        ideas.add(par.a).add(par.b)
      }
    }
    lotes.push(lote)
  }
  return lotes
}
