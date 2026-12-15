// @vitest-environment node
import { HttpResponse, http } from "msw"
import { describe, expect, it } from "vitest"
import { FallaDeConfiguracion } from "@/lib/dominio/falla"
import { PausaDeProveedor } from "@/lib/dominio/pausas"
import { probarGemini } from "@/lib/proveedores/gemini"
import { servidor } from "../msw"

const URL_GEMINI = "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent"
const LLAVE = "llave-de-gemini-de-prueba"

function responder(cuerpo: Record<string, unknown>, estado = 200) {
  const pedidos: { cabeceras: Headers; cuerpo: unknown }[] = []
  servidor.use(
    http.post(URL_GEMINI, async ({ request }) => {
      pedidos.push({ cabeceras: request.headers, cuerpo: await request.json() })
      return HttpResponse.json(cuerpo, { status: estado })
    }),
  )
  return pedidos
}

const errorDeGoogle = (code: number, status: string, message: string, reason?: string) => ({
  error: {
    code,
    status,
    message: `${message} ${LLAVE}`,
    ...(reason ? { details: [{ "@type": "type.googleapis.com/google.rpc.ErrorInfo", reason }] } : {}),
  },
})

describe("probarGemini", () => {
  it("asks for one word with the key in a header, never in the address", async () => {
    const pedidos = responder({ candidates: [{ content: { parts: [{ text: "ok" }] }, finishReason: "STOP" }] })
    await probarGemini(LLAVE)
    expect(pedidos).toHaveLength(1)
    expect(pedidos[0]?.cabeceras.get("x-goog-api-key")).toBe(LLAVE)
    expect(pedidos[0]?.cuerpo).toMatchObject({ generationConfig: { maxOutputTokens: 1 } })
  })

  it("leaves a dropped connection to the retries, without the key", async () => {
    servidor.use(http.post(URL_GEMINI, () => HttpResponse.error()))
    const error = await probarGemini(LLAVE).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(Error)
    expect(error).not.toBeInstanceOf(PausaDeProveedor)
    expect(error).not.toBeInstanceOf(FallaDeConfiguracion)
    expect((error as Error).message).toBe("No pude conectar con Gemini.")
  })

  it.each([
    [
      "depleted prepay credit",
      402,
      "RESOURCE_EXHAUSTED",
      "Your prepay credit balance is depleted.",
      undefined,
      "cuota",
    ],
    [
      "billing not enabled",
      400,
      "FAILED_PRECONDITION",
      "Gemini API free tier is not available in your country. Please enable billing on your project.",
      undefined,
      "pago",
    ],
    [
      "an invalid key",
      400,
      "INVALID_ARGUMENT",
      "API key not valid. Please pass a valid API key.",
      "API_KEY_INVALID",
      "llave",
    ],
    ["an expired key", 401, "UNAUTHENTICATED", "API key expired.", undefined, "llave"],
    [
      "a key blocked for the service",
      403,
      "PERMISSION_DENIED",
      "Requests to this API are blocked.",
      "API_KEY_SERVICE_BLOCKED",
      "llave",
    ],
    ["any other 400 (with no video, only the key can be wrong)", 400, "INVALID_ARGUMENT", "Bad.", undefined, "llave"],
    ["any other 403", 403, "PERMISSION_DENIED", "No.", undefined, "llave"],
  ] as const)("pauses Google on %s", async (_caso, estado, status, mensaje, razon, motivo) => {
    responder(errorDeGoogle(estado, status, mensaje, razon), estado)
    const error = await probarGemini(LLAVE).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(PausaDeProveedor)
    expect(error).toMatchObject({ proveedor: "google", motivo, http: estado })
    expect((error as PausaDeProveedor).detalle).not.toContain(LLAVE)
  })

  it.each([
    [429, "RESOURCE_EXHAUSTED"],
    [503, "UNAVAILABLE"],
  ])("leaves HTTP %i %s to the retries", async (estado, status) => {
    responder(errorDeGoogle(estado, status, "Try later."), estado)
    const error = await probarGemini(LLAVE).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(Error)
    expect(error).not.toBeInstanceOf(PausaDeProveedor)
    expect(error).not.toBeInstanceOf(FallaDeConfiguracion)
    expect((error as Error).message).not.toContain(LLAVE)
  })

  it("hands any other refusal to WAV, without the key", async () => {
    responder(errorDeGoogle(404, "NOT_FOUND", "models/gemini-3.8-flash is not found."), 404)
    const error = await probarGemini(LLAVE).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(FallaDeConfiguracion)
    expect(error).not.toBeInstanceOf(PausaDeProveedor)
    expect((error as Error).message).not.toContain(LLAVE)
  })
})
