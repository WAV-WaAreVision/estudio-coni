import { z } from "zod"
import { FallaDeConfiguracion } from "@/lib/dominio/falla"
import { PausaDeProveedor } from "@/lib/dominio/pausas"
import { MaterialNoProcesable } from "@/lib/ingesta/falla-material"
import {
  FALTANTE_MAXIMO,
  HUECO_MAXIMO_SEGUNDOS,
  RELLENO_DEL_HUECO_SEGUNDOS,
  SEGUNDOS_POR_VENTANA,
  type Segmento,
  SOLAPE_SEGUNDOS,
  type Ventana,
} from "@/lib/ingesta/gemini-tramos"

// Gemini API, generateContent over REST (https://ai.google.dev/gemini-api/docs/generate-content/video-understanding,
// read 2026-12-09): a public YouTube link as `fileData`, clipped with `videoMetadata`. Plain fetch, no SDK.
export const MODELO_GEMINI = "gemini-3.8-flash"
const URL_GEMINI = `https://generativelanguage.googleapis.com/v1beta/models/${MODELO_GEMINI}:generateContent`
// The 2026-11-09 test took about 6 minutes per 45-minute request; a 20-minute window answers well within this.
const ESPERA_MS = 600_000
const ESPERA_CHEQUEO_MS = 15_000

export const MOTIVO_SIN_TRANSCRIPCION = "Gemini no pudo transcribir este video. Pega la transcripción."

// Estimate (worst case). Low media resolution is about 100 tokens per second of video (70 per frame at 1 fps plus 25
// of audio, per the docs); the instructions and known voices about 1500 per request. Output: speech is about 4 tokens
// per second and the JSON of each segment as much again, so 12 per second leaves room; thinking (billed as output)
// about 2000 per request.
const TOKENS_DE_ENTRADA_POR_SEGUNDO = 100
const TOKENS_DE_SALIDA_POR_SEGUNDO = 12
const TOKENS_FIJOS_DE_ENTRADA = 1500
const TOKENS_DE_PENSAMIENTO = 2000

export type VozConocida = { hablante: string; nombre: string | null; pista: string | null }
export type UsoDeGemini = { entrada: number; salida: number }
export type EntradaDeVentana = { idVideo: string; ventana: Ventana; vocesConocidas: readonly VozConocida[] }

/**
 * Price per million tokens: US$ 0.75 in and 3.75 out through 2026-12-31, double from 2027-01-01. The date is read in
 * UTC: Chile is behind UTC, so the higher price starts a few hours early here, never late.
 */
export function precioGemini(fecha: Date): { entradaPorMillon: number; salidaPorMillon: number } {
  return fecha.toISOString() < "2027-01-01"
    ? { entradaPorMillon: 0.75, salidaPorMillon: 3.75 }
    : { entradaPorMillon: 1.5, salidaPorMillon: 7.5 }
}

export function costoGemini(uso: UsoDeGemini, fecha: Date): number {
  const precio = precioGemini(fecha)
  return (uso.entrada * precio.entradaPorMillon + uso.salida * precio.salidaPorMillon) / 1_000_000
}

const PASO_DE_VENTANA = SEGUNDOS_POR_VENTANA - SOLAPE_SEGUNDOS

/**
 * The most a video of `segundos` can cost under the rules, at the date's price, rounded up to the cent. Every window
 * may be paid twice (an answer out of the window is asked again once). Gaps are asked again only while they add up to
 * a quarter of the duration or less (more fails the material first); each gap is longer than 90 s, so there are fewer
 * than a quarter over 90 of them, each padded 30 s on both sides and split in 20-minute windows; each of those may be
 * paid twice too.
 */
