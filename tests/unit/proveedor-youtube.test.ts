// @vitest-environment node
import { HttpResponse, http } from "msw"
import { describe, expect, it } from "vitest"
import { FallaDeConfiguracion } from "@/lib/dominio/falla"
import { MaterialNoProcesable } from "@/lib/ingesta/falla-material"
import { leerVideo, MOTIVO_EN_VIVO, MOTIVO_NO_PUBLICO, segundosDeDuracion } from "@/lib/proveedores/youtube"
import { servidor } from "../msw"

const URL_VIDEOS = "https://www.googleapis.com/youtube/v3/videos"
const LLAVE = "llave-de-youtube-de-prueba"
const ID = "z2TSHNK8fY8"

type Video = {
  privacyStatus?: string
  uploadStatus?: string
  embeddable?: boolean
  duration?: string
  liveBroadcastContent?: string
}

function video(v: Video = {}) {
  return {
    kind: "youtube#video",
    id: ID,
    snippet: { title: "Virtual Therapy?", liveBroadcastContent: v.liveBroadcastContent ?? "none" },
    contentDetails: { duration: v.duration ?? "PT1H29M38S" },
    status: {
      uploadStatus: v.uploadStatus ?? "processed",
      privacyStatus: v.privacyStatus ?? "public",
      embeddable: v.embeddable ?? true,
    },
  }
}

function responder(items: unknown[]) {
  const pedidos: Request[] = []
  servidor.use(
    http.get(URL_VIDEOS, ({ request }) => {
      pedidos.push(request)
      return HttpResponse.json({ kind: "youtube#videoListResponse", items })
    }),
  )
  return pedidos
}

function fallar(estado: number, razon: string, mensaje: string) {
  servidor.use(
    http.get(URL_VIDEOS, () =>
      HttpResponse.json(
        { error: { code: estado, message: `${mensaje} ${LLAVE}`, errors: [{ reason: razon, domain: "youtube" }] } },
        { status: estado },
      ),
    ),
  )
}

describe("segundosDeDuracion", () => {
  it.each([
    ["PT1H2M3S", 3723],
    ["PT1H29M38S", 5378],
    ["PT15M51S", 951],
    ["PT45S", 45],
    ["PT2H", 7200],
    ["P1DT1S", 86401],
    ["P0D", 0],
  ])("reads %s as %i seconds", (iso, segundos) => {
    expect(segundosDeDuracion(iso)).toBe(segundos)
  })

  it("refuses what is not an ISO 8601 duration", () => {
    expect(() => segundosDeDuracion("90 minutos")).toThrow()
  })
})

describe("leerVideo", () => {
  it("asks for one video's details and status with the key in a header, and answers its id, seconds and title", async () => {
    const pedidos = responder([video()])

    expect(await leerVideo({ llave: LLAVE }, ID)).toEqual({ id: ID, segundos: 5378, titulo: "Virtual Therapy?" })

    expect(pedidos).toHaveLength(1)
    const url = new URL(pedidos[0]?.url ?? "")
    expect(url.searchParams.get("id")).toBe(ID)
    expect(url.searchParams.get("part")).toBe("snippet,contentDetails,status")
    expect(url.searchParams.has("key")).toBe(false)
    expect(pedidos[0]?.headers.get("x-goog-api-key")).toBe(LLAVE)
  })

  it.each<[string, Video]>([
    ["private", { privacyStatus: "private" }],
    ["unlisted", { privacyStatus: "unlisted" }],
    ["still uploading", { uploadStatus: "uploaded" }],
    ["rejected", { uploadStatus: "rejected" }],
  ])("refuses a %s video before paying anything", async (_caso, v) => {
    responder([video(v)])
    const error = await leerVideo({ llave: LLAVE }, ID).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(MaterialNoProcesable)
    expect((error as Error).message).toBe(MOTIVO_NO_PUBLICO)
  })

  it("reads a public video that cannot be embedded: only privacy, processing and live status refuse it", async () => {
    responder([video({ embeddable: false })])
    expect(await leerVideo({ llave: LLAVE }, ID)).toMatchObject({ id: ID, segundos: 5378 })
  })

  it("says a video it cannot find is not public (YouTube answers no items for private and deleted videos)", async () => {
    responder([])
    const error = await leerVideo({ llave: LLAVE }, ID).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(MaterialNoProcesable)
    expect((error as Error).message).toBe("Ese video no es público. Pega la transcripción.")
  })

  it.each<[string, Video]>([
    ["a live stream without duration", { duration: "P0D", liveBroadcastContent: "live" }],
    ["a live stream", { liveBroadcastContent: "live" }],
    ["a scheduled premiere", { duration: "P0D", liveBroadcastContent: "upcoming" }],
    ["a video without duration", { duration: "P0D" }],
  ])("refuses %s", async (_caso, v) => {
    responder([video(v)])
    const error = await leerVideo({ llave: LLAVE }, ID).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(MaterialNoProcesable)
    expect((error as Error).message).toBe("Ese video todavía está en vivo. Pruébalo cuando termine.")
    expect(MOTIVO_EN_VIVO).toBe((error as Error).message)
  })

  it("leaves a spent daily quota to the retries, without the key in the message", async () => {
    fallar(403, "quotaExceeded", "The request cannot be completed because you have exceeded your quota.")
    const error = await leerVideo({ llave: LLAVE }, ID).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(Error)
    expect(error).not.toBeInstanceOf(FallaDeConfiguracion)
    expect(error).not.toBeInstanceOf(MaterialNoProcesable)
    expect((error as Error).message).toContain("HTTP 403")
    expect((error as Error).message).not.toContain(LLAVE)
  })

  it.each([
    [400, "badRequest", "API key not valid. Please pass a valid API key."],
    [403, "accessNotConfigured", "YouTube Data API v3 has not been used in project 1 before or it is disabled."],
  ])("hands a refused key (HTTP %i %s) to WAV", async (estado, razon, mensaje) => {
    fallar(estado, razon, mensaje)
    const error = await leerVideo({ llave: LLAVE }, ID).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(FallaDeConfiguracion)
    expect((error as Error).message).toContain(`HTTP ${estado}`)
    expect((error as Error).message).not.toContain(LLAVE)
  })

  it.each([429, 500, 503])("leaves HTTP %i to the retries", async (estado) => {
    servidor.use(http.get(URL_VIDEOS, () => new HttpResponse("ocupado", { status: estado })))
    const error = await leerVideo({ llave: LLAVE }, ID).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(Error)
    expect(error).not.toBeInstanceOf(FallaDeConfiguracion)
    expect(error).not.toBeInstanceOf(MaterialNoProcesable)
  })

  it("leaves an unreadable answer to the retries", async () => {
    servidor.use(http.get(URL_VIDEOS, () => HttpResponse.json({ items: [{ id: ID }] })))
    const error = await leerVideo({ llave: LLAVE }, ID).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(Error)
    expect(error).not.toBeInstanceOf(FallaDeConfiguracion)
    expect(error).not.toBeInstanceOf(MaterialNoProcesable)
  })

  it("leaves a dropped connection to the retries", async () => {
    servidor.use(http.get(URL_VIDEOS, () => HttpResponse.error()))
    const error = await leerVideo({ llave: LLAVE }, ID).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(Error)
    expect((error as Error).message).toBe("No pude conectar con YouTube.")
  })
})
