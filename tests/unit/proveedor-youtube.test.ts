// @vitest-environment node
import { HttpResponse, http, type JsonBodyType } from "msw"
import { describe, expect, it } from "vitest"
import { FallaDeConfiguracion } from "@/lib/dominio/falla"
import { leerDescripcion } from "@/lib/proveedores/youtube"
import { servidor } from "../msw"

const URL_VIDEOS = "https://www.googleapis.com/youtube/v3/videos"
const ID = "z2TSHNK8fY8"
const LLAVE = "llave-youtube-de-prueba"

function respondiendo(estado: number, cuerpo: JsonBodyType) {
  const pedidos: Request[] = []
  servidor.use(
    http.get(URL_VIDEOS, ({ request }) => {
      pedidos.push(request)
      return HttpResponse.json(cuerpo, { status: estado })
    }),
  )
  return pedidos
}

describe("leerDescripcion", () => {
  it("returns title, channel and description, asking only for the snippet with the key in a header", async () => {
    const pedidos = respondiendo(200, {
      items: [{ id: ID, snippet: { title: "Panel", channelTitle: "Stanford", description: "Moderadora: Ana Pérez" } }],
    })
    expect(await leerDescripcion({ llave: LLAVE }, ID)).toEqual({
      titulo: "Panel",
      canal: "Stanford",
      descripcion: "Moderadora: Ana Pérez",
    })
    const url = new URL(pedidos[0]?.url ?? "")
    expect(url.searchParams.get("part")).toBe("snippet")
    expect(url.searchParams.get("id")).toBe(ID)
    expect(url.searchParams.has("key")).toBe(false)
    expect(pedidos[0]?.headers.get("x-goog-api-key")).toBe(LLAVE)
  })

  it("returns null for a video the API does not return (private or deleted)", async () => {
    respondiendo(200, { items: [] })
    expect(await leerDescripcion({ llave: LLAVE }, ID)).toBeNull()
  })

  it("throws a configuration failure for a refused key, without the key in the message", async () => {
    respondiendo(400, { error: { errors: [{ reason: "keyInvalid" }], message: `bad ${LLAVE}` } })
    const error = await leerDescripcion({ llave: LLAVE }, ID).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(FallaDeConfiguracion)
    expect(String((error as Error).message)).not.toContain(LLAVE)
  })

  it("throws a plain error (retried) for quota and server failures", async () => {
    respondiendo(403, { error: { errors: [{ reason: "quotaExceeded" }] } })
    const cuota = await leerDescripcion({ llave: LLAVE }, ID).catch((e: unknown) => e)
    expect(cuota).toBeInstanceOf(Error)
    expect(cuota).not.toBeInstanceOf(FallaDeConfiguracion)
    respondiendo(503, {})
    const caida = await leerDescripcion({ llave: LLAVE }, ID).catch((e: unknown) => e)
    expect(caida).not.toBeInstanceOf(FallaDeConfiguracion)
  })
})
