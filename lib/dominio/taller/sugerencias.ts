import { type ComunCrudo, redSugerida } from "./comun"
import { clave, habituales, type Perfil, porCodigo } from "./perfil"
import { NOMBRE_DE_RED, type RedDelTaller } from "./seleccion"

/** Coni's own combinations before the Taller suggests pairs (spec, «después de unas 10 combinaciones mías»). */
export const COMBINACIONES_PARA_SUGERIR = 10

/** The heading of the week's suggestions: the focus lands there when she dismisses a card. */
export const ID_DE_LAS_SUGERENCIAS = "taller-sugerencias"
/** Mirrors the check on `taller_sugerencias.razon` (migration 20261208000600). */
export const LARGO_MAXIMO_DE_RAZON = 300

export function textoDelUmbral(llevas: number): string {
  return `Cuando lleves ${COMBINACIONES_PARA_SUGERIR} combinaciones te sugiero pares. Llevas ${llevas}.`
}

const conMayuscula = (texto: string) => texto.charAt(0).toUpperCase() + texto.slice(1)

function recortar(texto: string): string {
  return texto.length <= LARGO_MAXIMO_DE_RAZON ? texto : `${texto.slice(0, LARGO_MAXIMO_DE_RAZON - 1)}…`
}

/**
 * Plain Spanish: her habit, the pair to try, what backs it. «Personas citadas», not «autoras»: the author's gender is
 * not stored (spec amendment 7). The network comes from the topics' pillars per network, never invented.
 */
export function razonDeSugerencia(e: {
  habitual: readonly [string, string] | null
  nuevo: readonly [string, string]
  autores: number
  red: RedDelTaller | null
  /** Change 13: the pair's network performs above her average. False until it exists. */
  rindeFuerte: boolean
}): string {
  const pregunta = `¿Probaste ${e.nuevo[0]} con ${e.nuevo[1]}?`
  const extra: string[] = []
  if (e.autores > 0) extra.push(`comparten ${e.autores} ${e.autores === 1 ? "persona citada" : "personas citadas"}`)
  if (e.red) extra.push(`en ${NOMBRE_DE_RED[e.red]} ${e.rindeFuerte ? "rinde fuerte" : "calzan bien"}`)
  const completa = [
    ...(e.habitual ? [`Combinas seguido ${e.habitual[0]} con ${e.habitual[1]}.`] : []),
    pregunta,
    ...(extra.length > 0 ? [`${conMayuscula(extra.join(" y "))}.`] : []),
  ].join(" ")
  return completa.length <= LARGO_MAXIMO_DE_RAZON ? completa : recortar(pregunta)
}

export function razonDeExploracion(a: string, b: string): string {
  const [x, y] = [a, b].toSorted((p, q) => p.localeCompare(q, "es"))
  return recortar(`Algo distinto a lo habitual: ${x} con ${y}.`)
}

export const SUGERENCIAS_POR_PUNTAJE = 3
/** Shared authors stop adding to the score at three. */
const AUTORES_PARA_EL_MAXIMO = 3

/** A row of `taller_pares` (migration 20261208000700). */
export interface ParPosible {
  a: string
  b: string
  puente: number
  autoresComunes: number
}

export interface TemaParaSugerir {
  nombre: string
  /** Pillars per network, layers out (change 15): where the reason's network comes from. */
  pilares: ComunCrudo["pilares"]
  /** Change 3 (`valorDeInteres`, -1 to 1): null until it exists. */
  interes: number | null
  /** Change 3's «territorio nuevo» mark: null until it exists. */
  territorioNuevo: boolean | null
}

/** What `guardar_sugerencias` stores; `temas` sorted. */
export interface Sugerencia {
  temas: [string, string]
  razon: string
  exploracion: boolean
  origen: "aprendizaje"
  puntaje: number
}

/**
 * The week's suggestions, free, from 10 of Coni's own combinations: 3 by score and 1 exploration, never a pair she
 * combined, discarded as a suggestion, or that her history marks as negative. Same data, same answer.
 */
