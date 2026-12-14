import { HttpResponse, http } from "msw"
import type { Segmento } from "@/lib/ingesta/gemini-tramos"
import { servidor } from "../msw"

/** Fakes of YouTube's Data API and Gemini shared by the 5c and 5e tests. */
export const URL_VIDEOS = "https://www.googleapis.com/youtube/v3/videos"
export const URL_GEMINI = "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent"
export const ID = "z2TSHNK8fY8"
export const ENLACE = `https://youtu.be/${ID}`
export const LLAVES = { llaveGemini: () => "llave-gemini-de-prueba", llaveYoutube: () => "llave-youtube-de-prueba" }

export interface Video {
  segundos: number
  privacidad?: string
}

export function simularYoutube(video: Video): { n: number } {
  const llamadas = { n: 0 }
  const minutos = Math.floor(video.segundos / 60)
  servidor.use(
    http.get(URL_VIDEOS, () => {
      llamadas.n += 1
      return HttpResponse.json({
        items: [
          {
            id: ID,
            snippet: { title: "Terapia virtual", liveBroadcastContent: "none" },
            contentDetails: { duration: `PT${minutos}M${video.segundos - minutos * 60}S` },
            status: { uploadStatus: "processed", privacyStatus: video.privacidad ?? "public", embeddable: true },
          },
        ],
      })
    }),
  )
  return llamadas
}

export type Ventana = { desde: number; hasta: number }

/** Turns of 30 s that cover the window, alternating two speakers; Hablante 2's name shows on screen. */
export function turnos(v: Ventana, opciones: { desplazar?: number; saltar?: Ventana } = {}): Segmento[] {
  const segmentos: Segmento[] = []
  for (let inicio = v.desde, n = 0; inicio < v.hasta; inicio += 30, n++) {
    const fin = Math.min(inicio + 30, v.hasta)
    if (opciones.saltar && inicio >= opciones.saltar.desde && fin <= opciones.saltar.hasta) continue
    const hablante = n % 2 === 0 ? "Hablante 1" : "Hablante 2"
    segmentos.push({
      inicio: inicio - (opciones.desplazar ?? 0),
      fin: fin - (opciones.desplazar ?? 0),
      hablante,
      nombre: hablante === "Hablante 2" ? "Marlynn Wei" : null,
      pista: hablante === "Hablante 2" ? "Psiquiatra" : "Moderadora",
      texto: `Se dice algo entre el segundo ${inicio} y el ${fin} sobre el deseo en la pareja.`,
    })
  }
  return segmentos
}

export interface LlamadasGemini {
  ventanas: Ventana[]
  textos: string[]
}

export const USO = { promptTokenCount: 100_000, candidatesTokenCount: 8000, thoughtsTokenCount: 500 }
export const USO_LEIDO = { entrada: 100_000, salida: 8500 }

/**
 * Gemini answers `responder(window, call number)`: segments, an HTTP status (number), or a raw 200 body (string).
 * `alResponder` runs on every call, to move a fake clock.
 */
export function simularGemini(
  responder: (v: Ventana, n: number) => Segmento[] | number | { cuerpo: unknown; estado?: number } = (v) => turnos(v),
  alResponder?: () => void,
): LlamadasGemini {
  const llamadas: LlamadasGemini = { ventanas: [], textos: [] }
  servidor.use(
    http.post(URL_GEMINI, async ({ request }) => {
      const cuerpo = (await request.json()) as {
        contents: { parts: ({ videoMetadata?: { startOffset: string; endOffset: string } } & { text?: string })[] }[]
      }
      const partes = cuerpo.contents[0]?.parts ?? []
      const meta = partes[0]?.videoMetadata
      const v = {
        desde: Number.parseInt(meta?.startOffset ?? "0", 10),
        hasta: Number.parseInt(meta?.endOffset ?? "0", 10),
      }
      llamadas.ventanas.push(v)
      llamadas.textos.push(partes[1]?.text ?? "")
      const r = responder(v, llamadas.ventanas.length)
      alResponder?.()
      if (typeof r === "number") {
        return HttpResponse.json({ error: { code: r, status: "UNAVAILABLE", message: "ocupado" } }, { status: r })
      }
      if (!Array.isArray(r)) return HttpResponse.json(r.cuerpo as Record<string, unknown>, { status: r.estado ?? 200 })
      return HttpResponse.json({
        candidates: [{ content: { parts: [{ text: JSON.stringify({ segmentos: r }) }] }, finishReason: "STOP" }],
        usageMetadata: USO,
      })
    }),
  )
  return llamadas
}
