import { HttpResponse, http } from "msw"
import { servidor } from "../msw"

/** Fake of YouTube's Data API shared by the #166 and 5e tests. */
export const URL_VIDEOS = "https://www.googleapis.com/youtube/v3/videos"
export const ID = "z2TSHNK8fY8"
export const ENLACE = `https://youtu.be/${ID}`
export const LLAVE_YOUTUBE = { llaveYoutube: () => "llave-youtube-de-prueba" }

export function simularDescripcion(respuesta: { estado?: number; cuerpo?: unknown } = {}): { n: number } {
  const llamadas = { n: 0 }
  servidor.use(
    http.get(URL_VIDEOS, () => {
      llamadas.n += 1
      return HttpResponse.json(
        respuesta.cuerpo ?? {
          items: [
            {
              id: ID,
              snippet: {
                title: "Deseo en la pareja",
                channelTitle: "Congreso de Sexología",
                description: "Modera: Ana Pérez. Expone: Marlynn Wei, MD (psiquiatra).",
              },
            },
          ],
        },
        { status: respuesta.estado ?? 200 },
      )
    }),
  )
  return llamadas
}

/** A pasted transcript in the desktop format, two speakers, 4 lines. */
export const TRANSCRIPCION = [
  "0:000 segundosBienvenidos al panel.",
  "0:1515 segundosLe damos la palabra a Marlynn.",
  "0:3030 segundosGracias. El deseo cambia con los años.",
  "0:4545 segundosY eso no es un problema.",
].join("\n")
