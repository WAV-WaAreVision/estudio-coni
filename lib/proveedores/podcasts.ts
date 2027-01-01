import { z } from "zod"
import { Falla } from "@/lib/dominio/falla"
import { emparejar, nombreComparable } from "@/lib/dominio/podcasts/emparejar"
import { claseDeEnlace } from "@/lib/dominio/podcasts/enlace"
import { type Episodio, fechaIso, leerFeed, leerMetas } from "@/lib/dominio/podcasts/feed"
import { descargarEnlace, type FetchDeEnlace, type Resolver } from "@/lib/ingesta/red-segura"

/** Apple's public podcast directory, free and without a key, and the public page of a Spotify episode. */
export interface DepsPodcasts {
  fetch: FetchDeEnlace
  resolver: Resolver
}

/** There is no audio to take from that link: Coni sees the message as-is, with what she can do instead. */
export class PodcastNoDisponible extends Falla {
  constructor(mensaje: string) {
    super(mensaje)
    this.name = "PodcastNoDisponible"
  }
}

export const PIDE_UN_EPISODIO = "Ese enlace es del podcast completo. Abre un episodio y copia su enlace."
export const NO_ESTA_EN_EL_FEED =
  "No encontré el audio de ese episodio: puede que ya no esté publicado. Sube el archivo o pega el texto."
export const NO_ESTA_EN_APPLE =
  "Spotify no entrega el audio y no encontré ese episodio en Apple Podcasts. Sube el archivo o pega el texto."
export const SPOTIFY_NO_RESPONDE =
  "No pude leer ese episodio en Spotify. Búscalo en Apple Podcasts y pega ese enlace, o sube el archivo."

export interface EpisodioDePodcast extends Episodio {
  /** Apple's id of the podcast. */
  podcastId: string
  podcast: string
}

export interface EpisodiosHallados {
  /** Found by its name: only she can say it is that one. */
  porConfirmar: boolean
  episodios: EpisodioDePodcast[]
}

const MAXIMO_DE_PAGINA = 5 * 1024 ** 2
/** The feed of a daily podcast with years of descriptions. */
const MAXIMO_DE_FEED = 25 * 1024 ** 2
const PODCASTS_POR_MIRAR = 3

const Podcast = z.object({
  kind: z.literal("podcast"),
  collectionId: z.number(),
  collectionName: z.string(),
  feedUrl: z.string().optional(),
})
type Podcast = z.infer<typeof Podcast>

const EpisodioDeApple = z.object({
  kind: z.literal("podcast-episode"),
  trackId: z.number(),
  trackName: z.string(),
  episodeGuid: z.string(),
  episodeUrl: z.string(),
  releaseDate: z.string().optional(),
  trackTimeMillis: z.number().optional(),
  episodeContentType: z.string().optional(),
})
type EpisodioDeApple = z.infer<typeof EpisodioDeApple>

const Respuesta = z.object({ results: z.array(z.unknown()) })

async function leerTexto(
  deps: DepsPodcasts,
  url: string,
  maximoBytes: number,
): Promise<{ estado: number; texto: string }> {
  const { estado, bytes } = await descargarEnlace({ url, fetch: deps.fetch, resolver: deps.resolver, maximoBytes })
  return { estado, texto: new TextDecoder("utf-8").decode(bytes) }
}

async function preguntarAApple(
  deps: DepsPodcasts,
  ruta: string,
  parametros: Record<string, string>,
): Promise<unknown[]> {
  const url = `https://itunes.apple.com/${ruta}?${new URLSearchParams({ country: "CL", ...parametros })}`
  const { estado, texto } = await leerTexto(deps, url, MAXIMO_DE_PAGINA)
  if (estado !== 200) throw new Error(`El directorio de Apple respondió HTTP ${estado}.`)
  return Respuesta.parse(JSON.parse(texto)).results
}

const losQueSon = <T>(esquema: z.ZodType<T>, filas: unknown[]): T[] =>
  filas.flatMap((fila) => {
    const leida = esquema.safeParse(fila)
    return leida.success ? [leida.data] : []
  })

async function leerPodcast(
  deps: DepsPodcasts,
  podcastId: string,
): Promise<{ podcast: Podcast; recientes: EpisodioDeApple[] }> {
  const filas = await preguntarAApple(deps, "lookup", { id: podcastId, entity: "podcastEpisode", limit: "200" })
  const [podcast] = losQueSon(Podcast, filas)
  if (!podcast) throw new PodcastNoDisponible(NO_ESTA_EN_EL_FEED)
  return { podcast, recientes: losQueSon(EpisodioDeApple, filas) }
}

