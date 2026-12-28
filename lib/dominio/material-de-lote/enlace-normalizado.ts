import { idDeVideo } from "@/lib/dominio/biblioteca/youtube"

const SEGUIMIENTO = /^(utm_.*|fbclid|gclid|igsh|igshid|si|feature|ref|mc_.*)$/i

/**
 * One text for the same source written in different ways, to find what she already uploaded. Null when the text is no
 * web address. The YouTube form is also written by migration 20261230000100: change both together.
 */
export function enlaceNormalizado(direccion: string): string | null {
  let url: URL
  try {
    url = new URL(direccion.trim())
  } catch {
    // Not an address: there is nothing to compare.
    return null
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null
  if (url.hostname === "www.youtu.be") url.hostname = "youtu.be"
  const video = idDeVideo(url.href)
  if (video) return `youtube:${video}`
  // With the port: another port is another site. URL has already dropped the default one.
  const anfitrion = url.host.replace(/^www\./, "")
  if (anfitrion === "open.spotify.com") {
    const episodio = /\/episode\/([A-Za-z0-9]+)/.exec(url.pathname)?.[1]
    if (episodio) return `spotify:${episodio}`
  }
  if (anfitrion === "podcasts.apple.com") {
    const episodio = url.searchParams.get("i")
    if (episodio) return `apple:${episodio}`
  }
  const parametros = [...url.searchParams.entries()]
    .filter(([nombre]) => !SEGUIMIENTO.test(nombre))
    .sort(([a], [b]) => a.localeCompare(b))
  const consulta = new URLSearchParams(parametros).toString()
  // A hash that is a route names another page; any other is a place inside the same one.
  const ruta = url.hash.startsWith("#/") ? url.hash : ""
  return `${anfitrion}${url.pathname.replace(/\/+$/, "")}${consulta ? `?${consulta}` : ""}${ruta}`
}
