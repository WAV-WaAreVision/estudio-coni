// @vitest-environment node
import { HttpResponse, http } from "msw"
import { beforeEach, describe, expect, it } from "vitest"
import { Falla } from "@/lib/dominio/falla"
import {
  buscarEpisodio,
  buscarEpisodioElegido,
  NO_ESTA_EN_APPLE,
  NO_ESTA_EN_EL_FEED,
  PIDE_UN_EPISODIO,
  PodcastNoDisponible,
} from "@/lib/proveedores/podcasts"
import { servidor } from "../msw"

const FEED_URL = "https://feeds.test/rss"
const PODCAST = { kind: "podcast", collectionId: 12, collectionName: "Psicología al desnudo", feedUrl: FEED_URL }
const NUEVO = {
  kind: "podcast-episode",
  trackId: 99,
  trackName: "El más nuevo",
  episodeGuid: "g-nuevo",
  releaseDate: "2026-12-29T12:30:00Z",
  trackTimeMillis: 1_414_000,
  episodeUrl: "https://a.test/nuevo.mp3",
  episodeContentType: "audio",
}
const FEED = `<rss><channel><item><title>Amor infiel</title><guid>g-viejo</guid>
<pubDate>Tue, 11 Aug 2020 14:46:45 GMT</pubDate><enclosure url="https://a.test/viejo.mp3" type="audio/mpeg"/>
<itunes:duration>1166</itunes:duration></item></channel></rss>`

const VIEJO = {
  podcastId: "12",
  podcast: "Psicología al desnudo",
  guid: "g-viejo",
  nombre: "Amor infiel",
  publicado: "2020-08-11T14:46:45.000Z",
  segundos: 1166,
  audioUrl: "https://a.test/viejo.mp3",
  tipo: "audio",
}
const resolver = async () => ["93.184.216.34"]
const deps = { fetch: (url: string | URL | Request, init?: RequestInit) => fetch(url, init), resolver }

const paginaDeSpotify = (titulo = "Amor infiel", podcast = "Psicologia al desnudo") =>
  HttpResponse.html(`<meta property="og:title" content="${titulo}"><meta property="og:description"
    content="${podcast} · Episode"><meta name="music:duration" content="1170">
    <meta name="music:release_date" content="2020-08-11T13:00:00Z">`)

let busquedas: string[]
beforeEach(() => {
  busquedas = []
  servidor.use(
    http.get("https://itunes.apple.com/lookup", () => HttpResponse.json({ results: [PODCAST, NUEVO] })),
    http.get("https://itunes.apple.com/search", ({ request }) => {
      busquedas.push(new URL(request.url).searchParams.get("term") ?? "")
      return HttpResponse.json({ results: [{ ...PODCAST, collectionId: 7, collectionName: "Otro" }, PODCAST] })
    }),
    http.get(FEED_URL, () => HttpResponse.xml(FEED)),
    http.get("https://podcasts.apple.com/*", () =>
      HttpResponse.html(`<meta property="og:title" content="Amor infiel">`),
    ),
    http.get("https://open.spotify.com/episode/*", () => paginaDeSpotify()),
  )
})

const apple = (episodio: number) => `https://podcasts.apple.com/cl/podcast/x/id12?i=${episodio}`
const SPOTIFY = "https://open.spotify.com/episode/abc"

describe("buscarEpisodio, Apple", () => {
  it("takes a recent episode from the directory", async () => {
    expect(await buscarEpisodio(deps, apple(99))).toEqual({
      porConfirmar: false,
      episodios: [
        {
          podcastId: "12",
          podcast: "Psicología al desnudo",
          guid: "g-nuevo",
          nombre: "El más nuevo",
          publicado: "2026-12-29T12:30:00.000Z",
          segundos: 1414,
          audioUrl: "https://a.test/nuevo.mp3",
          tipo: "audio",
        },
      ],
    })
  })

  it("finds an old one by the name on its page, in the feed", async () => {
    expect(await buscarEpisodio(deps, apple(5))).toEqual({ porConfirmar: false, episodios: [VIEJO] })
  })

  it("asks which one when two old episodes share their name", async () => {
    const repetido = FEED.replace(
      "<channel>",
      `<channel>${/<item>[\s\S]*<\/item>/.exec(FEED)?.[0].replace("g-viejo", "g-otro")}`,
    )
    servidor.use(http.get(FEED_URL, () => HttpResponse.xml(repetido)))
    const { porConfirmar, episodios } = await buscarEpisodio(deps, apple(5))
    expect(porConfirmar).toBe(true)
    expect(episodios.map(({ guid }) => guid).sort()).toEqual(["g-otro", "g-viejo"])
  })

  it("asks for an episode when the link is of the whole podcast", async () => {
    await expect(buscarEpisodio(deps, "https://podcasts.apple.com/cl/podcast/x/id12")).rejects.toThrow(PIDE_UN_EPISODIO)
  })

  it("says so when the podcast no longer publishes it", async () => {
    servidor.use(http.get(FEED_URL, () => HttpResponse.xml("<rss/>")))
    await expect(buscarEpisodio(deps, apple(5))).rejects.toThrow(NO_ESTA_EN_EL_FEED)
  })

  it("never hands Coni a technical failure as if it were hers", async () => {
    servidor.use(http.get("https://itunes.apple.com/lookup", () => new HttpResponse(null, { status: 503 })))
    const falla = await buscarEpisodio(deps, apple(99)).catch((error: unknown) => error)
    expect(falla).toBeInstanceOf(Error)
    expect(falla).not.toBeInstanceOf(Falla)
  })
})

describe("buscarEpisodio, Spotify", () => {
  it("finds the podcast by its name and the episode in its feed, for her to confirm", async () => {
    expect(await buscarEpisodio(deps, SPOTIFY)).toEqual({ porConfirmar: true, episodios: [VIEJO] })
    expect(busquedas).toEqual(["Psicologia al desnudo"])
  })

  it.each([
    ["the podcast is only there", () => paginaDeSpotify("Amor infiel", "Solo en Spotify")],
    ["Apple has the podcast without that episode", () => paginaDeSpotify("Bonus", "Psicologia al desnudo")],
  ])("offers the other ways when %s", async (_, pagina) => {
    servidor.use(
      http.get("https://open.spotify.com/episode/*", pagina),
      http.get(FEED_URL, () => HttpResponse.xml(FEED.replace("1166", "9000"))),
    )
    await expect(buscarEpisodio(deps, SPOTIFY)).rejects.toThrow(NO_ESTA_EN_APPLE)
  })

  it.each([403, 404, 429])("offers the other ways when Spotify answers %d", async (status) => {
    servidor.use(http.get("https://open.spotify.com/episode/*", () => new HttpResponse(null, { status })))
    await expect(buscarEpisodio(deps, SPOTIFY)).rejects.toBeInstanceOf(PodcastNoDisponible)
  })
})

describe("buscarEpisodioElegido", () => {
  it.each(["g-nuevo", "g-viejo"])("finds %s again by its podcast and guid", async (guid) => {
    expect((await buscarEpisodioElegido(deps, { podcastId: "12", guid })).guid).toBe(guid)
  })

  it("refuses one that is not of that podcast", async () => {
    await expect(buscarEpisodioElegido(deps, { podcastId: "12", guid: "x" })).rejects.toThrow(NO_ESTA_EN_EL_FEED)
  })
})
