import { z } from "zod"
import { vieneDeAviso } from "@/lib/avisos/tipos"

/** Where Coni was before this screen, kept per tab (sessionStorage) by RastroDeNavegacion. */
export interface Rastro {
  /** The screen's path, without the query. */
  ruta: string
  /** The address (path and query) she came from inside the app; null when nothing in the app is behind this one. */
  anterior: string | null
}

export const CLAVE_DEL_RASTRO = "conidolly:rastro"
export const EVENTO_DEL_RASTRO = "conidolly:rastro"
export const TEXTOS_DE_VOLVER = { inicio: "Inicio", volver: "Volver" } as const

const ESQUEMA_DEL_RASTRO = z.object({ ruta: z.string(), anterior: z.string().nullable() })

/** Where Coni was before arriving: the screen's trail and its full address (path and query). */
export interface Previo {
  rastro: Rastro
  direccion: string
}

// A piece has two screens, /guion/<id> and /video/<id>, and the app moves between them with a redirect or a replace
// (the carousel, a signed script, the auto refresh): the history entry is replaced, not added.
const PANTALLA_DE_PIEZA = /^\/(?:guion|video)\/([^/]+)$/

function mismaPantalla(una: string, otra: string): boolean {
  if (una === otra) return true
  const pieza = PANTALLA_DE_PIEZA.exec(una)?.[1]
  return pieza !== undefined && PANTALLA_DE_PIEZA.exec(otra)?.[1] === pieza
}

/**
 * The trail on arriving at `ruta` (a path). Nothing is behind the tab's first screen (`previo` null) or a screen the
 * browser's back or forward button brought her to (what is behind that entry is unknown, and could be outside the
 * app). The same screen again (React runs a mount effect twice in development) or the other screen of the same piece
 * keeps what was behind: the entry was replaced, so going back still lands there. Any other screen is behind this one,
 * with its query, so a new tab opens it as she left it.
 */
export function rastroAlLlegar(entrada: { ruta: string; previo: Previo | null; porHistorial: boolean }): Rastro {
  const { ruta, previo, porHistorial } = entrada
  if (porHistorial || previo === null) return { ruta, anterior: null }
  if (mismaPantalla(previo.rastro.ruta, ruta)) return { ruta, anterior: previo.rastro.anterior }
  return { ruta, anterior: previo.direccion }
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