const deApple = (podcast: Podcast, e: EpisodioDeApple): EpisodioDePodcast => ({
  podcastId: String(podcast.collectionId),
  podcast: podcast.collectionName,
  guid: e.episodeGuid,
  nombre: e.trackName,
  publicado: fechaIso(e.releaseDate),
  segundos: e.trackTimeMillis ? Math.round(e.trackTimeMillis / 1000) : null,
  audioUrl: e.episodeUrl,
  tipo: e.episodeContentType === "video" ? "video" : "audio",
})

/** Every episode the podcast publishes; Apple's directory only answers the newest 200. */
async function episodiosDelFeed(deps: DepsPodcasts, podcast: Podcast): Promise<EpisodioDePodcast[]> {
  if (!podcast.feedUrl) return []
  const { estado, texto } = await leerTexto(deps, podcast.feedUrl, MAXIMO_DE_FEED)
  if (estado !== 200) throw new Error(`El feed del podcast respondió HTTP ${estado}.`)
  const delPodcast = { podcastId: String(podcast.collectionId), podcast: podcast.collectionName }
  return leerFeed(texto).map((episodio) => ({ ...episodio, ...delPodcast }))
}

async function desdeApple(deps: DepsPodcasts, enlace: string, podcastId: string, episodioId: string) {
  const { podcast, recientes } = await leerPodcast(deps, podcastId)
  const reciente = recientes.find((e) => String(e.trackId) === episodioId)
  if (reciente) return [deApple(podcast, reciente)]
  const pagina = await leerTexto(deps, enlace, MAXIMO_DE_PAGINA)
  const nombre = pagina.estado === 200 ? leerMetas(pagina.texto).get("og:title") : undefined
  if (!nombre) throw new PodcastNoDisponible(NO_ESTA_EN_EL_FEED)
  const hallados = emparejar(await episodiosDelFeed(deps, podcast), { nombre, publicado: null, segundos: null })
  if (hallados.length === 0) throw new PodcastNoDisponible(NO_ESTA_EN_EL_FEED)
  return hallados
}

/** «Show · Episode»; the show's own name may carry the same dot. */
const podcastDeSpotify = (descripcion: string | undefined) => descripcion?.replace(/\s·\s[^·]*$/, "").trim() || null

async function desdeSpotify(deps: DepsPodcasts, enlace: string): Promise<EpisodioDePodcast[]> {
  const { estado, texto } = await leerTexto(deps, enlace, MAXIMO_DE_PAGINA)
  const metas = leerMetas(estado === 200 ? texto : "")
  const nombre = metas.get("og:title")
  const podcast = podcastDeSpotify(metas.get("og:description"))
  if (!nombre || !podcast) {
    console.warn(`Spotify no dijo qué episodio es (HTTP ${estado}).`)
    throw new PodcastNoDisponible(SPOTIFY_NO_RESPONDE)
  }
  const buscado = {
    nombre,
    publicado: fechaIso(metas.get("music:release_date")),
    segundos: Number(metas.get("music:duration")) || null,
  }
  const filas = await preguntarAApple(deps, "search", {
    media: "podcast",
    entity: "podcast",
    limit: "10",
    term: podcast,
  })
  const mismos = losQueSon(Podcast, filas).filter(
    ({ collectionName }) => nombreComparable(collectionName) === nombreComparable(podcast),
  )
  for (const candidato of mismos.slice(0, PODCASTS_POR_MIRAR)) {
    const hallados = emparejar(await episodiosDelFeed(deps, candidato), buscado)
    if (hallados.length > 0) return hallados
  }
  throw new PodcastNoDisponible(NO_ESTA_EN_APPLE)
}

/** The episode of a podcast link. Costs nothing. A `Falla` is for Coni; anything else is a service that failed. */
export async function buscarEpisodio(deps: DepsPodcasts, enlace: string): Promise<EpisodiosHallados> {
  const clase = claseDeEnlace(enlace)
  if (clase.clase === "apple") {
    const episodios = await desdeApple(deps, enlace, clase.podcastId, clase.episodioId)
    // Two old episodes may share their name: only she knows which one she pasted.
    return { porConfirmar: episodios.length > 1, episodios }
  }
  if (clase.clase === "spotify") return { porConfirmar: true, episodios: await desdeSpotify(deps, enlace) }
  throw new PodcastNoDisponible(PIDE_UN_EPISODIO)
}

/** The one she saw, looked up again: the browser says which, never where its audio is. */
export async function buscarEpisodioElegido(
  deps: DepsPodcasts,
  elegido: { podcastId: string; guid: string },
): Promise<EpisodioDePodcast> {
  const { podcast, recientes } = await leerPodcast(deps, elegido.podcastId)
  const reciente = recientes.find((e) => e.episodeGuid === elegido.guid)
  if (reciente) return deApple(podcast, reciente)
  const hallado = (await episodiosDelFeed(deps, podcast)).find((e) => e.guid === elegido.guid)
  if (!hallado) throw new PodcastNoDisponible(NO_ESTA_EN_EL_FEED)
  return hallado
}
