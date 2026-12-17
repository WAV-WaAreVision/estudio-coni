import { z } from "zod"
import { FILTROS_DE_INTERES, type FiltroDeInteres, type NivelDeInteres } from "@/lib/dominio/interes"
import { esRed, type PilarDeRed, type Red } from "@/lib/dominio/pilares"
import { RUTA_DE_TEMAS } from "./filtros-de-temas"
import type { TemaResumido } from "./temas"

/** Without `?red` and with nothing stored, Temas opens on LinkedIn (spec 2026-11-04, part 15b, section 2). */
export const RED_POR_DEFECTO: Red = "linkedin"

/**
 * Coni's row (spec 15b): always a network, maybe a pillar or layer of it, and three switches. Every value lives in the
 * address. A switch is present only when on, so two equal choices are equal objects.
 */
export interface FiltrosDeTemas {
  red: Red
  /** A pillar or layer of `red`. */
  pilar?: string
  /** Nothing out on `red` yet. Excludes `tratados`. */
  sinTratar?: true
  /** At least one piece out on `red` («Ya los traté»). Excludes `sinTratar`. */
  tratados?: true
  /** Backed by one author («Un solo autor»); combines with everything. */
  unAutor?: true
  /** Change 3a: her interest in `red` («sin» is unrated). Combines with everything. */
  interes?: FiltroDeInteres
  /** Not a filter: the Taller's mode (change 21a), boxes to mark topics. Every filter link keeps it. */
  combinar?: true
}

export interface ContextoDeTemas {
  /** Every network's pillars and layers, as `listarPilaresDeTemas` gives them. */
  pilares: readonly PilarDeRed[]
  /** `ajustes.ultima_red`. */
  ultimaRed: Red | null
}

/** How many topics of the network and pillar each switch would leave. */
export interface ConteosDeTemas {
  sinTratar: number
  tratados: number
  unAutor: number
}

type Params = Record<string, string | string[] | undefined>

interface Interruptores {
  sinTratar: boolean
  tratados: boolean
  unAutor: boolean
  combinar: boolean
  interes: FiltroDeInteres | undefined
}

const ENCENDIDO = "1"

const primero = (valor: string | string[] | undefined) => (Array.isArray(valor) ? valor[0] : valor)?.trim()

function armar(
  red: Red,
  pilar: string | undefined,
  { sinTratar, tratados, unAutor, combinar, interes }: Interruptores,
): FiltrosDeTemas {
  const filtros: FiltrosDeTemas = { red }
  if (pilar) filtros.pilar = pilar
  if (sinTratar) filtros.sinTratar = true
  if (tratados) filtros.tratados = true
  if (unAutor) filtros.unAutor = true
  if (interes) filtros.interes = interes
  if (combinar) filtros.combinar = true
  return filtros
}

const interruptores = (filtros: FiltrosDeTemas): Interruptores => ({
  sinTratar: filtros.sinTratar === true,
  tratados: filtros.tratados === true,
  unAutor: filtros.unAutor === true,
  combinar: filtros.combinar === true,
  interes: filtros.interes,
})

/** The row from the address; an invalid value reads as absent, never as an error. */
export function leerFiltrosDeTemas(params: Params, { pilares, ultimaRed }: ContextoDeTemas): FiltrosDeTemas {
  const pedida = primero(params.red)
  const id = z.uuid().safeParse(primero(params.pilar))
  const pilar = id.success ? pilares.find((candidato) => candidato.id === id.data) : undefined
  // 15a's addresses carried `?pilar=` alone: the pillar says its network.
  const red = esRed(pedida) ? pedida : (pilar?.red ?? ultimaRed ?? RED_POR_DEFECTO)
  // Batch 3's addresses (`?cobertura=`) read as the switch they named.
  const cobertura = primero(params.cobertura)
  const encendido = (clave: "sin-tratar" | "tratados" | "un-autor" | "combinar") =>
    primero(params[clave]) === ENCENDIDO || cobertura === clave
  const sinTratar = encendido("sin-tratar")
  const tratados = encendido("tratados")
  const interes = FILTROS_DE_INTERES.find((nivel) => nivel === primero(params.interes))
  // The two exclude each other: an address with both is contradictory and reads as neither.
  return armar(red, pilar?.red === red ? pilar.id : undefined, {
    sinTratar: sinTratar && !tratados,
    tratados: tratados && !sinTratar,
    unAutor: encendido("un-autor"),
    interes,
    combinar: encendido("combinar"),
  })
}

