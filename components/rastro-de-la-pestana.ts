import { CLAVE_DEL_RASTRO, EVENTO_DEL_RASTRO, leerRastro, type Rastro } from "@/lib/dominio/volver"

// Storage can be refused (a private window with storage turned off): then there is no trail, and «Volver» goes to
// Inicio, which is always a safe way out. Any other error is a bug and goes up.

/** The tab's trail, or null. */
export function rastroDeLaPestana(): Rastro | null {
  try {
    return leerRastro(window.sessionStorage.getItem(CLAVE_DEL_RASTRO))
  } catch (error) {
    if (error instanceof DOMException) return null
    throw error
  }
}

/** Writes the tab's trail and tells «Volver», which may have mounted before it. */
export function guardarRastroDeLaPestana(rastro: Rastro): void {
  try {
    window.sessionStorage.setItem(CLAVE_DEL_RASTRO, JSON.stringify(rastro))
  } catch (error) {
    if (error instanceof DOMException) return
    throw error
  }
  window.dispatchEvent(new Event(EVENTO_DEL_RASTRO))
}

/** Calls `avisar` when the trail or the address changes; returns the way to stop. */
export function alCambiarElRastro(avisar: () => void): () => void {
  window.addEventListener(EVENTO_DEL_RASTRO, avisar)
  window.addEventListener("popstate", avisar)
  return () => {
    window.removeEventListener(EVENTO_DEL_RASTRO, avisar)
    window.removeEventListener("popstate", avisar)
  }
}
