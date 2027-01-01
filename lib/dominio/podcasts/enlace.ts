import { esYoutube } from "@/lib/dominio/biblioteca/youtube"

export type ClaseDeEnlace =
  | { clase: "apple"; podcastId: string; episodioId: string }
  | { clase: "spotify"; episodioId: string }
  /** A podcast, not one of its episodes. */
  | { clase: "podcast_entero" }
  /** Its own way in (YouTube) or none (Instagram, TikTok), or no address at all: nobody opens it to look. */
  | { clase: "sin_mirar" }
  /** A page or a file: only its answer tells. */
  | { clase: "otro" }

const REDES_SIN_MIRAR = ["instagram.com", "tiktok.com"]

function leerUrl(direccion: string): URL | null {
  try {
    const url = new URL(direccion.trim())
    return url.protocol === "http:" || url.protocol === "https:" ? url : null
  } catch {
    // Not an address yet: she is still typing.
    return null
  }
}

export function claseDeEnlace(direccion: string): ClaseDeEnlace {
  const url = leerUrl(direccion)
  if (!url || esYoutube(direccion)) return { clase: "sin_mirar" }
  const host = url.hostname.toLowerCase()
  if (REDES_SIN_MIRAR.some((red) => host === red || host.endsWith(`.${red}`))) return { clase: "sin_mirar" }
  if (host === "podcasts.apple.com") {
    const podcastId = /\/id(\d+)/.exec(url.pathname)?.[1]
    const episodioId = /^\d+$/.exec(url.searchParams.get("i") ?? "")?.[0]
    return podcastId && episodioId ? { clase: "apple", podcastId, episodioId } : { clase: "podcast_entero" }
  }
  if (host === "open.spotify.com") {
    const episodioId = /\/episode\/([A-Za-z0-9]+)/.exec(url.pathname)?.[1]
    return episodioId ? { clase: "spotify", episodioId } : { clase: "podcast_entero" }
  }
  return { clase: "otro" }
}

/** A shared Google Drive file answers with a viewer: this is the address of the file itself. Any other goes as it is. */
export function descargaDeDrive(direccion: string): string {
  const url = leerUrl(direccion)
  if (url?.hostname !== "drive.google.com") return direccion
  const id = /\/file\/d\/([\w-]+)/.exec(url.pathname)?.[1] ?? url.searchParams.get("id")
  // `confirm=t` answers the warning Drive shows before a file too big for its virus scan.
  return id && /^[\w-]+$/.test(id)
    ? `https://drive.usercontent.google.com/download?id=${id}&export=download&confirm=t`
    : direccion
}

/** The same episode from Apple and from Spotify is one material: `materiales.enlace_normalizado`. */
export function claveDeEpisodio(podcastId: string, guid: string): string {
  return `podcast:${podcastId}:${guid}`
}
