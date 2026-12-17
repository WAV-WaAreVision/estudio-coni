import { diaLocal } from "./fechas"
import { NOMBRE_DE_RED, type Red } from "./pilares"

/** Change 3a: what Coni can mark on a topic per network. */
export const NIVELES_DE_INTERES = ["alto", "medio", "bajo"] as const
export type NivelDeInteres = (typeof NIVELES_DE_INTERES)[number]
/** What `calificar_tema` stores: «sin» removes a rating and keeps the story. */
export const NIVELES_GUARDADOS = ["alto", "medio", "bajo", "sin"] as const
export type NivelGuardado = (typeof NIVELES_GUARDADOS)[number]
/** «Más filtros» › Interés: the three levels, the topics with none and (3b) the ones in new territory. */
export const FILTROS_DE_INTERES = [...NIVELES_GUARDADOS, "nuevo"] as const
export type FiltroDeInteres = (typeof FILTROS_DE_INTERES)[number]

/** The order of the topic page's rows (spec: «Instagram», «LinkedIn»). */
export const REDES_DEL_INTERES: readonly Red[] = ["instagram", "linkedin"]

export const NOMBRE_DE_NIVEL: Record<NivelDeInteres, string> = { alto: "Alto", medio: "Medio", bajo: "Bajo" }
export const NOMBRE_DE_FILTRO: Record<FiltroDeInteres, string> = {
  ...NOMBRE_DE_NIVEL,
  sin: "Sin calificar",
  nuevo: "Territorio nuevo",
}

export const QUITASTE_TU_CALIFICACION = "Quitaste tu calificación."
export const NO_PUDE_GUARDAR_LA_CALIFICACION = "No pude guardar tu calificación. Vuelve a intentarlo."
export const TEMA_NO_DISPONIBLE = "Ese tema ya no está. Recarga la página."

export interface Calificacion {
  nivel: NivelDeInteres
  creadaEn: string
}
/** A topic's current ratings; a network without one is absent. */
export type InteresDeTema = Partial<Record<Red, Calificacion>>

const VALOR: Record<NivelDeInteres, number> = { alto: 1, medio: 0, bajo: -1 }

/** The Taller's scale, -1 to 1. */
export const valorDeInteres = (nivel: NivelDeInteres): number => VALOR[nivel]

export const esNivelDeInteres = (valor: unknown): valor is NivelDeInteres =>
  NIVELES_DE_INTERES.some((nivel) => nivel === valor)

/** Tapping the marked level takes the rating away. */
export const siguienteNivel = (actual: NivelDeInteres | null, tocado: NivelDeInteres): NivelGuardado =>
  actual === tocado ? "sin" : tocado

export function lineaDeCalificacion(creadaEn: string | null, zona: string): string {
  if (creadaEn === null) return "Sin calificar"
  const [, mes, dia] = diaLocal(Date.parse(creadaEn), zona).split("-")
  return `Lo calificaste el ${dia}-${mes}`
}

export const etiquetaDeInteres = (red: Red): string => `Interés en ${NOMBRE_DE_RED[red]}`

export const anuncioDeInteres = (red: Red, nivel: NivelDeInteres | null): string =>
  `${etiquetaDeInteres(red)}: ${nivel === null ? "sin calificar" : NOMBRE_DE_NIVEL[nivel].toLowerCase()}`

/** Each rated topic's level in `red`. */
export function nivelesEnRed(interes: ReadonlyMap<string, InteresDeTema>, red: Red): Map<string, NivelDeInteres> {
  const niveles = new Map<string, NivelDeInteres>()
  for (const [temaId, porRed] of interes) {
    const calificacion = porRed[red]
    if (calificacion) niveles.set(temaId, calificacion.nivel)
  }
  return niveles
}

/** How many of `temas` each «Interés» option would leave; `nuevos` are the topics in new territory (3b). */
export function contarInteres(
  temas: readonly { id: string }[],
  niveles: ReadonlyMap<string, NivelDeInteres>,
  nuevos: ReadonlySet<string> = new Set(),
): Record<FiltroDeInteres, number> {
  const cuentas: Record<FiltroDeInteres, number> = { alto: 0, medio: 0, bajo: 0, sin: 0, nuevo: 0 }
  for (const tema of temas) {
    cuentas[niveles.get(tema.id) ?? "sin"] += 1
    // New territory is a subset of the unrated, so «nuevo» and «sin» overlap on purpose.
    if (nuevos.has(tema.id)) cuentas.nuevo += 1
  }
  return cuentas
}
