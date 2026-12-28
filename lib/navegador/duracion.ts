const ESPERA_MS = 10_000

/** Seconds of an audio or a video, from its metadata; null when this browser cannot read it. */
export function duracionDe(archivo: Blob, tipo: "audio" | "video"): Promise<number | null> {
  return new Promise((listo) => {
    const url = URL.createObjectURL(archivo)
    const medio = document.createElement(tipo)
    const terminar = (segundos: number | null) => {
      clearTimeout(reloj)
      medio.onloadedmetadata = null
      medio.onerror = null
      URL.revokeObjectURL(url)
      listo(segundos)
    }
    const reloj = setTimeout(() => terminar(null), ESPERA_MS)
    medio.preload = "metadata"
    medio.onloadedmetadata = () => terminar(Number.isFinite(medio.duration) ? medio.duration : null)
    medio.onerror = () => terminar(null)
    medio.src = url
  })
}
