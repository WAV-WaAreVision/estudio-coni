import { z } from "zod"
import { vieneDeAviso } from "@/lib/avisos/tipos"

/** Where Coni was before this screen, kept per tab (sessionStorage) by RastroDeNavegacion. */
export interface Rastro {
  ruta: string
  /** The screen she came from inside the app; null when nothing in the app is behind this one. */
  anterior: string | null
}

export const CLAVE_DEL_RASTRO = "conidolly:rastro"
export const EVENTO_DEL_RASTRO = "conidolly:rastro"
export const TEXTOS_DE_VOLVER = { inicio: "Inicio", volver: "Volver" } as const

const ESQUEMA_DEL_RASTRO = z.object({ ruta: z.string(), anterior: z.string().nullable() })

/**
 * The trail on arriving at `ruta`. Nothing is behind the tab's first screen (`previa` null), a screen the browser's
 * back or forward button brought her to (what is behind that entry is unknown, and could be outside the app), or the
 * same screen again (React runs a mount effect twice in development).
 */
export function rastroAlLlegar(entrada: { ruta: string; previa: string | null; porHistorial: boolean }): Rastro {
  const nadaDetras = entrada.porHistorial || entrada.previa === entrada.ruta
  return { ruta: entrada.ruta, anterior: nadaDetras ? null : entrada.previa }
}

/** The trail as stored; null when there is none or it is not one this module wrote. */
export function leerRastro(texto: string | null): Rastro | null {
  if (texto === null) return null
  let datos: unknown
  try {
    datos = JSON.parse(texto)
  } catch (error) {
    // Not JSON: something else wrote the key. No trail, so «Volver» goes to Inicio.
    if (error instanceof SyntaxError) return null
    throw error
  }
  const leido = ESQUEMA_DEL_RASTRO.safeParse(datos)
  return leido.success ? leido.data : null
}

/**
 * «Volver» on the piece screens, Calendario and the ideas bank (change 28a): from a notice, Inicio; reached by
 * navigating inside the app, back to the screen before (returned); opened directly, Inicio (null).
 */
export function destinoDeVolver(entrada: { ruta: string; busqueda: string; rastro: Rastro | null }): string | null {
  if (vieneDeAviso(entrada.busqueda)) return null
  if (!entrada.rastro || entrada.rastro.ruta !== entrada.ruta) return null
  return entrada.rastro.anterior
}
