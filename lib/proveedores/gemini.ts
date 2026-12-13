import { z } from "zod"
import { reloj } from "@/lib/dominio/biblioteca/minutos-faltantes"
import { FallaDeConfiguracion } from "@/lib/dominio/falla"
import { PausaDeProveedor } from "@/lib/dominio/pausas"
import { MaterialNoProcesable } from "@/lib/ingesta/falla-material"
import {
  FALTANTE_MAXIMO,
  HUECO_MAXIMO_SEGUNDOS,
  type NombreEnPantalla,
  RELLENO_DEL_HUECO_SEGUNDOS,
  SEGUNDOS_POR_VENTANA,
  type Segmento,
  SOLAPE_SEGUNDOS,
  type Ventana,
  type VozConocida,
} from "@/lib/ingesta/gemini-tramos"

// Gemini API, generateContent over REST (https://ai.google.dev/gemini-api/docs/generate-content/video-understanding,
// read 2026-12-09): a public YouTube link as `fileData`, clipped with `videoMetadata`. Plain fetch, no SDK.
export const MODELO_GEMINI = "gemini-3.8-flash"
const URL_GEMINI = `https://generativelanguage.googleapis.com/v1beta/models/${MODELO_GEMINI}:generateContent`
// The 2026-11-09 test took about 6 minutes per 45-minute request; a 20-minute window answers well within this.
export const ESPERA_GEMINI_MS = 600_000
const ESPERA_CHEQUEO_MS = 15_000

export const MOTIVO_SIN_TRANSCRIPCION = "Gemini no pudo transcribir este video. Pega la transcripción."
export const MOTIVO_VIDEO_RECHAZADO = "Gemini no pudo leer este video. Pega la transcripción."

/**
 * Gemini answered HTTP 200, so the request was billed, but the answer cannot be used: not JSON, cut at MAX_TOKENS,
 * segments out of schema or an unexpected shape. `uso` is null when the answer does not even say what it used.
 * Asking again would most likely pay for the same answer, so the run is not retried on its own.
 */
export class RespuestaInservibleDeGemini extends Error {
  constructor(
    mensaje: string,
    readonly uso: UsoDeGemini | null,
    opciones?: { cause?: unknown },
  ) {
    super(mensaje, opciones)
    this.name = "RespuestaInservibleDeGemini"
  }
}

/**
 * No answer came back. A timeout or an abort may still have been answered, and billed, after we stopped waiting; a
 * refused connection was not. Either way the run is retried.
 */
export class SinRespuestaDeGemini extends Error {
  constructor(
    readonly quizaCobrada: boolean,
    causa: string | undefined,
  ) {
    super("No pude conectar con Gemini.", { cause: causa })
    this.name = "SinRespuestaDeGemini"
  }

  /** The cause keeps only its name: the error may carry the request headers, with the key. */
  static desde(error: unknown): SinRespuestaDeGemini {
    const nombre = error instanceof Error ? error.name : undefined
    return new SinRespuestaDeGemini(nombre === "TimeoutError" || nombre === "AbortError", nombre)
  }
}

/**
 * Gemini refused this video (age or region restricted, an argument it does not take for it, a location it does not
 * serve): the material fails with Coni's text and WAV gets `detalle`, the API's full answer.
 */
export class RechazoDeVideoDeGemini extends MaterialNoProcesable {
  constructor(
    readonly detalle: string,
    readonly http: number,
  ) {
    super(MOTIVO_VIDEO_RECHAZADO)
    this.name = "RechazoDeVideoDeGemini"
  }
}

// Estimate (worst case). Low media resolution is about 100 tokens per second of video (70 per frame at 1 fps plus 25
// of audio, per the docs); the instructions and known voices about 1500 per request. Output: speech is about 4 tokens
// per second and the JSON of each segment as much again, so 12 per second leaves room; thinking (billed as output)
// about 2000 per request.
const TOKENS_DE_ENTRADA_POR_SEGUNDO = 100
const TOKENS_DE_SALIDA_POR_SEGUNDO = 12
const TOKENS_FIJOS_DE_ENTRADA = 1500
const TOKENS_DE_PENSAMIENTO = 2000

export type { VozConocida }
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

/**
 * What a failed window was billed. An answer Gemini sent and nobody can use costs what it says it used (the reservation
 * when it does not say); a timeout keeps the reservation, since it may have been answered and billed after we stopped
 * waiting; anything else (a refusal, a 5xx, a refused connection) was not billed.
 */