export function estimarGemini(segundos: number, fecha: Date): number {
  const ventanas = Math.max(1, Math.ceil((segundos - SOLAPE_SEGUNDOS) / PASO_DE_VENTANA))
  const segundosDeVentanas = segundos + (ventanas - 1) * SOLAPE_SEGUNDOS
  const faltanteMaximo = segundos * FALTANTE_MAXIMO
  const huecos = Math.max(0, Math.ceil(faltanteMaximo / HUECO_MAXIMO_SEGUNDOS) - 1)
  const segundosDeHuecos = huecos === 0 ? 0 : faltanteMaximo + huecos * 2 * RELLENO_DEL_HUECO_SEGUNDOS
  const ventanasDeHuecos = huecos === 0 ? 0 : huecos + Math.ceil(segundosDeHuecos / PASO_DE_VENTANA)
  const segundosPedidos = 2 * (segundosDeVentanas + segundosDeHuecos + (ventanasDeHuecos - huecos) * SOLAPE_SEGUNDOS)
  const pedidos = 2 * (ventanas + ventanasDeHuecos)
  const uso = {
    entrada: segundosPedidos * TOKENS_DE_ENTRADA_POR_SEGUNDO + pedidos * TOKENS_FIJOS_DE_ENTRADA,
    salida: segundosPedidos * TOKENS_DE_SALIDA_POR_SEGUNDO + pedidos * TOKENS_DE_PENSAMIENTO,
  }
  return Math.ceil(costoGemini(uso, fecha) * 100) / 100
}

const CAMPOS = ["inicio", "fin", "hablante", "nombre", "pista", "texto"] as const

const ESQUEMA_DE_RESPUESTA = {
  type: "OBJECT",
  properties: {
    segmentos: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          inicio: { type: "NUMBER" },
          fin: { type: "NUMBER" },
          hablante: { type: "STRING" },
          nombre: { type: "STRING", nullable: true },
          pista: { type: "STRING", nullable: true },
          texto: { type: "STRING" },
        },
        required: [...CAMPOS],
        propertyOrdering: [...CAMPOS],
      },
    },
  },
  required: ["segmentos"],
}

function instrucciones(ventana: Ventana, voces: readonly VozConocida[]): string {
  const { desde, hasta } = ventana
  const reglas = `Transcribe el tramo de este video que va del segundo ${desde} al segundo ${hasta}.

Reglas:
1. Transcribe cada palabra que se dice, en el idioma en que se dice. No resumas, no traduzcas y no inventes: si algo no se entiende, déjalo fuera.
2. Un segmento por cada turno de quien habla. Si un turno dura más de 30 segundos, divídelo en segmentos de 30 segundos o menos.
3. «inicio» y «fin» van en segundos contados desde el comienzo del video completo, no desde el comienzo del tramo: todos quedan entre ${desde} y ${hasta}.
4. «hablante» es una etiqueta estable: «Hablante 1», «Hablante 2», y así. La misma persona lleva siempre la misma etiqueta.
5. «nombre» es el nombre de la persona si aparece escrito en pantalla o alguien la presenta; si no, null.
6. «pista» es una línea que describe a la persona (su rol, de qué habla, cómo se presenta); si no hay nada que decir, null.`
  if (voces.length === 0) return reglas
  const lista = voces
    .map((v) => `- ${v.hablante}${v.nombre ? ` (${v.nombre})` : ""}${v.pista ? `: ${v.pista}` : ""}`)
    .join("\n")
  return `${reglas}

Estas voces ya aparecieron antes en el video. Si vuelven a hablar, usa exactamente su misma etiqueta; a una voz nueva dale el número que sigue:
${lista}`
}

/** The request body for one window; the canonical watch address, since Gemini's docs show that form. */
export function pedidoDeVentana(entrada: EntradaDeVentana): Record<string, unknown> {
  const { idVideo, ventana, vocesConocidas } = entrada
  return {
    contents: [
      {
        role: "user",
        parts: [
          {
            fileData: { fileUri: `https://www.youtube.com/watch?v=${idVideo}`, mimeType: "video/*" },
            videoMetadata: { startOffset: `${ventana.desde}s`, endOffset: `${ventana.hasta}s` },
          },
          { text: instrucciones(ventana, vocesConocidas) },
        ],
      },
    ],
    generationConfig: {
      responseMimeType: "application/json",
      responseSchema: ESQUEMA_DE_RESPUESTA,
      mediaResolution: "MEDIA_RESOLUTION_LOW",
      thinkingConfig: { thinkingLevel: "LOW" },
    },
  }
}

