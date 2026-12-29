import { z } from "zod"
import type { PuntajeDeReranker } from "@/lib/dominio/buscador"
import { FallaDeConfiguracion } from "@/lib/dominio/falla"
import type { ModeloDeHuellas } from "@/lib/dominio/parecido"
import { PausaDeProveedor } from "@/lib/dominio/pausas"

const URL_EMBEDDINGS = "https://api.voyageai.com/v1/embeddings"
const URL_RERANK = "https://api.voyageai.com/v1/rerank"
const ESPERA_MS = 60_000

export const DIMENSIONES = 1024
// List prices in USD per million tokens (docs.voyageai.com/docs/pricing, read 2026-11-09; voyage-4 includes 200M free
// tokens). Check them against the account's plan before trusting an estimate.
const USD_POR_MILLON_DE_TOKENS: Record<ModeloDeHuellas, number> = { "voyage-3.5": 0.06, "voyage-4": 0.06 }

/** Change 1-A, decision 2: Voyage's recommended reranker. */
export const MODELO_RERANKER = "rerank-3"
// docs.voyageai.com/docs/pricing, read 2026-12-21: US$ 0.05 per million tokens, the first 200M free per account.
const USD_POR_MILLON_RERANKER = 0.05

const Respuesta = z.object({
  data: z.array(z.object({ embedding: z.array(z.number()), index: z.number() })),
  usage: z.object({ total_tokens: z.number() }),
})

// The REST answer names the list `data`; `results` is only the Python SDK's name for it.
const RespuestaDeReranker = z.object({
  data: z.array(z.object({ index: z.number().int().nonnegative(), relevance_score: z.number() })),
  usage: z.object({ total_tokens: z.number() }),
})

function sinLlave(texto: string, clave: string): string {
  return clave ? texto.split(clave).join("[llave]") : texto
}

/** 4xx other than "too early" and "too many requests" will not change by retrying: they are for WAV. */
function esErrorDeConfiguracion(estado: number): boolean {
  return estado >= 400 && estado < 500 && estado !== 408 && estado !== 429
}

/** Cost in USD of embedding `tokens` tokens with `modelo`. */
export function costoVoyage(tokens: number, modelo: ModeloDeHuellas): number {
  return (tokens / 1_000_000) * USD_POR_MILLON_DE_TOKENS[modelo]
}

/** For estimates made before the model is read: the dearest model, so a reservation never falls short. */
export function costoVoyagePeorCaso(tokens: number): number {
  return (tokens / 1_000_000) * Math.max(...Object.values(USD_POR_MILLON_DE_TOKENS))
}

/** Cost in USD of a rerank that used `tokens` tokens (the query counts once per document). */
export function costoReranker(tokens: number): number {
  return (tokens / 1_000_000) * USD_POR_MILLON_RERANKER
}

const esCorte = (error: unknown): boolean =>
  error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError")

/**
 * Network drops and timeouts are plain errors on purpose: they can be retried. The cause keeps only the error's name
 * because the error may carry the request headers.
 */
function sinConexion(error: unknown): Error {
  return new Error("No pude conectar con Voyage.", { cause: error instanceof Error ? error.name : undefined })
}

