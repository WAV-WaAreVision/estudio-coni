import type { Adivinanza } from "@/lib/dominio/interes-adivinado"
import { haceMeses, mesesDesde } from "@/lib/dominio/interes-con-peso"
import { NOMBRE_DE_RED, type Red } from "@/lib/dominio/pilares"

/** Change 3b: up to 5 questions a week about her interest (migration 20261218000200). */
export const RUTA_DE_PREGUNTAS = "/biblioteca/temas/preguntas"

/** adivinanza (3b) or se_apaga (3c: a fading «alto»). */
export const TIPOS_DE_PREGUNTA = ["adivinanza", "se_apaga"] as const
export type TipoDePregunta = (typeof TIPOS_DE_PREGUNTA)[number]

/** pendiente; respondida (from this page); calificada (rated or renewed elsewhere); anclada (3c); no_esta (merged). */
export const ESTADOS_DE_PREGUNTA = ["pendiente", "respondida", "calificada", "anclada", "no_esta"] as const
export type EstadoDePregunta = (typeof ESTADOS_DE_PREGUNTA)[number]

export interface PreguntaDeInteres {
  posicion: number
  temaId: string
  red: Red
  tipo: TipoDePregunta
  estado: EstadoDePregunta
  nombre: string
  /** Read only for a pending adivinanza; null otherwise. */
  adivinanza: Adivinanza | null
  /** A se_apaga item's renewal; null for an adivinanza. */
  renovadoEn: string | null
}

export const TEXTOS_DE_PREGUNTAS = {
  titulo: "Preguntas de la semana",
  respondida: "Respondida",
  calificada: "Ya la calificaste",
  noEsta: "Ya no está",
  anclada: "Anclado",
  siSigue: "Sí, me sigue interesando",
  yaNoTanto: "Ya no tanto",
  yaNo: "Ya no",
  listo: "Listo por esta semana. Las próximas llegan el lunes.",
  vacio: "Esta semana no tengo nada que preguntarte.",
  error: "No pude cargar las preguntas. Vuelve a intentarlo en un rato.",
} as const

export const preguntaDe = (p: { nombre: string; red: Red }) => `¿Te interesa ${p.nombre} en ${NOMBRE_DE_RED[p.red]}?`

/** Change 3c: the question of a fading «alto». */
export const preguntaQueSeApaga = (p: { nombre: string; red: Red }) =>
  `¿Te sigue interesando ${p.nombre} en ${NOMBRE_DE_RED[p.red]}?`

export const lineaDeConfirmar = (renovadoEn: string, ahora: number) =>
  `Lo calificaste alto ${haceMeses(mesesDesde(renovadoEn, ahora))}.`

export const pendientes = (items: readonly Pick<PreguntaDeInteres, "estado">[]) =>
  items.filter((i) => i.estado === "pendiente").length

/** «n de 5»: the done ones of the batch. */
export const progreso = (items: readonly Pick<PreguntaDeInteres, "estado">[]) =>
  `${items.length - pendientes(items)} de ${items.length}`

export const lineaDePreguntas = (n: number) =>
  n === 1 ? "Tengo 1 tema para preguntarte" : `Tengo ${n} temas para preguntarte`
