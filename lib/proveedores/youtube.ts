import { z } from "zod"
import { FallaDeConfiguracion } from "@/lib/dominio/falla"
import { MaterialNoProcesable } from "@/lib/ingesta/falla-material"

// YouTube Data API v3, videos.list (https://developers.google.com/youtube/v3/docs/videos/list). Free: one unit of the
// daily quota per call. The key goes in the `x-goog-api-key` header, never in the address, so no log can show it.
const URL_VIDEOS = "https://www.googleapis.com/youtube/v3/videos"
const ESPERA_MS = 30_000

export const MOTIVO_ENLACE_NO_RECONOCIDO = "No reconozco ese enlace de YouTube."
export const MOTIVO_NO_PUBLICO = "Ese video no es público. Pega la transcripción."
export const MOTIVO_EN_VIVO = "Ese video todavía está en vivo. Pruébalo cuando termine."

export type VideoDeYoutube = { id: string; segundos: number; titulo: string }

const Respuesta = z.object({
  items: z.array(
    z.object({
      id: z.string(),
      snippet: z.object({ title: z.string(), liveBroadcastContent: z.string().optional() }),
      contentDetails: z.object({ duration: z.string() }),
      status: z.object({
        uploadStatus: z.string(),
        privacyStatus: z.string(),
        embeddable: z.boolean().optional(),
      }),
    }),
  ),
})

const DURACION = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/

/** Seconds of an ISO 8601 duration as YouTube writes it (`PT1H2M3S`, `P1DT1S`, `P0D` for a live stream). */
export function segundosDeDuracion(iso: string): number {
  const partes = DURACION.exec(iso)
  if (!partes || iso === "P" || iso.endsWith("T")) throw new Error(`YouTube devolvió una duración ilegible: ${iso}`)
  const [dias, horas, minutos, segundos] = partes.slice(1).map((parte) => Number(parte ?? 0))
  return (dias ?? 0) * 86_400 + (horas ?? 0) * 3600 + (minutos ?? 0) * 60 + (segundos ?? 0)
}

function sinLlave(texto: string, llave: string): string {
  return llave ? texto.split(llave).join("[llave]") : texto
}

/** The `reason` of a Google API error body (`quotaExceeded`, `keyInvalid`, ...), if any. */
function razonDelError(cuerpo: string): string | null {
  let datos: unknown
  try {
    datos = JSON.parse(cuerpo)
  } catch {
    // Not JSON (a gateway page): there is no reason to read.
    return null
  }
  const leido = z
    .object({ error: z.object({ errors: z.array(z.object({ reason: z.string() })).optional() }) })
    .safeParse(datos)
  return leido.success ? (leido.data.error.errors?.[0]?.reason ?? null) : null
}

// https://developers.google.com/youtube/v3/docs/errors: these 403s pass with time (the daily quota resets at midnight
// Pacific time); any other 4xx is the key or the project, for WAV.
const RAZONES_PASAJERAS = new Set(["quotaExceeded", "rateLimitExceeded", "dailyLimitExceeded", "userRateLimitExceeded"])

/**
 * Reads a video's duration and visibility before anything is paid. Throws `MaterialNoProcesable` with Coni's text
 * for a video Gemini cannot read (not found, not public, not embeddable, not processed, live or without duration),
 * `FallaDeConfiguracion` for a refused key, and a plain Error (retried) for quota, 429, 5xx or a dropped connection.
 */
export async function leerVideo(deps: { llave: string }, id: string): Promise<VideoDeYoutube> {
  const url = new URL(URL_VIDEOS)
  url.searchParams.set("part", "snippet,contentDetails,status")
  url.searchParams.set("id", id)
  let respuesta: Response
  try {
    respuesta = await fetch(url, {
      headers: { "x-goog-api-key": deps.llave, Accept: "application/json" },
      signal: AbortSignal.timeout(ESPERA_MS),
    })
  } catch (error) {
    // Network drops and timeouts are plain errors on purpose: they are retried. The cause keeps only its name, since
    // the error may carry the request headers.
    throw new Error("No pude conectar con YouTube.", { cause: error instanceof Error ? error.name : undefined })
  }
  if (!respuesta.ok) {
    const cuerpo = sinLlave(await respuesta.text(), deps.llave)
    const mensaje = `YouTube respondió HTTP ${respuesta.status}: ${cuerpo.slice(0, 300) || "sin detalle"}`
    const razon = razonDelError(cuerpo)
    const pasajero =
      respuesta.status === 408 ||
      respuesta.status === 429 ||
      respuesta.status >= 500 ||
      (razon !== null && RAZONES_PASAJERAS.has(razon))
    throw pasajero ? new Error(mensaje) : new FallaDeConfiguracion(mensaje)
  }
  let datos: unknown
  try {
    datos = await respuesta.json()
  } catch (error) {
    if (error instanceof SyntaxError) throw new Error("YouTube devolvió una respuesta ilegible.", { cause: error })
    throw error
  }
  const leido = Respuesta.safeParse(datos)
  if (!leido.success) {
    throw new Error("YouTube devolvió una respuesta con un formato inesperado.", { cause: leido.error })
  }
  // Private and deleted videos come back as no items at all.
  const video = leido.data.items.find((item) => item.id === id)
  if (!video) throw new MaterialNoProcesable(MOTIVO_NO_PUBLICO)
  const { status, snippet, contentDetails } = video
  // Gemini reads only public videos: unlisted counts as not public.
  if (status.privacyStatus !== "public" || status.embeddable === false || status.uploadStatus !== "processed") {
    throw new MaterialNoProcesable(MOTIVO_NO_PUBLICO)
  }
  const segundos = segundosDeDuracion(contentDetails.duration)
  const enVivo = snippet.liveBroadcastContent === "live" || snippet.liveBroadcastContent === "upcoming"
  if (enVivo || segundos === 0) throw new MaterialNoProcesable(MOTIVO_EN_VIVO)
  return { id: video.id, segundos, titulo: snippet.title }
}