export function cobroDeFallaDeGemini(error: unknown, reservadoUsd: number, fecha: Date): number {
  if (error instanceof RespuestaInservibleDeGemini) return error.uso ? costoGemini(error.uso, fecha) : reservadoUsd
  if (error instanceof SinRespuestaDeGemini && error.quizaCobrada) return reservadoUsd
  return 0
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

/**
 * The most one request for a window of `segundos` can cost, rounded up to the cent: what each window reserves, and what
 * a failure that may have been billed without saying its usage is charged. `estimarGemini` is only for the estimate
 * Coni sees.
 */
export function estimarPedidoGemini(segundos: number, fecha: Date): number {
  const uso = {
    entrada: segundos * TOKENS_DE_ENTRADA_POR_SEGUNDO + TOKENS_FIJOS_DE_ENTRADA,
    salida: segundos * TOKENS_DE_SALIDA_POR_SEGUNDO + TOKENS_DE_PENSAMIENTO,
  }
  return Math.ceil(costoGemini(uso, fecha) * 100) / 100
}

const CAMPOS = ["inicio", "fin", "hablante", "nombre", "pista", "texto"] as const
const CAMPOS_EN_PANTALLA = ["nombre", "rol", "hablante"] as const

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
    enPantalla: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          nombre: { type: "STRING" },
          rol: { type: "STRING", nullable: true },
          hablante: { type: "STRING", nullable: true },
        },
        required: [...CAMPOS_EN_PANTALLA],
        propertyOrdering: [...CAMPOS_EN_PANTALLA],
      },
    },
  },
  required: ["segmentos", "enPantalla"],
}

function proximoNumero(voces: readonly VozConocida[]): number {
  const numeros = voces.map((v) => Number(/^Hablante (\d+)$/.exec(v.hablante)?.[1] ?? 0))
  return Math.max(voces.length, ...numeros) + 1
}

