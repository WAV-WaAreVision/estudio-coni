import { z } from "zod"
import { FallaDeConfiguracion } from "@/lib/dominio/falla"

// YouTube Data API v3, videos.list (https://developers.google.com/youtube/v3/docs/videos/list). Free: one unit of the
// daily quota per call. The key goes in the `x-goog-api-key` header, never in the address, so no log can show it.
const URL_VIDEOS = "https://www.googleapis.com/youtube/v3/videos"
const ESPERA_MS = 30_000

export type DescripcionDeVideo = { titulo: string; canal: string; descripcion: string }

const Respuesta = z.object({
  items: z.array(
    z.object({
      id: z.string(),
      snippet: z.object({
        title: z.string(),
        channelTitle: z.string().optional(),
        description: z.string().optional(),
      }),
    }),
  ),
})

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
 * Issue #166: the title, channel and description a video was published with, where the speakers' names are spelled
 * right. Null for a video the API does not return (private, deleted). `FallaDeConfiguracion` for a refused key; a plain
 * Error (retried) for quota, 429, 5xx or a dropped connection.
 */
export async function leerDescripcion(deps: { llave: string }, id: string): Promise<DescripcionDeVideo | null> {
  const url = new URL(URL_VIDEOS)
  url.searchParams.set("part", "snippet")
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
  if (!video) return null
  return {
    titulo: video.snippet.title,
    canal: video.snippet.channelTitle ?? "",
    descripcion: video.snippet.description ?? "",
  }
}