const Respuesta = z.object({
  promptFeedback: z.object({ blockReason: z.string().optional() }).optional(),
  candidates: z
    .array(
      z.object({
        content: z
          .object({
            parts: z.array(z.object({ text: z.string().optional(), thought: z.boolean().optional() })).optional(),
          })
          .optional(),
        finishReason: z.string().optional(),
      }),
    )
    .optional(),
  usageMetadata: z.object({
    promptTokenCount: z.number(),
    candidatesTokenCount: z.number().optional(),
    thoughtsTokenCount: z.number().optional(),
  }),
})

const SegmentoLeido = z
  .object({
    inicio: z.number().nonnegative(),
    fin: z.number().nonnegative(),
    hablante: z.string().trim().min(1),
    nombre: z.string().nullable(),
    pista: z.string().nullable(),
    texto: z.string(),
  })
  .refine((s) => s.inicio < s.fin, { message: "inicio debe ser menor que fin" })

const Transcripcion = z.object({ segmentos: z.array(SegmentoLeido) })

// Gemini stopped on its own rules: asking again gives the same answer, so Coni pastes the transcript.
const RAZONES_DE_BLOQUEO = new Set(["SAFETY", "RECITATION", "BLOCKLIST", "PROHIBITED_CONTENT", "SPII", "LANGUAGE"])

function sinLlave(texto: string, llave: string): string {
  return llave ? texto.split(llave).join("[llave]") : texto
}

const ErrorDeGoogle = z.object({
  error: z.object({
    status: z.string().optional(),
    message: z.string().optional(),
    details: z
      .array(
        z.object({
          reason: z.string().optional(),
          fieldViolations: z.array(z.object({ field: z.string(), description: z.string() })).optional(),
        }),
      )
      .optional(),
  }),
})

function leerError(cuerpo: string): { status: string | null; razon: string | null; mensaje: string | null } {
  let datos: unknown
  try {
    datos = JSON.parse(cuerpo)
  } catch {
    // Not JSON (a gateway page): nothing to read but the raw text, which the caller keeps.
    return { status: null, razon: null, mensaje: null }
  }
  const leido = ErrorDeGoogle.safeParse(datos)
  if (!leido.success) return { status: null, razon: null, mensaje: null }
  const { status, message, details } = leido.data.error
  // A 400 INVALID_ARGUMENT names the request fields Gemini refused: WAV needs them to fix the request.
  const campos = (details ?? []).flatMap((d) => d.fieldViolations ?? []).map((v) => `${v.field}: ${v.description}`)
  return {
    status: status ?? null,
    razon: details?.find((d) => d.reason)?.reason ?? null,
    mensaje: message === undefined ? null : [message, ...campos].join(" | "),
  }
}

/**
 * https://ai.google.dev/gemini-api/docs/generate-content/api-errors: 402 is depleted prepay credit (quota); a 400
 * FAILED_PRECONDITION is billing not enabled (payment); a refused key (400 API_KEY_INVALID, 401, 403) pauses Google
 * like the other providers' keys. 429, 408 and 5xx pass with time; any other 4xx is for WAV.
 */
function errorDeRespuesta(estado: number, cuerpoCrudo: string, llave: string): Error {
  const cuerpo = sinLlave(cuerpoCrudo, llave)
  const { status, razon, mensaje } = leerError(cuerpo)
  const detalle = `Gemini respondió HTTP ${estado}${status ? ` ${status}` : ""}: ${(mensaje ?? cuerpo).slice(0, 380) || "sin detalle"}`
  if (estado === 402) return new PausaDeProveedor("google", "cuota", detalle, estado)
  if (estado === 400 && status === "FAILED_PRECONDITION") return new PausaDeProveedor("google", "pago", detalle, estado)
  const llaveRechazada =
    estado === 401 ||
    estado === 403 ||
    (estado === 400 && (razon === "API_KEY_INVALID" || /api key not valid/i.test(mensaje ?? "")))
  if (llaveRechazada) return new PausaDeProveedor("google", "llave", detalle, estado)
  if (estado === 408 || estado === 429 || estado >= 500) return new Error(detalle)
  return new FallaDeConfiguracion(detalle)
}

