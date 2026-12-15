import { z } from "zod"
import { FallaDeConfiguracion } from "@/lib/dominio/falla"
import { PausaDeProveedor } from "@/lib/dominio/pausas"

// Gemini is no longer used to transcribe (#166); this check stays for the dormant «google» provider of spend and pauses.
// Gemini API, generateContent over REST (https://ai.google.dev/gemini-api/docs/text-generation). Plain fetch, no SDK.
const MODELO_GEMINI = "gemini-3.8-flash"
const URL_GEMINI = `https://generativelanguage.googleapis.com/v1beta/models/${MODELO_GEMINI}:generateContent`
const ESPERA_CHEQUEO_MS = 15_000

function sinLlave(texto: string, llave: string): string {
  return llave ? texto.split(llave).join("[llave]") : texto
}

const ErrorDeGoogle = z.object({
  error: z.object({
    status: z.string().optional(),
    message: z.string().optional(),
  }),
})

function leerError(cuerpo: string): { status: string | null; mensaje: string | null } {
  let datos: unknown
  try {
    datos = JSON.parse(cuerpo)
  } catch {
    // Not JSON (a gateway page): nothing to read but the raw text, which the caller keeps.
    return { status: null, mensaje: null }
  }
  const leido = ErrorDeGoogle.safeParse(datos)
  if (!leido.success) return { status: null, mensaje: null }
  return { status: leido.data.error.status ?? null, mensaje: leido.data.error.message ?? null }
}

/**
 * https://ai.google.dev/gemini-api/docs/generate-content/api-errors: 402 is depleted prepay credit (quota); a 400
 * FAILED_PRECONDITION about billing is payment; 401, and with no video any other 400 or 403, is the key. 429, 408 and
 * 5xx pass with time; any other 4xx is for WAV.
 */
function errorDeRespuesta(estado: number, cuerpoCrudo: string, llave: string): Error {
  const cuerpo = sinLlave(cuerpoCrudo, llave)
  const { status, mensaje } = leerError(cuerpo)
  const detalle = `Gemini respondió HTTP ${estado}${status ? ` ${status}` : ""}: ${(mensaje ?? cuerpo).slice(0, 380) || "sin detalle"}`
  if (estado === 402) return new PausaDeProveedor("google", "cuota", detalle, estado)
  if (estado === 400 && status === "FAILED_PRECONDITION" && /billing/i.test(mensaje ?? cuerpo)) {
    return new PausaDeProveedor("google", "pago", detalle, estado)
  }
  if (estado === 400 || estado === 401 || estado === 403)
    return new PausaDeProveedor("google", "llave", detalle, estado)
  if (estado === 408 || estado === 429 || estado >= 500) return new Error(detalle)
  return new FallaDeConfiguracion(detalle)
}

/**
 * The pause check: one word of text with minimal thinking. Throws `PausaDeProveedor` for payment, quota or key,
 * `FallaDeConfiguracion` for other refusals and a plain Error (retried) for 429, 5xx or a dropped connection.
 */
export async function probarGemini(llave: string): Promise<void> {
  let respuesta: Response
  try {
    respuesta = await fetch(URL_GEMINI, {
      method: "POST",
      headers: { "x-goog-api-key": llave, "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: "ok" }] }],
        generationConfig: { maxOutputTokens: 1, thinkingConfig: { thinkingLevel: "MINIMAL" } },
      }),
      signal: AbortSignal.timeout(ESPERA_CHEQUEO_MS),
    })
  } catch (error) {
    // The cause keeps only its name: the error may carry the request headers, with the key.
    throw new Error("No pude conectar con Gemini.", { cause: error instanceof Error ? error.name : undefined })
  }
  if (!respuesta.ok) throw errorDeRespuesta(respuesta.status, await respuesta.text(), llave)
}
