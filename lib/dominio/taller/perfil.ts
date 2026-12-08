import type { Enfoque, MotivoDeDescarte, RedDelTaller } from "./seleccion"

/** The weekly engine teaches pairs at half the weight of a Taller combination (Federico, 2026-12-08). */
export const PESO_DEL_MOTOR = 0.5
/** A preference (close or far, same pillar or not) needs this many combinations on each side; fewer is a guess. */
export const MINIMO_PARA_PREFERIR = 5

/** These discards say the pair was the problem; the rest (débil, no es mi tono, otro) say the angle was. */
const MOTIVOS_CONTRA_EL_PAR: ReadonlySet<MotivoDeDescarte> = new Set(["repetida", "muy_obvia"])

export interface OpcionRegistrada {
  enfoque: Enfoque
  reaccion: "guardada" | "descartada" | null
  motivo: MotivoDeDescarte | null
}

/** A Taller combination as the profile reads it: visible options only. */
export interface CombinacionRegistrada {
  id: string
  temas: readonly string[]
  propuestaPor: "coni" | "sugerencia"
  creadaEn: string
  opciones: readonly OpcionRegistrada[]
}

/** Mirrors `ideas_estado_check` (migration 20261003000400). */
export const ESTADOS_DE_IDEA = ["idea", "usada", "descartada", "archivada"] as const

/** A weekly engine idea with its theory's topics. */
export interface IdeaDelMotor {
  temas: readonly string[]
  estado: (typeof ESTADOS_DE_IDEA)[number]
  fijada: boolean
}

export interface Historial {
  combinaciones: readonly CombinacionRegistrada[]
  ideasDelMotor: readonly IdeaDelMotor[]
  /** Pairs of the suggestions she marked «No me interesa», one entry per discard. */
  sugerenciasDescartadas: readonly [string, string][]
  /** Closeness of every live pair, by `clave`, from `taller_pares`. */
  puentes: ReadonlyMap<string, number>
  /** Each topic's pillars as `red:slug`, layers left out. */
  pilaresDeTema: ReadonlyMap<string, ReadonlySet<string>>
}

export interface DatosDePar {
  /** Taller combinations of the pair. */
  veces: number
  positivo: number
  negativo: number
}

/** What the order of a round's options needs. */
export interface Aprendizaje {
  /** Save rate per angle, Taller only, for the angles with at least one counted reaction. */
  angulos: ReadonlyMap<Enfoque, number>
  /** Taller options with any reaction. */
  reaccionadas: number
}

export interface Perfil extends Aprendizaje {
  /** Combinations Coni proposed herself: the only count for the suggestions' threshold. */
  deConi: number
  pares: ReadonlyMap<string, DatosDePar>
  prefiereCercanos: boolean | null
  prefiereMismoPilar: boolean | null
  /** Performance per network: change 13 fills it. */
  rinde: Record<RedDelTaller, number | null>
}

export const clave = (a: string, b: string): string => (a < b ? `${a}|${b}` : `${b}|${a}`)

/** Code-unit order, as `clave` sorts: the same on every runtime, unlike `localeCompare`, which follows the locale. */
export const porCodigo = (x: string, y: string): number => (x < y ? -1 : x > y ? 1 : 0)

export function paresDe(temas: readonly string[]): [string, string][] {
  return temas.flatMap((a, i) => temas.slice(i + 1).map((b): [string, string] => [a, b]))
}

export function combinacionesDeConi(combinaciones: readonly CombinacionRegistrada[]): number {
  return combinaciones.filter((c) => c.propuestaPor === "coni").length
}

export function aprenderAngulos(combinaciones: readonly CombinacionRegistrada[]): Aprendizaje {
  const cuentas = new Map<Enfoque, { guardadas: number; total: number }>()
  let reaccionadas = 0
  for (const opcion of combinaciones.flatMap((c) => c.opciones)) {
    if (opcion.reaccion === null) continue
    reaccionadas += 1
    const guardada = opcion.reaccion === "guardada"
    if (!guardada && opcion.motivo !== null && MOTIVOS_CONTRA_EL_PAR.has(opcion.motivo)) continue
    const actual = cuentas.get(opcion.enfoque) ?? { guardadas: 0, total: 0 }
    cuentas.set(opcion.enfoque, { guardadas: actual.guardadas + Number(guardada), total: actual.total + 1 })
  }
  return {
    angulos: new Map([...cuentas].map(([enfoque, { guardadas, total }]) => [enfoque, guardadas / total])),
    reaccionadas,
  }
}

/** Every reaction refreshes the combination's screen: learning from that combination would move the cards. */
export function aprendizajeParaOrdenar(
  combinaciones: readonly CombinacionRegistrada[],
  combinacionId: string,
): Aprendizaje {
  return aprenderAngulos(combinaciones.filter((c) => c.id !== combinacionId))
}

function sumar(pares: Map<string, DatosDePar>, k: string, d: Partial<DatosDePar>): void {
  const actual = pares.get(k) ?? { veces: 0, positivo: 0, negativo: 0 }
  pares.set(k, {
    veces: actual.veces + (d.veces ?? 0),
    positivo: actual.positivo + (d.positivo ?? 0),
    negativo: actual.negativo + (d.negativo ?? 0),
  })
}

const media = (xs: readonly number[]): number => xs.reduce((s, x) => s + x, 0) / xs.length

function mediana(xs: readonly number[]): number | null {
  if (xs.length === 0) return null
  const orden = xs.toSorted((a, b) => a - b)
  const medio = Math.floor(orden.length / 2)
  const alto = orden[medio] ?? 0
  return orden.length % 2 === 1 ? alto : ((orden[medio - 1] ?? 0) + alto) / 2
}

