import type { Resultado } from "@/lib/acciones/resultado"

/**
 * A signature whose request got no answer (change 28b). Retries after the first try; each waits twice the one before.
 * Only a thrown error is retried: the request never got an answer. A `Resultado` is an answer, even `{ ok: false }`,
 * and goes back at once. The server answers a repeat of the same signature as signed, so a retry never signs twice.
 */
export const INTENTOS_DE_FIRMA = 3

/** 1, 2 and 4 seconds before the first, second and third retry. */
export const esperaDelReintento = (reintento: number): number => 1000 * 2 ** (reintento - 1)

export const textoDeReintento = (reintento: number): string =>
  `Reintentando solo · ${reintento} de ${INTENTOS_DE_FIRMA}`

export const TEXTO_FIRMA_CAIDA = "No se pudo guardar tu firma. Todavía no se publicó nada y tu texto está intacto."
export const TEXTO_REINTENTAR_AHORA = "Reintentar ahora"
export const TEXTO_VOLVER_A_LA_PIEZA = "Volver a la pieza"

/** `cancelada`: the screen went away (its signal aborted), so nothing is tried again and nothing is shown. */
export type SalidaDeFirma<T extends object> =
  | { tipo: "respuesta"; resultado: Resultado<T> }
  | { tipo: "caida" }
  | { tipo: "cancelada" }

export async function firmarConReintento<T extends object>(
  firmar: () => Promise<Resultado<T>>,
  avisar: (reintento: number) => void,
  esperar: (ms: number) => Promise<void>,
  senal?: AbortSignal,
): Promise<SalidaDeFirma<T>> {
  for (let reintento = 0; ; reintento += 1) {
    if (senal?.aborted) return { tipo: "cancelada" }
    try {
      return { tipo: "respuesta", resultado: await firmar() }
    } catch (error) {
      if (reintento === INTENTOS_DE_FIRMA) {
        // Handled: the screen shows the dropped block. Logged so the browser console says why.
        console.error("La firma no llegó al servidor", error)
        return { tipo: "caida" }
      }
      avisar(reintento + 1)
      await esperar(esperaDelReintento(reintento + 1))
    }
  }
}
