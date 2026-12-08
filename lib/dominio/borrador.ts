import { z } from "zod"

/** How long a draft waits for her (spec 28d): after that the hook sweeps it. */
export const VIGENCIA_DEL_BORRADOR_MS = 7 * 24 * 3_600_000
/** The pause after the last change before writing: writing on every key would slow a long script. */
export const ESPERA_DEL_BORRADOR_MS = 1_000
export const PREFIJO_DEL_BORRADOR = "borrador:"

export interface Borrador {
  texto: string
  /** Epoch ms of the last write. */
  en: number
  /** The saved text when she started this draft. */
  base: string
}

export interface BorradorVigente {
  texto: string
  /** The saved text changed after she started: another device, or a new version by Claude. */
  desactualizado: boolean
}

const ESQUEMA_DEL_BORRADOR = z.object({ texto: z.string(), en: z.number(), base: z.string() })

export function claveDeBorrador(campo: string, id: string): string {
  return `${PREFIJO_DEL_BORRADOR}${campo}:${id}`
}

/** Trailing spaces and line breaks do not make another text. */
export function mismoTexto(uno: string, otro: string): boolean {
  return uno.trimEnd() === otro.trimEnd()
}

export function leerBorrador(crudo: string | null): Borrador | null {
  if (crudo === null) return null
  let dato: unknown
  try {
    dato = JSON.parse(crudo)
  } catch (error) {
    // A value cut by a full quota, or written by something else under the prefix, is simply no draft.
    if (error instanceof SyntaxError) return null
    throw error
  }
  const leido = ESQUEMA_DEL_BORRADOR.safeParse(dato)
  return leido.success ? leido.data : null
}

export function borradorVencido(borrador: Borrador, ahora: number): boolean {
  return ahora - borrador.en > VIGENCIA_DEL_BORRADOR_MS
}

/** What the notice offers, or null when there is nothing worth offering. */
export function borradorVigente(borrador: Borrador | null, guardado: string, ahora: number): BorradorVigente | null {
  if (borrador === null || borradorVencido(borrador, ahora) || mismoTexto(borrador.texto, guardado)) return null
  return { texto: borrador.texto, desactualizado: !mismoTexto(borrador.base, guardado) }
}