function instrucciones(ventana: Ventana, voces: readonly VozConocida[]): string {
  const { desde, hasta } = ventana
  const reglas = `Transcribe el tramo de este video que va del segundo ${desde} al segundo ${hasta}.

Reglas:
1. Transcribe cada palabra que se dice, en el idioma en que se dice. No resumas, no traduzcas y no inventes: si algo no se entiende, déjalo fuera.
2. Un segmento por cada turno de quien habla. Si un turno dura más de 30 segundos, divídelo en segmentos de 30 segundos o menos.
3. «inicio» y «fin» van en segundos contados desde el comienzo del video completo, no desde el comienzo del tramo: todos quedan entre ${desde} y ${hasta}.
4. «hablante» es una etiqueta: «Hablante 1», «Hablante 2», y así. En este tramo, la misma persona lleva siempre la misma etiqueta.
5. «nombre» es el nombre de la persona si aparece escrito en pantalla o alguien la presenta; si no, null.
6. «pista» es una línea que describe a la persona (su rol, de qué habla, cómo se presenta); si no hay nada que decir, null.
7. «enPantalla» lista cada nombre de persona escrito en pantalla en este tramo (rótulos, tarjetas de título, diapositivas), una vez: «rol» es su cargo o rol si aparece escrito (si no, null) y «hablante» es la etiqueta de quien lleva ese nombre solo si lo sabes con seguridad (si no, null). Si no hay nombres en pantalla, una lista vacía.`
  if (voces.length === 0) return reglas
  const lista = voces
    .map(
      (v) =>
        `- ${v.hablante}${v.nombre ? ` (${v.nombre})` : ""}: ${v.pista ? `${v.pista.replace(/\.$/, "")}. ` : ""}` +
        `Habló de ${reloj(v.desde)} a ${reloj(v.hasta)}. Dijo, por ejemplo: «${v.muestra}»`,
    )
    .join("\n")
  // Reusing a label for someone else merges two people, which the voices step cannot see; a split it can (Coni merges).
  return `${reglas}

Estas etiquetas ya se usaron antes en el video. Usa una solo si la voz es claramente esa misma persona: la misma voz, y coherente con su rol y con lo que dijo antes. Si dudas, o si es otra persona, usa una etiqueta nueva; la próxima es «Hablante ${proximoNumero(voces)}». Separar a una persona en dos etiquetas se corrige después; juntar a dos personas en una sola etiqueta no.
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

const NombreLeido = z.object({
  nombre: z.string().trim(),
  rol: z.string().trim().nullable(),
  hablante: z.string().trim().nullable(),
})

// The names on screen are a hint for the voices step: a missing or odd list never costs the window's transcription.
const Transcripcion = z.object({ segmentos: z.array(SegmentoLeido), enPantalla: z.array(NombreLeido).catch([]) })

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

/** Reasons and messages that blame the key itself: only these pause Google for its key. */
const esDeLaLlave = (razon: string | null, mensaje: string | null) =>
  (razon !== null && (razon.startsWith("API_KEY_") || razon === "SERVICE_DISABLED")) || /api key/i.test(mensaje ?? "")

/**
 * https://ai.google.dev/gemini-api/docs/generate-content/api-errors: 402 is depleted prepay credit (quota); a 400
 * FAILED_PRECONDITION about billing is payment; 401, or a 400/403 that blames the key, pauses Google like the other
 * providers' keys. Any other 400 or 403 is about this video (age or region, an argument it does not take, a location
 * it does not serve): only the material fails. 429, 408 and 5xx pass with time; any other 4xx is for WAV. The
 * staging paid test confirms this split (TRASPASO, change 5c).
 */
function errorDeRespuesta(estado: number, cuerpoCrudo: string, llave: string): Error {
  const cuerpo = sinLlave(cuerpoCrudo, llave)
  const { status, razon, mensaje } = leerError(cuerpo)
  const detalle = `Gemini respondió HTTP ${estado}${status ? ` ${status}` : ""}: ${(mensaje ?? cuerpo).slice(0, 380) || "sin detalle"}`
  if (estado === 402) return new PausaDeProveedor("google", "cuota", detalle, estado)
  if (estado === 400 && status === "FAILED_PRECONDITION" && /billing/i.test(mensaje ?? cuerpo)) {
    return new PausaDeProveedor("google", "pago", detalle, estado)
  }
  if (estado === 401 || ((estado === 400 || estado === 403) && esDeLaLlave(razon, mensaje))) {
    return new PausaDeProveedor("google", "llave", detalle, estado)
  }
  if (estado === 400 || estado === 403) return new RechazoDeVideoDeGemini(detalle, estado)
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
    throw SinRespuestaDeGemini.desde(error)
  }
  if (!respuesta.ok) throw errorDeRespuesta(respuesta.status, await respuesta.text(), llave)
  try {
    return await respuesta.json()
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new RespuestaInservibleDeGemini("Gemini devolvió una respuesta ilegible.", null, { cause: error })
    }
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
): Promise<{ segmentos: Segmento[]; enPantalla: NombreEnPantalla[]; uso: UsoDeGemini }> {
  const crudo = await pedir(deps.llave, pedidoDeVentana(entrada), ESPERA_GEMINI_MS)
  const uso = usoDe(crudo)
  const inservible = (mensaje: string, causa?: unknown) =>
    new RespuestaInservibleDeGemini(mensaje, uso, causa === undefined ? undefined : { cause: causa })
  const leida = Respuesta.safeParse(crudo)
  if (!leida.success) throw inservible("Gemini devolvió una respuesta con un formato inesperado.", leida.error)
  const { promptFeedback, candidates } = leida.data
  const candidato = candidates?.[0]
  const bloqueo = promptFeedback?.blockReason ?? candidato?.finishReason
  if (bloqueo && RAZONES_DE_BLOQUEO.has(bloqueo)) throw new MaterialNoProcesable(MOTIVO_SIN_TRANSCRIPCION)
  // A cut answer may still parse (an empty list closed early): it is never what was asked.
  if (candidato?.finishReason === "MAX_TOKENS") throw inservible("Gemini cortó la transcripción (MAX_TOKENS).")
  const texto = (candidato?.content?.parts ?? [])
    .filter((parte) => parte.thought !== true)
    .map((parte) => parte.text ?? "")
    .join("")
  let datos: unknown
  try {
    datos = JSON.parse(texto)
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error
    throw inservible(
      `Gemini devolvió una transcripción que no es JSON (${candidato?.finishReason ?? "sin motivo"}).`,
      error,
    )
  }
  const transcripcion = Transcripcion.safeParse(datos)
  if (!transcripcion.success) throw inservible("Gemini devolvió segmentos que no sirven.", transcripcion.error)
  return {
    segmentos: transcripcion.data.segmentos.filter((s) => s.texto.trim() !== ""),
    enPantalla: transcripcion.data.enPantalla
      .filter((n) => n.nombre !== "")
      .map((n) => ({ nombre: n.nombre, rol: n.rol || null, hablante: n.hablante || null })),
    uso: uso ?? { entrada: 0, salida: 0 },
  }
}

const Uso = z.object({
  usageMetadata: z.object({
    promptTokenCount: z.number(),
    candidatesTokenCount: z.number().optional(),
    thoughtsTokenCount: z.number().optional(),
  }),
})

/** What the answer says it used; thinking is billed at the output price. Null when it does not say. */
function usoDe(crudo: unknown): UsoDeGemini | null {
  const leido = Uso.safeParse(crudo)
  if (!leido.success) return null
  const { promptTokenCount, candidatesTokenCount, thoughtsTokenCount } = leido.data.usageMetadata
  return { entrada: promptTokenCount, salida: (candidatesTokenCount ?? 0) + (thoughtsTokenCount ?? 0) }
}

/**
 * The pause check: one word of text with minimal thinking. Throws like `transcribirVentana` on a refusal, except that
 * with no video a 400 or 403 can only be about the key.
 */
export async function probarGemini(llave: string): Promise<void> {
  try {
    await pedir(
      llave,
      {
        contents: [{ role: "user", parts: [{ text: "ok" }] }],
        generationConfig: { maxOutputTokens: 1, thinkingConfig: { thinkingLevel: "MINIMAL" } },
      },
      ESPERA_CHEQUEO_MS,
    )
  } catch (error) {
    if (error instanceof RechazoDeVideoDeGemini) {
      throw new PausaDeProveedor("google", "llave", error.detalle, error.http)
    }
    throw error
  }
}