/** A network alone is where she is, not a filter: the empty list says so only when something narrows it. */
export function hayFiltrosDeTemas(filtros: FiltrosDeTemas): boolean {
  return Boolean(filtros.pilar || filtros.sinTratar || filtros.tratados || filtros.unAutor || filtros.interes)
}

/** Temas with these filters (and the side panel open on `seleccion`): linkable, Back undoes it. */
export function hrefDeTemas(filtros: FiltrosDeTemas, seleccion: string | null = null): string {
  const params = new URLSearchParams({ red: filtros.red })
  if (filtros.pilar) params.set("pilar", filtros.pilar)
  if (filtros.sinTratar) params.set("sin-tratar", ENCENDIDO)
  if (filtros.tratados) params.set("tratados", ENCENDIDO)
  if (filtros.unAutor) params.set("un-autor", ENCENDIDO)
  if (filtros.interes) params.set("interes", filtros.interes)
  if (filtros.combinar) params.set("combinar", ENCENDIDO)
  if (seleccion) params.set("t", seleccion)
  return `${RUTA_DE_TEMAS}?${params}`
}

export function alternarSinTratar(filtros: FiltrosDeTemas): FiltrosDeTemas {
  return armar(filtros.red, filtros.pilar, {
    ...interruptores(filtros),
    sinTratar: !filtros.sinTratar,
    tratados: false,
  })
}

export function alternarTratados(filtros: FiltrosDeTemas): FiltrosDeTemas {
  return armar(filtros.red, filtros.pilar, {
    ...interruptores(filtros),
    tratados: !filtros.tratados,
    sinTratar: false,
  })
}

export function alternarUnAutor(filtros: FiltrosDeTemas): FiltrosDeTemas {
  return armar(filtros.red, filtros.pilar, { ...interruptores(filtros), unAutor: !filtros.unAutor })
}

export function alternarCombinar(filtros: FiltrosDeTemas): FiltrosDeTemas {
  return armar(filtros.red, filtros.pilar, { ...interruptores(filtros), combinar: !filtros.combinar })
}

/** One «Interés» option: the chosen one again takes it out. */
export function conInteres(filtros: FiltrosDeTemas, interes: FiltroDeInteres): FiltrosDeTemas {
  return armar(filtros.red, filtros.pilar, {
    ...interruptores(filtros),
    interes: filtros.interes === interes ? undefined : interes,
  })
}

/** Another network closes this one's pillars; the chosen one again goes back to «Todos los pilares». */
export function conRed(filtros: FiltrosDeTemas, red: Red): FiltrosDeTemas {
  return armar(red, undefined, interruptores(filtros))
}

/** A pillar or layer of the chosen network; undefined is «Todos los pilares». */
export function conPilar(filtros: FiltrosDeTemas, pilar: string | undefined): FiltrosDeTemas {
  return armar(filtros.red, pilar, interruptores(filtros))
}

/**
 * The switches over the topics already read for the network and pillar; `niveles` is her interest in that network and
 * `nuevos` the topics its guesses mark as new territory (3b).
 */
export function filtrarTemas(
  temas: readonly TemaResumido[],
  filtros: FiltrosDeTemas,
  niveles: ReadonlyMap<string, NivelDeInteres>,
  nuevos: ReadonlySet<string> = new Set(),
): TemaResumido[] {
  return temas.filter(
    (tema) =>
      (!filtros.sinTratar || !tema.tratado) &&
      (!filtros.tratados || tema.tratado) &&
      (!filtros.unAutor || tema.autores === 1) &&
      (!filtros.interes ||
        (filtros.interes === "nuevo" ? nuevos.has(tema.id) : (niveles.get(tema.id) ?? "sin") === filtros.interes)),
  )
}

export function contarFiltros(temas: readonly TemaResumido[]): ConteosDeTemas {
  return {
    sinTratar: temas.filter((tema) => !tema.tratado).length,
    tratados: temas.filter((tema) => tema.tratado).length,
    unAutor: temas.filter((tema) => tema.autores === 1).length,
  }
}
