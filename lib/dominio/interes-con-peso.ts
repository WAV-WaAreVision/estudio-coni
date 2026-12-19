import { type NivelDeInteres, NOMBRE_DE_NIVEL } from "./interes"
import { NOMBRE_DE_RED, type Red } from "./pilares"

/** Change 3c: a rating's current strength (`interes_con_peso`, migration 20261219000150). */
export interface Peso {
  nivel: NivelDeInteres
  /** 1 when anchored; else half for every rhythm since `renovadoEn`. */
  peso: number
  /** The level's value (alto 1, medio 0, bajo -1) times `peso`: what the Taller and «Qué subir después» use. */
  valor: number
  anclado: boolean
  renovadoEn: string
  seApaga: boolean
}
/** A topic's weights; a network without a current rating is absent. */
export type PesosDeTema = Partial<Record<Red, Peso>>

/** Decision 2: one rhythm per network, in months; 3 until she changes it. */
export const RITMOS_DE_INTERES = [1, 3, 6, 12] as const
export type RitmoDeInteres = (typeof RITMOS_DE_INTERES)[number]
export const RITMO_POR_DEFECTO: RitmoDeInteres = 3
export const esRitmoDeInteres = (valor: unknown): valor is RitmoDeInteres =>
  RITMOS_DE_INTERES.some((ritmo) => ritmo === valor)
export const nombreDeRitmo = (meses: RitmoDeInteres): string => (meses === 1 ? "1 mes" : `${meses} meses`)
export const AYUDA_DEL_RITMO =
  "En ese tiempo una calificación pierde la mitad de su fuerza si no la usas. Combinar el tema en el Taller la renueva. Los temas anclados no se apagan."

/** Decision 3: up to 10 anchors per network. */
export const MAXIMO_DE_ANCLAS = 10

// The formula's month: 30 days. A calendar month would say «hace 0 meses» of a topic that already fades at rhythm 1.
const MS_POR_MES = 30 * 24 * 60 * 60 * 1000

export const mesesDesde = (renovadoEn: string, ahora: number): number =>
  Math.max(1, Math.floor((ahora - Date.parse(renovadoEn)) / MS_POR_MES))

export const haceMeses = (meses: number): string => (meses === 1 ? "hace 1 mes" : `hace ${meses} meses`)

export const lineaDeSeApaga = (renovadoEn: string, ahora: number): string =>
  `Se está apagando: lo calificaste ${haceMeses(mesesDesde(renovadoEn, ahora))}`

export const limiteDeAnclas = (red: Red): string =>
  `Ya tienes ${MAXIMO_DE_ANCLAS} temas anclados en ${NOMBRE_DE_RED[red]}. Suelta uno para anclar otro.`

export const TEXTOS_DE_ANCLA = {
  anclar: "Anclar",
  soltar: "Soltar",
  anclado: "Anclado",
  seApaga: "Se apaga",
  sinCalificar: "Califica el tema antes de anclarlo.",
  noPude: "No pude guardar el cambio. Vuelve a intentarlo.",
  yaNoEsAlto: "Ese tema ya no está en alto. Recarga la página.",
} as const

/** The short mark of the phone card and the desktop table. */
export function marcaDePeso(peso: Peso | null | undefined): string | null {
  if (!peso) return null
  if (peso.anclado) return TEXTOS_DE_ANCLA.anclado
  return peso.seApaga ? TEXTOS_DE_ANCLA.seApaga : null
}

export function anclasEn(pesos: ReadonlyMap<string, PesosDeTema>, red: Red): number {
  let n = 0
  for (const porRed of pesos.values()) if (porRed[red]?.anclado) n += 1
  return n
}

/** «Qué subir después»: «Alto en LinkedIn». */
export const marcaDeInteres = (m: { nivel: NivelDeInteres; red: Red }): string =>
  `${NOMBRE_DE_NIVEL[m.nivel]} en ${NOMBRE_DE_RED[m.red]}`