/** Share of a combination's reacted options she saved; null when she reacted to none. */
function tasaDeGuardado(c: CombinacionRegistrada): number | null {
  const reaccionadas = c.opciones.filter((o) => o.reaccion !== null)
  if (reaccionadas.length === 0) return null
  return reaccionadas.filter((o) => o.reaccion === "guardada").length / reaccionadas.length
}

function prefiere(si: readonly number[], no: readonly number[]): boolean | null {
  if (si.length < MINIMO_PARA_PREFERIR || no.length < MINIMO_PARA_PREFERIR) return null
  const a = media(si)
  const b = media(no)
  return a === b ? null : a > b
}

/** Whether two topics share a pillar in some network; null when one has no pillar (no data, not «different»). */
function compartenPilar(a: string, b: string, pilaresDeTema: Historial["pilaresDeTema"]): boolean | null {
  const x = pilaresDeTema.get(a)
  const y = pilaresDeTema.get(b)
  if (!x || !y || x.size === 0 || y.size === 0) return null
  return [...x].some((p) => y.has(p))
}

export function aprender(h: Historial): Perfil {
  const pares = new Map<string, DatosDePar>()
  for (const c of h.combinaciones) {
    const guardadas = c.opciones.filter((o) => o.reaccion === "guardada").length
    const contra = c.opciones.filter(
      (o) => o.reaccion === "descartada" && o.motivo !== null && MOTIVOS_CONTRA_EL_PAR.has(o.motivo),
    ).length
    for (const [a, b] of paresDe(c.temas))
      sumar(pares, clave(a, b), { veces: 1, positivo: guardadas, negativo: contra })
  }
  for (const idea of h.ideasDelMotor) {
    const [a, b] = idea.temas
    if (idea.temas.length !== 2 || a === undefined || b === undefined) continue
    if (idea.estado === "descartada") sumar(pares, clave(a, b), { negativo: PESO_DEL_MOTOR })
    // Pinned counts only while still an idea: an archived one is neutral even if it stayed pinned (spec section 1).
    else if (idea.estado === "usada" || (idea.estado === "idea" && idea.fijada))
      sumar(pares, clave(a, b), { positivo: PESO_DEL_MOTOR })
  }
  for (const [a, b] of h.sugerenciasDescartadas) sumar(pares, clave(a, b), { negativo: 1 })

  // «Close» is relative to her catalogue: at least the median closeness of all live pairs (spec amendment 5).
  const umbral = mediana([...h.puentes.values()])
  const cerca: number[] = []
  const lejos: number[] = []
  const mismo: number[] = []
  const distinto: number[] = []
  for (const c of h.combinaciones) {
    const tasa = tasaDeGuardado(c)
    if (tasa === null) continue
    const parejas = paresDe(c.temas)
    const puentes = parejas.flatMap(([a, b]) => {
      const p = h.puentes.get(clave(a, b))
      return p === undefined ? [] : [p]
    })
    if (umbral !== null && puentes.length === parejas.length && puentes.length > 0) {
      ;(media(puentes) >= umbral ? cerca : lejos).push(tasa)
    }
    const compartidos = parejas.map(([a, b]) => compartenPilar(a, b, h.pilaresDeTema))
    if (compartidos.length > 0 && compartidos.every((x) => x !== null)) {
      ;(compartidos.some(Boolean) ? mismo : distinto).push(tasa)
    }
  }
  return {
    ...aprenderAngulos(h.combinaciones),
    deConi: combinacionesDeConi(h.combinaciones),
    pares,
    prefiereCercanos: prefiere(cerca, lejos),
    prefiereMismoPilar: prefiere(mismo, distinto),
    rinde: { instagram: null, linkedin: null },
  }
}

/**
 * Each topic's most combined partner in the Taller (`veces > 0` only, so «Combinas seguido» is literally true). Ties by
 * the pair's key, so the reasons are stable.
 */
export function habituales(perfil: Pick<Perfil, "pares">): Map<string, string> {
  const mapa = new Map<string, string>()
  const orden = [...perfil.pares]
    .filter(([, datos]) => datos.veces > 0)
    .sort(([ka, a], [kb, b]) => b.veces - a.veces || b.positivo - a.positivo || porCodigo(ka, kb))
  for (const [k] of orden) {
    const [a = "", b = ""] = k.split("|")
    if (!mapa.has(a)) mapa.set(a, b)
    if (!mapa.has(b)) mapa.set(b, a)
  }
  return mapa
}

/** Under this many reactions in the Taller, the options keep Claude's order. */
export const MINIMO_DE_REACCIONES_PARA_ORDENAR = 5
/** An angle she never reacted to sits in the middle. */
const SIN_DATOS = 0.5

/**
 * The visible options of a ready round, the angles she keeps first; ties keep Claude's order. Display only: the stored
 * `orden` does not change. `puntuar` is the seam for change 16's recipe per network.
 */
export function ordenarOpciones<T extends { enfoque: Enfoque }>(
  opciones: readonly T[],
  aprendizaje: Aprendizaje,
  puntuar: (opcion: T) => number = (o) => aprendizaje.angulos.get(o.enfoque) ?? SIN_DATOS,
): T[] {
  if (aprendizaje.reaccionadas < MINIMO_DE_REACCIONES_PARA_ORDENAR) return [...opciones]
  return opciones
    .map((opcion, i) => ({ opcion, i, puntaje: puntuar(opcion) }))
    .sort((x, y) => y.puntaje - x.puntaje || x.i - y.i)
    .map((x) => x.opcion)
}