/** One POST to Voyage with the error mapping of spec 2026-11-07; answers the parsed JSON. */
async function pedirAVoyage(url: string, clave: string, cuerpo: object, esperaMs: number): Promise<unknown> {
  const senal = AbortSignal.timeout(esperaMs)
  let respuesta: Response
  try {
    respuesta = await fetch(url, {
      method: "POST",
      headers: { Authorization: `Bearer ${clave}`, "Content-Type": "application/json" },
      body: JSON.stringify(cuerpo),
      signal: senal,
    })
  } catch (error) {
    throw sinConexion(error)
  }
  // The wait covers the body too: a body that stops arriving is a dropped connection, not a hang.
  const leer = <T>(lectura: Promise<T>): Promise<T> =>
    Promise.race([
      lectura,
      new Promise<never>((_, rechazar) => {
        if (senal.aborted) rechazar(senal.reason)
        senal.addEventListener("abort", () => rechazar(senal.reason), { once: true })
      }),
    ]).catch((error: unknown) => {
      if (esCorte(error)) throw sinConexion(error)
      throw error
    })
  if (!respuesta.ok) {
    const cuerpo = sinLlave(await leer(respuesta.text()), clave)
    const mensaje = `Voyage respondió HTTP ${respuesta.status}: ${cuerpo.slice(0, 300) || "sin detalle"}`
    // Spec 2026-11-07, decision 1 (402 kept although https://docs.voyageai.com/docs/error-codes lists none, plan A3).
    if (respuesta.status === 402) throw new PausaDeProveedor("voyage", "pago", mensaje, 402)
    if (respuesta.status === 401 || respuesta.status === 403) {
      throw new PausaDeProveedor("voyage", "llave", mensaje, respuesta.status)
    }
    // Any other answer can quote the texts we sent, which come from the materials: only its size goes on.
    const medido = `Voyage respondió HTTP ${respuesta.status} (${cuerpo.length} caracteres)`
    throw esErrorDeConfiguracion(respuesta.status) ? new FallaDeConfiguracion(medido) : new Error(medido)
  }
  try {
    return await leer(respuesta.json())
  } catch (error) {
    // Without its cause: the parser quotes a stretch of the answer.
    if (error instanceof SyntaxError) throw new Error("Voyage devolvió una respuesta ilegible.")
    throw error
  }
}

/** Embeds `textos` with Voyage. Cards are `document`; a search text is a `query`. */
export async function embeber(entrada: {
  clave: string
  textos: string[]
  tipo: "document" | "query"
  modelo: ModeloDeHuellas
  /** A screen search waits less than a background job (change 1-A). */
  esperaMs?: number
}): Promise<{ vectores: number[][]; tokens: number }> {
  const { clave, textos, tipo, modelo, esperaMs = ESPERA_MS } = entrada
  // Both models default to 1024; asking for it keeps a future default from breaking the vector(1024) columns.
  const datos = await pedirAVoyage(
    URL_EMBEDDINGS,
    clave,
    { input: textos, model: modelo, input_type: tipo, output_dimension: DIMENSIONES },
    esperaMs,
  )
  const leido = Respuesta.safeParse(datos)
  if (!leido.success)
    throw new Error("Voyage devolvió una respuesta con un formato inesperado.", { cause: leido.error })
  const vectores = [...leido.data.data].sort((a, b) => a.index - b.index).map((d) => d.embedding)
  if (vectores.length !== textos.length) {
    throw new Error(`Voyage devolvió ${vectores.length} vectores para ${textos.length} textos.`)
  }
  if (vectores.some((v) => v.length !== DIMENSIONES)) {
    throw new Error(`Voyage devolvió un vector que no tiene ${DIMENSIONES} dimensiones.`)
  }
  return { vectores, tokens: leido.data.usage.total_tokens }
}

/** Scores every document against the query with rerank-3 (change 1-A). Long documents are truncated, not refused. */
export async function reordenar(entrada: {
  clave: string
  consulta: string
  documentos: string[]
  esperaMs?: number
}): Promise<{ puntajes: PuntajeDeReranker[]; tokens: number }> {
  const { clave, consulta, documentos, esperaMs = ESPERA_MS } = entrada
  // Nothing to order: no call and nothing to pay.
  if (documentos.length === 0) return { puntajes: [], tokens: 0 }
  const datos = await pedirAVoyage(
    URL_RERANK,
    clave,
    { query: consulta, documents: documentos, model: MODELO_RERANKER, top_k: documentos.length, truncation: true },
    esperaMs,
  )
  const leido = RespuestaDeReranker.safeParse(datos)
  if (!leido.success)
    throw new Error("Voyage devolvió una respuesta con un formato inesperado.", { cause: leido.error })
  if (leido.data.data.some(({ index }) => index >= documentos.length)) {
    throw new Error("Voyage devolvió un puntaje para un texto que no le mandé.")
  }
  return {
    puntajes: leido.data.data.map(({ index, relevance_score }) => ({ indice: index, puntaje: relevance_score })),
    tokens: leido.data.usage.total_tokens,
  }
}
