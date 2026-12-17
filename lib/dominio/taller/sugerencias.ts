import { type ComunCrudo, redSugerida } from "./comun"
import { clave, habituales, type Perfil, porCodigo } from "./perfil"
import { NOMBRE_DE_RED, REDES_DEL_TALLER, type RedDelTaller } from "./seleccion"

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

/** «a», «a y b», «a, b y c». */
const enumerar = (partes: readonly string[]): string =>
  partes.length <= 1 ? (partes[0] ?? "") : `${partes.slice(0, -1).join(", ")} y ${partes.at(-1)}`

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
  /** Change 3a: both topics rated «alto» in the pair's network. */
  losDosTeInteresan?: boolean
}): string {
  const pregunta = `¿Probaste ${e.nuevo[0]} con ${e.nuevo[1]}?`
  const extra: string[] = []
  if (e.autores > 0) extra.push(`comparten ${e.autores} ${e.autores === 1 ? "persona citada" : "personas citadas"}`)
  if (e.red) extra.push(`en ${NOMBRE_DE_RED[e.red]} ${e.rindeFuerte ? "rinde fuerte" : "calzan bien"}`)
  if (e.losDosTeInteresan) extra.push("los dos te interesan mucho")
  const completa = [
    ...(e.habitual ? [`Combinas seguido ${e.habitual[0]} con ${e.habitual[1]}.`] : []),
    pregunta,
    ...(extra.length > 0 ? [`${conMayuscula(enumerar(extra))}.`] : []),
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
/** Federico, 16-12-2026 (change 3a, decision 1): Coni asked for interest at 25 to 30%. */
export const PESOS_DE_SUGERENCIA = { interes: 0.3, cercania: 0.3, habito: 0.25, autores: 0.15 } as const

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
  /** Change 3a, per network (`valorDeInteres`, -1 to 1): null where she has not rated it. */
  interes: Record<RedDelTaller, number | null>
  /** Change 3b: true when any network marks it «territorio nuevo»; null when the guesses could not be read. */
  territorioNuevo: boolean | null
}

/** The mean interest of the pair's rated topics in `red`; null when neither is rated there. */
function interesEnRed(temas: readonly (TemaParaSugerir | undefined)[], red: RedDelTaller): number | null {
  const valores = temas.map((t) => t?.interes[red]).filter((x): x is number => typeof x === "number")
  return valores.length === 0 ? null : valores.reduce((s, x) => s + x, 0) / valores.length
}

/** The pair's interest in its suggested network; with none (a tie), the higher of the two networks. */
export function interesDelPar(
  temas: readonly (TemaParaSugerir | undefined)[],
  red: RedDelTaller | null,
): number | null {
  if (red) return interesEnRed(temas, red)
  const porRed = REDES_DEL_TALLER.map((r) => interesEnRed(temas, r)).filter((x): x is number => x !== null)
  return porRed.length === 0 ? null : Math.max(...porRed)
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

  // Once per pair: the score and the reason use the same network.
  const redes = new Map(
    libres.map((p) => [
      clave(p.a, p.b),
      redSugerida([...(temas.get(p.a)?.pilares ?? []), ...(temas.get(p.b)?.pilares ?? [])]),
    ]),
  )
  const redDe = (p: ParPosible): RedDelTaller | null => redes.get(clave(p.a, p.b)) ?? null
  const calcularPuntaje = (p: ParPosible): number => {
    const interes = interesDelPar([temas.get(p.a), temas.get(p.b)], redDe(p))
    // A part without data does not invent an average: its weight is spread over the parts that have one.
    const partes: [number, number | null][] = [
      [PESOS_DE_SUGERENCIA.interes, interes === null ? null : (interes + 1) / 2],
      [
        PESOS_DE_SUGERENCIA.cercania,
        perfil.prefiereCercanos === null ? null : perfil.prefiereCercanos ? p.puente : 1 - p.puente,
      ],
      [PESOS_DE_SUGERENCIA.habito, Number(habitual.has(p.a) || habitual.has(p.b))],
      [PESOS_DE_SUGERENCIA.autores, Math.min(1, p.autoresComunes / AUTORES_PARA_EL_MAXIMO)],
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
    const red = redDe(p)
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
            losDosTeInteresan: red !== null && temas.get(p.a)?.interes[red] === 1 && temas.get(p.b)?.interes[red] === 1,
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
