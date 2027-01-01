// The public pages of the E2E run (change 8b): Apple's podcast directory, a feed, a Spotify page and a direct audio.
export interface PaginaFalsa {
  tipo: string
  cuerpo: string
}

const PODCAST = {
  kind: "podcast",
  collectionId: 12,
  collectionName: "Pareja y deseo",
  feedUrl: "https://feed.podcast.test/rss",
}
const AUDIO = "https://cdn.podcast.test/carga.mp3"

const FEED = `<?xml version="1.0"?><rss xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd"><channel>
<title>Pareja y deseo</title>
<item><title>La carga mental</title><guid>g-carga</guid><pubDate>Tue, 11 Aug 2026 14:00:00 GMT</pubDate>
<itunes:duration>1166</itunes:duration><enclosure url="${AUDIO}" type="audio/mpeg" length="9" /></item>
</channel></rss>`

const SPOTIFY = `<html><head><meta property="og:title" content="La carga mental">
<meta property="og:description" content="Pareja y deseo · Episode">
<meta name="music:release_date" content="2026-08-11"><meta name="music:duration" content="1166"></head></html>`

const json = (resultados: unknown[]): PaginaFalsa => ({
  tipo: "application/json",
  cuerpo: JSON.stringify({ results: resultados }),
})

/** What that address answers, or null when nobody is there. */
export function internetFalso(direccion: string): PaginaFalsa | null {
  const { hostname, pathname } = new URL(direccion)
  if (hostname === "itunes.apple.com") {
    if (pathname === "/search") return json([PODCAST])
    return json([
      PODCAST,
      {
        kind: "podcast-episode",
        trackId: 5,
        trackName: "La carga mental",
        episodeGuid: "g-carga",
        episodeUrl: AUDIO,
        releaseDate: "2026-08-11T14:00:00Z",
        trackTimeMillis: 1_166_000,
        episodeContentType: "audio",
      },
    ])
  }
  if (hostname === "feed.podcast.test") return { tipo: "application/rss+xml", cuerpo: FEED }
  if (hostname === "open.spotify.com") return { tipo: "text/html", cuerpo: SPOTIFY }
  if (pathname.endsWith(".mp3")) return { tipo: "audio/mpeg", cuerpo: "x".repeat(2_000_000) }
  return null
}
