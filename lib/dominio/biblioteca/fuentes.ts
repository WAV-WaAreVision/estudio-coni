import { normalizar } from "./autores"

/** The event a material comes from (change 5b-1): a symposium, congress, talk, course or panel. */
export interface FuenteDeLista {
  id: string
  nombre: string
  anio: number | null
  organizador: string | null
  enlace: string | null
}

/** What she writes in «Evento nuevo» or «Editar evento»: empty optional fields are empty text. */
export interface FuenteEscrita {
  nombre: string
  anio: number | null
  organizador: string
  enlace: string
}

export const LARGO_DE_NOMBRE_DE_FUENTE = 160
export const LARGO_DE_ORGANIZADOR = 160
export const LARGO_DE_ENLACE = 500
export const ANIO_MINIMO = 1900
export const ANIO_MAXIMO = 2100

export const FUENTE_VACIA = "Escribe el nombre del evento."
export const FUENTE_REPETIDA = "Ya existe otro evento con ese nombre."
export const ENLACE_INVALIDO = "El enlace tiene que empezar con http:// o https://."
export const ANIO_FUERA_DE_RANGO = `El año tiene que estar entre ${ANIO_MINIMO} y ${ANIO_MAXIMO}.`
export const FUENTE_INEXISTENTE = "Ese evento ya no existe. Elígelo de nuevo."
export const MATERIAL_INEXISTENTE = "Ese material ya no está."

/** The first problem of an event, in her words; null when it can be saved. The database checks the same rules. */
export function validarFuente(fuente: FuenteEscrita): string | null {
  if (fuente.nombre.trim() === "") return FUENTE_VACIA
  if (fuente.anio !== null && (fuente.anio < ANIO_MINIMO || fuente.anio > ANIO_MAXIMO)) return ANIO_FUERA_DE_RANGO
  const enlace = fuente.enlace.trim()
  if (enlace !== "" && !/^https?:\/\//.test(enlace)) return ENLACE_INVALIDO
  return null
}

/** The year field: empty is no year, digits are a year, anything else is undefined (not a year). */
export function anioDeTexto(texto: string): number | null | undefined {
  const limpio = texto.trim()
  if (limpio === "") return null
  return /^\d+$/.test(limpio) ? Number(limpio) : undefined
}

/** The events whose name contains what was typed, ignoring case and accents; all of them with nothing typed. */
export function buscarFuentes<T extends FuenteDeLista>(fuentes: T[], texto: string): T[] {
  const buscado = normalizar(texto)
  if (buscado === "") return fuentes
  return fuentes.filter((fuente) => normalizar(fuente.nombre).includes(buscado))
}

/** «Simposio de Salud Digital (2025)», or only the name when the event has no year. */
export function etiquetaDeFuente(fuente: FuenteDeLista): string {
  return fuente.anio === null ? fuente.nombre : `${fuente.nombre} (${fuente.anio})`
}