async function pedir(llave: string, cuerpo: unknown, esperaMs: number): Promise<unknown> {
  let respuesta: Response
  try {
    respuesta = await fetch(URL_GEMINI, {
      method: "POST",
      headers: { "x-goog-api-key": llave, "Content-Type": "application/json" },
      body: JSON.stringify(cuerpo),
      signal: AbortSignal.timeout(esperaMs),
    })
  } catch (error) {
    // Network drops and timeouts are plain errors on purpose: they are retried. The cause keeps only its name, since
    // the error may carry the request headers.
    throw new Error("No pude conectar con Gemini.", { cause: error instanceof Error ? error.name : undefined })
  }
  if (!respuesta.ok) throw errorDeRespuesta(respuesta.status, await respuesta.text(), llave)
  try {
    return await respuesta.json()
  } catch (error) {
    if (error instanceof SyntaxError) throw new Error("Gemini devolvió una respuesta ilegible.", { cause: error })
    throw error
  }
}

/**
 * Transcribes one window of a public YouTube video. Times come back as Gemini wrote them (they should be absolute to
 * the video; the caller checks them against the window). Throws `PausaDeProveedor` for payment, quota or key,
 * `MaterialNoProcesable` when Gemini refuses the content, `FallaDeConfiguracion` for other refusals and a plain Error
 * (retried) for 429, 5xx, a dropped connection or an answer that is not the segments asked for.
 */
export async function transcribirVentana(
  deps: { llave: string },
  entrada: EntradaDeVentana,
): Promise<{ segmentos: Segmento[]; uso: UsoDeGemini }> {
  const leida = Respuesta.safeParse(await pedir(deps.llave, pedidoDeVentana(entrada), ESPERA_MS))
  if (!leida.success)
    throw new Error("Gemini devolvió una respuesta con un formato inesperado.", { cause: leida.error })
  const { promptFeedback, candidates, usageMetadata } = leida.data
  const candidato = candidates?.[0]
  const bloqueo = promptFeedback?.blockReason ?? candidato?.finishReason
  if (bloqueo && RAZONES_DE_BLOQUEO.has(bloqueo)) throw new MaterialNoProcesable(MOTIVO_SIN_TRANSCRIPCION)
  const texto = (candidato?.content?.parts ?? [])
    .filter((parte) => parte.thought !== true)
    .map((parte) => parte.text ?? "")
    .join("")
  let datos: unknown
  try {
    datos = JSON.parse(texto)
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error
    throw new Error(`Gemini devolvió una transcripción que no es JSON (${candidato?.finishReason ?? "sin motivo"}).`, {
      cause: error,
    })
  }
  const transcripcion = Transcripcion.safeParse(datos)
  if (!transcripcion.success) {
    throw new Error("Gemini devolvió segmentos que no sirven.", { cause: transcripcion.error })
  }
  return {
    segmentos: transcripcion.data.segmentos.filter((s) => s.texto.trim() !== ""),
    // Thinking is billed at the output price.
    uso: {
      entrada: usageMetadata.promptTokenCount,
      salida: (usageMetadata.candidatesTokenCount ?? 0) + (usageMetadata.thoughtsTokenCount ?? 0),
    },
  }
}

/** The pause check: one word of text with minimal thinking. Throws like `transcribirVentana` on a refusal. */
export async function probarGemini(llave: string): Promise<void> {
  await pedir(
    llave,
    {
      contents: [{ role: "user", parts: [{ text: "ok" }] }],
      generationConfig: { maxOutputTokens: 1, thinkingConfig: { thinkingLevel: "MINIMAL" } },
    },
    ESPERA_CHEQUEO_MS,
  )
}
