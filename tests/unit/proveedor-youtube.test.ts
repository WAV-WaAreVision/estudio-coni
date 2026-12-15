// @vitest-environment node
import { HttpResponse, http, type JsonBodyType } from "msw"
import { describe, expect, it } from "vitest"
import { FallaDeConfiguracion } from "@/lib/dominio/falla"
import { CuotaDeYoutubeAgotada, leerDescripcion } from "@/lib/proveedores/youtube"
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

  it.each(["quotaExceeded", "dailyLimitExceeded", "rateLimitExceeded", "userRateLimitExceeded"])(
    "throws CuotaDeYoutubeAgotada for a 403 %s, without the key in the message",
    async (razon) => {
      respondiendo(403, { error: { errors: [{ reason: razon }], message: `quota ${LLAVE}` } })
      const cuota = await leerDescripcion({ llave: LLAVE }, ID).catch((e: unknown) => e)
      expect(cuota).toBeInstanceOf(CuotaDeYoutubeAgotada)
      expect(cuota).not.toBeInstanceOf(FallaDeConfiguracion)
      expect(String((cuota as Error).message)).not.toContain(LLAVE)
    },
  )

  it("throws a plain error (retried) for a server failure", async () => {
    respondiendo(503, {})
    const caida = await leerDescripcion({ llave: LLAVE }, ID).catch((e: unknown) => e)
    expect(caida).toBeInstanceOf(Error)
    expect(caida).not.toBeInstanceOf(FallaDeConfiguracion)
    expect(caida).not.toBeInstanceOf(CuotaDeYoutubeAgotada)
  })

  it("throws a configuration failure for an API the project has not enabled", async () => {
    respondiendo(403, { error: { errors: [{ reason: "accessNotConfigured" }] } })
    const error = await leerDescripcion({ llave: LLAVE }, ID).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(FallaDeConfiguracion)
  })

  it.each([429, 500])("throws a plain error (retried) for HTTP %i with a body that is not JSON", async (estado) => {
    servidor.use(http.get(URL_VIDEOS, () => new HttpResponse("<html>Bad gateway</html>", { status: estado })))
    const error = await leerDescripcion({ llave: LLAVE }, ID).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(Error)
    expect(error).not.toBeInstanceOf(FallaDeConfiguracion)
  })

  it("throws a plain error (retried) for a dropped connection", async () => {
    servidor.use(http.get(URL_VIDEOS, () => HttpResponse.error()))
    const error = await leerDescripcion({ llave: LLAVE }, ID).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(Error)
    expect(error).not.toBeInstanceOf(FallaDeConfiguracion)
    expect((error as Error).message).toBe("No pude conectar con YouTube.")
  })

  it("throws a plain error (retried) for an unreadable body or an unexpected format", async () => {
    servidor.use(
      http.get(
        URL_VIDEOS,
        () => new HttpResponse("{no es json", { status: 200, headers: { "Content-Type": "application/json" } }),
      ),
    )
    const ilegible = await leerDescripcion({ llave: LLAVE }, ID).catch((e: unknown) => e)
    expect(ilegible).toBeInstanceOf(Error)
    expect(ilegible).not.toBeInstanceOf(FallaDeConfiguracion)
    respondiendo(200, { items: [{ id: ID }] })
    const inesperado = await leerDescripcion({ llave: LLAVE }, ID).catch((e: unknown) => e)
    expect(inesperado).toBeInstanceOf(Error)
    expect(inesperado).not.toBeInstanceOf(FallaDeConfiguracion)
  })
})
