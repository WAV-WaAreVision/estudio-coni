import type { Adivinanza } from "@/lib/dominio/interes-adivinado"
import { NOMBRE_DE_RED, type Red } from "@/lib/dominio/pilares"

/** Change 3b: up to 5 questions a week about her interest (migration 20261218000200). */
export const RUTA_DE_PREGUNTAS = "/biblioteca/temas/preguntas"

/** pendiente; respondida (from this page); calificada (rated in Temas); no_esta (merged). */
export const ESTADOS_DE_PREGUNTA = ["pendiente", "respondida", "calificada", "no_esta"] as const
export type EstadoDePregunta = (typeof ESTADOS_DE_PREGUNTA)[number]

export interface PreguntaDeInteres {
  posicion: number
  temaId: string
  red: Red
  estado: EstadoDePregunta
  nombre: string
  /** Read only for a pending item; null when there is none. */
  adivinanza: Adivinanza | null
}

export const TEXTOS_DE_PREGUNTAS = {
  titulo: "Preguntas de la semana",
  respondida: "Respondida",
  calificada: "Ya la calificaste",
  noEsta: "Ya no está",
  listo: "Listo por esta semana. Las próximas llegan el lunes.",
  vacio: "Esta semana no tengo nada que preguntarte.",
  error: "No pude cargar las preguntas. Vuelve a intentarlo en un rato.",
} as const

export const preguntaDe = (p: { nombre: string; red: Red }) => `¿Te interesa ${p.nombre} en ${NOMBRE_DE_RED[p.red]}?`

export const pendientes = (items: readonly Pick<PreguntaDeInteres, "estado">[]) =>
  items.filter((i) => i.estado === "pendiente").length

/** «n de 5»: the done ones of the batch. */
export const progreso = (items: readonly Pick<PreguntaDeInteres, "estado">[]) =>
  `${items.length - pendientes(items)} de ${items.length}`

export const lineaDePreguntas = (n: number) =>
  n === 1 ? "Tengo 1 tema para preguntarte" : `Tengo ${n} temas para preguntarte`
