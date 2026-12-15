// Ported from Ingesta's lib/ingesta/youtube.ts (change 29b), plus the podcast hosts of the spec.

const ANFITRIONES_DE_YOUTUBE = ["youtube.com", "youtu.be", "youtube-nocookie.com"]
const ANFITRIONES_DE_PODCAST = new Set(["open.spotify.com", "podcasts.apple.com"])

// Issue #166: Trigger cannot reach YouTube, so a video enters only from its pasted transcript with clocks.
export const PASOS_DE_YOUTUBE =
  "Abre el video, toca «…más» y luego «Mostrar transcripción». Cópiala con las marcas de tiempo (0:00) y pégala aquí."

export const AVISO_DE_PODCAST = "Por ahora leo solo la página del episodio; el audio llega más adelante."

function anfitrion(direccion: string): string | null {
  try {
    return new URL(direccion.trim()).hostname.toLowerCase()
  } catch {
    // Not an address yet (she is still typing): no host, and the form reports the address itself.
    return null
  }
}

/** Whether a link points to YouTube (any subdomain); third-party video is never fetched, so its transcript is pasted. */
export function esYoutube(direccion: string): boolean {
  const host = anfitrion(direccion)
  if (host === null) return false
  return ANFITRIONES_DE_YOUTUBE.some((dominio) => host === dominio || host.endsWith(`.${dominio}`))
}

/** An episode page of Spotify or Apple Podcasts: only the page is read until the audio arrives (a later batch). */
export function esPodcast(direccion: string): boolean {
  const host = anfitrion(direccion)
  return host !== null && ANFITRIONES_DE_PODCAST.has(host)
}

const ID_DE_VIDEO = /^[A-Za-z0-9_-]{11}$/
const RUTAS_CON_ID = new Set(["shorts", "embed", "live"])

/**
 * The 11-character id of a YouTube video link (`watch?v=`, `youtu.be/`, `shorts/`, `embed/`, `live/`), or null for
 * anything else: a channel, a playlist, a link without a video.
 */
export function idDeVideo(direccion: string): string | null {
  if (!esYoutube(direccion)) return null
  const url = new URL(direccion.trim())
  const partes = url.pathname.split("/").filter((parte) => parte !== "")
  const candidato =
    url.hostname.toLowerCase() === "youtu.be"
      ? partes[0]
      : partes[0] === "watch"
        ? url.searchParams.get("v")
        : partes[0] !== undefined && RUTAS_CON_ID.has(partes[0])
          ? partes[1]
          : null
  return candidato && ID_DE_VIDEO.test(candidato) ? candidato : null
}

/** The video at that second, whatever form the link had (change 5c); null for a link that is not a YouTube video. */
export function enlaceAlSegundo(direccion: string, segundo: number): string | null {
  const id = idDeVideo(direccion)
  return id === null ? null : `https://www.youtube.com/watch?v=${id}&t=${Math.max(0, Math.floor(segundo))}s`
}