export function sugerir(e: {
  perfil: Perfil
  pares: readonly ParPosible[]
  temas: ReadonlyMap<string, TemaParaSugerir>
  descartadas: ReadonlySet<string>
}): Sugerencia[] {
  const { perfil, temas } = e
  if (perfil.deConi < COMBINACIONES_PARA_SUGERIR) return []
  const habitual = habituales(perfil)
  const libres = e.pares.filter((p) => {
    const k = clave(p.a, p.b)
    const datos = perfil.pares.get(k)
    const usadoOMalo = datos !== undefined && (datos.veces > 0 || datos.negativo > datos.positivo)
    return temas.has(p.a) && temas.has(p.b) && !e.descartadas.has(k) && !usadoOMalo
  })

  const calcularPuntaje = (p: ParPosible): number => {
    const intereses = [temas.get(p.a)?.interes, temas.get(p.b)?.interes].filter(
      (x): x is number => typeof x === "number",
    )
    // A part without data does not invent an average: its weight is spread over the parts that have one.
    const partes: [number, number | null][] = [
      [0.4, intereses.length === 0 ? null : (intereses.reduce((s, x) => s + x, 0) / intereses.length + 1) / 2],
      [0.3, perfil.prefiereCercanos === null ? null : perfil.prefiereCercanos ? p.puente : 1 - p.puente],
      [0.2, Number(habitual.has(p.a) || habitual.has(p.b))],
      [0.1, Math.min(1, p.autoresComunes / AUTORES_PARA_EL_MAXIMO)],
    ]
    const con = partes.filter((x): x is [number, number] => x[1] !== null)
    return con.reduce((s, [peso, valor]) => s + peso * valor, 0) / con.reduce((s, [peso]) => s + peso, 0)
  }
  // Once per pair, not inside the comparators: a sort calls them O(n log n) times on up to ~1000 pairs.
  const puntajes = new Map(libres.map((p) => [clave(p.a, p.b), calcularPuntaje(p)]))
  const puntaje = (p: ParPosible): number => puntajes.get(clave(p.a, p.b)) ?? 0
  const desempate = (x: ParPosible, y: ParPosible) => porCodigo(clave(x.a, x.b), clave(y.a, y.b))
  const porPuntaje = (x: ParPosible, y: ParPosible) => puntaje(y) - puntaje(x) || desempate(x, y)
  const porDistancia = (x: ParPosible, y: ParPosible) => x.puente - y.puente || desempate(x, y)
  const nuevo = (p: ParPosible) => temas.get(p.a)?.territorioNuevo === true || temas.get(p.b)?.territorioNuevo === true

  // Exploration first, so the 3 by score never take its place (spec amendment 11).
  const exploracion =
    libres.filter(nuevo).toSorted(porPuntaje)[0] ??
    libres.filter((p) => !habitual.has(p.a) && !habitual.has(p.b)).toSorted(porDistancia)[0] ??
    libres.toSorted(porDistancia)[0]

  const nombre = (id: string) => temas.get(id)?.nombre ?? ""
  const crear = (p: ParPosible, esExploracion: boolean): Sugerencia => {
    const ancla = habitual.has(p.a) ? p.a : habitual.has(p.b) ? p.b : null
    const otro = ancla === p.a ? p.b : ancla === p.b ? p.a : p.b
    const red = redSugerida([...(temas.get(p.a)?.pilares ?? []), ...(temas.get(p.b)?.pilares ?? [])])
    return {
      temas: p.a < p.b ? [p.a, p.b] : [p.b, p.a],
      razon: esExploracion
        ? razonDeExploracion(nombre(p.a), nombre(p.b))
        : razonDeSugerencia({
            habitual: ancla ? [nombre(ancla), nombre(habitual.get(ancla) ?? "")] : null,
            nuevo: [nombre(ancla ?? p.a), nombre(otro)],
            autores: p.autoresComunes,
            red,
            // Change 13 fills `rinde`: above 1 means above her average. Null today, so «calzan bien».
            rindeFuerte: red !== null && (perfil.rinde[red] ?? 0) > 1,
          }),
      exploracion: esExploracion,
      origen: "aprendizaje",
      puntaje: puntaje(p),
    }
  }
  const elegidas = libres
    .filter((p) => p !== exploracion)
    .toSorted(porPuntaje)
    .slice(0, SUGERENCIAS_POR_PUNTAJE)
    .map((p) => crear(p, false))
  return exploracion ? [...elegidas, crear(exploracion, true)] : elegidas
}
