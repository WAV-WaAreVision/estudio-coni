import { type NivelDeInteres, NOMBRE_DE_NIVEL } from "./interes"
import { NOMBRE_DE_RED, type Red } from "./pilares"

/** Change 3b: `adivinar_interes`'s reasons for an unrated topic (migration 20261218000100). */
export const MOTIVOS_DE_ADIVINANZA = [
  "sin_centroide",
  "pocos_calificados",
  "territorio_nuevo",
  "sin_adivinar",
  "adivinado",
] as const
export type MotivoDeAdivinanza = (typeof MOTIVOS_DE_ADIVINANZA)[number]

export interface Adivinanza {
  nivel: NivelDeInteres | null
  territorioNuevo: boolean
  seguridad: number | null
  vecinos: string[]
  motivo: MotivoDeAdivinanza
}
/** A topic's guesses; a network she rated (or with no row) is absent. */
export type AdivinanzasDeTema = Partial<Record<Red, Adivinanza>>

/** Decision 1 (Federico, 17-12-2026): no guess in a network until she rated this many topics there. */
export const MINIMO_CALIFICADOS = 10
/** «Acerté» shows from this many guessed ratings in the month. */
export const MINIMO_PARA_ACIERTOS = 5
/** A guess counts at half the weight of her rating in the Taller (kit, point 5). */
export const FACTOR_ADIVINADO = 0.5

const juntar = (nombres: readonly string[]) => nombres.join(" y ")

/** The line under the buttons; `completa` adds «Sin adivinar», which only the panel and the topic page show. */
export function lineaDeAdivinanza(a: Adivinanza, red: Red, opciones: { completa?: boolean } = {}): string | null {
  if (a.motivo === "adivinado" && a.nivel) {
    return `Probablemente ${NOMBRE_DE_NIVEL[a.nivel].toLowerCase()} · se parece a ${juntar(a.vecinos)}`
  }
  if (a.motivo === "territorio_nuevo") return `No se parece a nada que hayas calificado en ${NOMBRE_DE_RED[red]}`
  if (a.motivo === "sin_adivinar" && opciones.completa) return "Sin adivinar: tus temas parecidos no coinciden"
  return null
}

export function lineaDePocosCalificados(red: Red, llevas: number): string | null {
  if (llevas >= MINIMO_CALIFICADOS) return null
  return `Califica unos ${MINIMO_CALIFICADOS} temas de ${NOMBRE_DE_RED[red]} y empiezo a adivinar (llevas ${llevas}).`
}

export function lineaDeAciertos(red: Red, a: { aciertos: number; total: number }): string | null {
  if (a.total < MINIMO_PARA_ACIERTOS) return null
  return `Este mes acerté ${a.aciertos} de ${a.total} en ${NOMBRE_DE_RED[red]}`
}

export const SIN_ACIERTOS_AUN = "Aún no tengo cómo medir mis aciertos este mes."
export const TERRITORIO_NUEVO = "Territorio nuevo"
