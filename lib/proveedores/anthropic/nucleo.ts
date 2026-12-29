import Anthropic from "@anthropic-ai/sdk"
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod"
import { z } from "zod"
import { Falla, FallaDeConfiguracion } from "@/lib/dominio/falla"
import { PausaDeProveedor } from "@/lib/dominio/pausas"

export type ModeloClaude = "claude-opus-5-5" | "claude-sonnet-5-5"

interface ConfigDeTarea {
  modelo: ModeloClaude
  effort: "low" | "medium"
  // Sonnet 5.5 answers 400 to `disabled`: `between_tools` is its off switch. Opus 5.5 gets no thinking field at all.
  thinking?: { type: "between_tools" }
}

/** Single source of truth: which model, effort and thinking each task uses. Cost and estimates read the model from here. */
export const MODELO_POR_TAREA = {
  escribirGuion: { modelo: "claude-opus-5-5", effort: "medium" },
  revisarConClaude: { modelo: "claude-opus-5-5", effort: "low" },
  // A carousel is written and judged like a script (design 2026-10-26, D3: the model scripts use today).
  escribirCarrusel: { modelo: "claude-opus-5-5", effort: "medium" },
  revisarCarrusel: { modelo: "claude-opus-5-5", effort: "low" },
  // One automatic shortening of the slides that do not fit (plan 2026-10-27, amendment 3): a small rewrite.
  acortarLaminas: { modelo: "claude-opus-5-5", effort: "low" },
  escribirFicha: { modelo: "claude-opus-5-5", effort: "low" },
  // Who speaks in each voice (change 5b-2): the card's model, as the plan says.
  proponerVoces: { modelo: "claude-opus-5-5", effort: "low" },
  // Where each speaker starts in a video's captions (change 5e): a long read that needs judgment, hence medium.
  separarTurnos: { modelo: "claude-opus-5-5", effort: "medium" },
  clasificarIdea: { modelo: "claude-sonnet-5-5", effort: "low" },
  clasificarEnPilares: { modelo: "claude-sonnet-5-5", effort: "low" },
  // The one-off proposal of pillars per network (spec 2026-11-04, section 3): a person reviews every line of it.
  proponerPilaresPorRed: { modelo: "claude-sonnet-5-5", effort: "low" },
  extraerAfirmaciones: { modelo: "claude-sonnet-5-5", effort: "low" },
  nombrarTemas: { modelo: "claude-sonnet-5-5", effort: "low" },
  escribirTeorias: { modelo: "claude-opus-5-5", effort: "medium" },
  // The Taller's options (change 21a): the teorías task's model, as the spec says.
  escribirOpcionesTaller: { modelo: "claude-opus-5-5", effort: "medium" },
  confirmarFusiones: { modelo: "claude-sonnet-5-5", effort: "low" },
  // Pairs of ideas by different authors (change 2a): many short judgments, like the merges.
  revisarParesDeDebate: { modelo: "claude-sonnet-5-5", effort: "low" },
  leerTextoEnImagenes: { modelo: "claude-sonnet-5-5", effort: "low" },
} as const satisfies Record<string, ConfigDeTarea>

type Tarea = keyof typeof MODELO_POR_TAREA
// Routes a declined request to the fallback Anthropic recommends for that refusal category.
const BETA_FALLBACK = "server-side-fallback-2026-07-01"
const MAX_TOKENS = 16_000

/** Claude declined, even after the fallback. A Falla so Coni reads it; its own class so callers can tell it from other Fallas. */
export class RechazoDeClaude extends Falla {
  constructor() {
    super("Claude no quiso escribir este guion. Prueba con otra idea.")
    this.name = "RechazoDeClaude"
  }
}

/** The answer hit `max_tokens`: asking again with the same request cuts it at the same place. */
export class RespuestaCortada extends Falla {
  constructor() {
    super("Claude se quedó sin espacio antes de terminar la respuesta.")
    this.name = "RespuestaCortada"
  }
}

// List prices, USD per million tokens. A cache write costs 1.25x the input price.
const PRECIOS: Record<ModeloClaude, { entrada: number; salida: number; lecturaCache: number }> = {
  "claude-opus-5-5": { entrada: 4, salida: 20, lecturaCache: 0.2 },
  "claude-sonnet-5-5": { entrada: 2, salida: 10, lecturaCache: 0.2 },
}
const FACTOR_ESCRITURA_CACHE = 1.25

/** The model whose prices apply to a response. One this file does not price bills as the dearest it knows. */
export function modeloQueCobra(servido: string): ModeloClaude {
  return servido === "claude-opus-5-5" || servido === "claude-sonnet-5-5" ? servido : "claude-opus-5-5"
}

export interface UsoClaude {
  input_tokens: number
  output_tokens: number
  cache_creation_input_tokens?: number | null
  cache_read_input_tokens?: number | null
}

/**
 * Cost in USD of one response. If a fallback model served it, that model bills at its own rates and the real
 * cost can be higher; the reservation's estimate leaves room for that.
 */
export function costoClaude(uso: UsoClaude, modelo: ModeloClaude): number {
  const precio = PRECIOS[modelo]
  const escritura = uso.cache_creation_input_tokens ?? 0
  const lectura = uso.cache_read_input_tokens ?? 0
  return (
    (uso.input_tokens * precio.entrada +
      uso.output_tokens * precio.salida +
      lectura * precio.lecturaCache +
      escritura * precio.entrada * FACTOR_ESCRITURA_CACHE) /
    1_000_000
  )
}

// Only the stable guide goes here, so every call of every piece reads the same cached prefix.
function sistemaCon(guia: string) {
  return [{ type: "text" as const, text: guia, cache_control: { type: "ephemeral" as const } }]
}

// https://platform.claude.com/docs/en/api/errors: an empty prepaid balance comes back as 400 invalid_request_error
// with this sentence, not as 402.
const SIN_SALDO = /credit balance is too low/i

/**
 * A rejected request can come back quoting what we sent, so Anthropic's own words stay out of errors and logs. The
 * request id finds them in the Claude Console.
 */
function describirRechazo(error: {
  status: number | undefined
  type: string | null
  requestID?: string | null
}): string {
  return [`HTTP ${error.status}`, error.type, error.requestID ? `pedido ${error.requestID}` : null]
    .filter(Boolean)
    .join(", ")
}

/**
 * Typed SDK errors only: a key or request the API rejects will not change on retry, anything else will. Payment, quota
 * and key failures pause Claude (spec 2026-11-07, decision 1; 402 is plan amendment A2). Exported for the closing
 * check of the maintenance task, which must classify the same way.
 */
export function traducirErrorDeClaude(error: unknown, modelo: ModeloClaude): unknown {
  if (error instanceof Anthropic.AuthenticationError || error instanceof Anthropic.PermissionDeniedError) {
    return new PausaDeProveedor(
      "claude",
      "llave",
      `Anthropic rechazó la llave o no le da permiso (HTTP ${error.status}).`,
      error.status,
    )
  }
  if (error instanceof Anthropic.APIError && error.status === 402) {
    return new PausaDeProveedor("claude", "pago", `Anthropic no pudo cobrar (${describirRechazo(error)}).`, 402)
  }
  if (error instanceof Anthropic.BadRequestError && SIN_SALDO.test(error.message)) {
    return new PausaDeProveedor(
      "claude",
      "cuota",
      `Anthropic dice que no queda saldo (${describirRechazo(error)}).`,
      400,
    )
  }
  if (error instanceof Anthropic.NotFoundError) {
    return new FallaDeConfiguracion(
      `Anthropic no encontró el modelo ${modelo} para esta cuenta (HTTP ${error.status}).`,
    )
  }
  if (error instanceof Anthropic.APIError && esRechazoDelPedido(error.status)) {
    return new FallaDeConfiguracion(`Anthropic rechazó el pedido (${describirRechazo(error)}).`)
  }
  // Without its cause: the parser quotes a stretch of the answer.
  if (error instanceof SyntaxError) return new Error("Anthropic devolvió una respuesta ilegible.")
  // Rate limits, 5xx, overload and connection failures keep their SDK class: plain errors Trigger.dev retries.
  return error
}

function esRechazoDelPedido(estado: number | undefined): boolean {
  return estado !== undefined && estado >= 400 && estado < 500 && estado !== 408 && estado !== 409 && estado !== 429
}

// A failure after Claude answered was billed all the same. The errors stay as they are (callers test their classes);
// what that answer cost is kept beside each one, for a caller that confirms a spend.
const COBROS = new WeakMap<object, { uso: UsoClaude; modelo: ModeloClaude }>()

/**
 * Keeps beside `error` what the answer behind it cost. For a check the caller runs on an answer `pedirJson` accepted
 * (ids that do not match, slides missing): that answer was billed all the same.
 */
export function marcarCobro<E extends object>(error: E, cobro: { uso: UsoClaude; modelo: ModeloClaude }): E {
  COBROS.set(error, cobro)
  return error
}

/** What the answer behind a failure of `pedirJson` cost; null when Claude never answered. */
export function cobroDeFalla(error: unknown): { uso: UsoClaude; modelo: ModeloClaude } | null {
  return typeof error === "object" && error !== null ? (COBROS.get(error) ?? null) : null
}

/**
 * A call that timed out or was aborted may have been answered, and billed, after we stopped waiting: nothing proves
 * it either way, so a caller that confirms a spend counts it as charged. A refused connection or a 5xx was not.
 */
export function quizaCobrada(error: unknown): boolean {
  return error instanceof Anthropic.APIConnectionTimeoutError || error instanceof Anthropic.APIUserAbortError
}

/** What a failure of `pedirJson` was billed, in USD; 0 when Claude never answered. */
export function costoDeFallaDeClaude(error: unknown): number {
  const cobro = cobroDeFalla(error)
  return cobro ? costoClaude(cobro.uso, cobro.modelo) : 0
}

/**
 * One structured call. It uses `create` and parses by hand because `parse` reads the answer before the caller can
 * look at `stop_reason`: a refusal that carries half a JSON would surface as a parsing error instead of a refusal.
 */
export async function pedirJson<S extends z.ZodType>(
  cliente: Anthropic,
  tarea: Tarea,
  pedido: {
    guia: string
    usuario: string | Anthropic.Beta.Messages.BetaContentBlockParam[]
    esquema: S
    /** False for a guide below the 1024-token cache minimum, where the marker buys nothing. */
    cachearGuia?: boolean
  },
): Promise<{ salida: z.infer<S>; uso: UsoClaude; modelo: string }> {
  const formato = betaZodOutputFormat(pedido.esquema)
  const config: ConfigDeTarea = MODELO_POR_TAREA[tarea]
  let respuesta: Anthropic.Beta.Messages.BetaMessage
  try {
    respuesta = await cliente.beta.messages.create({
      model: config.modelo,
      max_tokens: MAX_TOKENS,
      betas: [BETA_FALLBACK],
      fallbacks: "default",
      system: pedido.cachearGuia === false ? [{ type: "text", text: pedido.guia }] : sistemaCon(pedido.guia),
      messages: [{ role: "user", content: pedido.usuario }],
      output_config: { effort: config.effort, format: formato },
      ...(config.thinking ? { thinking: config.thinking } : {}),
    })
  } catch (error) {
    throw traducirErrorDeClaude(error, config.modelo)
  }
  const cobro = { uso: respuesta.usage, modelo: modeloQueCobra(respuesta.model) }
  const cobrada = <E extends Error>(error: E): E => marcarCobro(error, cobro)
  if (respuesta.stop_reason === "refusal") {
    throw cobrada(new RechazoDeClaude())
  }
  if (respuesta.stop_reason === "max_tokens") {
    throw cobrada(new RespuestaCortada())
  }
  // After a fallback, `content` holds what the declined model wrote (possibly half a JSON), a `fallback` block, and
  // then the answer of the model that served the request: only the last part is the answer.
  const respuestaFinal = respuesta.content.slice(respuesta.content.findLastIndex((b) => b.type === "fallback") + 1)
  const bloque = respuestaFinal.find((candidato) => candidato.type === "text")
  if (!bloque) {
    throw cobrada(new Error("Claude no devolvió una respuesta que se pueda leer."))
  }
  let crudo: unknown
  try {
    crudo = JSON.parse(bloque.text)
  } catch {
    // The parser's own message quotes a stretch of the answer, which can hold a material's text: only its size goes on.
    throw cobrada(
      new Error("Claude devolvió una respuesta que no tiene el formato pedido.", {
        cause: new Error(`La respuesta no es JSON (${bloque.text.length} caracteres)`),
      }),
    )
  }
  const lectura = pedido.esquema.safeParse(crudo)
  if (!lectura.success) {
    throw cobrada(
      new Error("Claude devolvió una respuesta que no tiene el formato pedido.", {
        cause: new Error(describirIncumplimientos(lectura.error.issues, crudo)),
      }),
    )
  }
  return { salida: lectura.data, uso: respuesta.usage, modelo: respuesta.model }
}

const MAXIMO_INCUMPLIMIENTOS_EN_LOG = 10
const MAXIMO_CARACTERES_DE_VALOR_EN_LOG = 60

/**
 * What can be said of a failing value. The error reaches Trigger's logs and an email to WAV, and Claude's answers quote
 * the material, which may name patients: a text is only measured, even one word where a closed list was expected.
 */
function describirValor(valor: unknown): string {
  if (typeof valor === "string") return `texto de ${valor.length} caracteres`
  if (Array.isArray(valor)) return `lista de ${valor.length}`
  if (typeof valor === "object" && valor !== null) return "un objeto"
  return String(valor)
}

/** Zod's message drops the value that failed; this says where it was and what it looked like, never its text. */
function describirIncumplimientos(issues: readonly z.core.$ZodIssue[], crudo: unknown): string {
  const lineas = issues.slice(0, MAXIMO_INCUMPLIMIENTOS_EN_LOG).map((issue) => {
    const valor = issue.path.reduce<unknown>(
      (actual, clave) => (typeof actual === "object" && actual !== null ? Reflect.get(actual, clave) : undefined),
      crudo,
    )
    const visto = describirValor(valor)
    return `${issue.path.join(".")}: ${issue.code}, valor recibido: ${visto}`
  })
  const restantes = issues.length - lineas.length
  return [...lineas, ...(restantes > 0 ? [`y ${restantes} más`] : [])].join("; ")
}

function sinAcentos(texto: string): string {
  return texto.normalize("NFD").replace(/\p{Diacritic}/gu, "")
}

/**
 * The SDK moves `enum` out of the JSON schema into the field's description (structured outputs do not enforce it), so
 * the model can answer "clínica" for "clinica". The enum stays strict in the schema we send and in what we accept;
 * this only cleans the value first: trim, lowercase, no accents, then the synonyms. A value that is still unknown
 * becomes `porDefecto` and is reported to `alCorregir`; without `porDefecto` it stays as is and fails validation.
 */
export function enumTolerante<const V extends readonly [string, ...string[]]>(
  valores: V,
  opciones: {
    sinonimos?: Record<string, V[number]>
    porDefecto?: V[number]
    alCorregir?: (crudo: string) => void
  } = {},
) {
  const { sinonimos = {}, porDefecto, alCorregir } = opciones
  return z.preprocess((valor) => {
    if (typeof valor !== "string") return valor
    const limpio = sinAcentos(valor.trim().toLowerCase())
    const exacto = valores.find((candidato) => candidato === limpio)
    if (exacto !== undefined) return exacto
    const sinonimo = sinonimos[limpio]
    if (sinonimo !== undefined) return sinonimo
    if (porDefecto === undefined) return valor
    alCorregir?.(valor.slice(0, MAXIMO_CARACTERES_DE_VALOR_EN_LOG))
    return porDefecto
  }, z.enum(valores))
}

/**
 * A nullable text answer that tolerates a missing key (an answer shaped before the field existed reads null). The
 * schema sent still requires it, as structured outputs want every key.
 */
export function textoONulo() {
  return z.preprocess((valor) => valor ?? null, z.string().nullable())
}

export function sumarUso(a: UsoClaude, b: UsoClaude): UsoClaude {
  return {
    input_tokens: a.input_tokens + b.input_tokens,
    output_tokens: a.output_tokens + b.output_tokens,
    cache_creation_input_tokens: (a.cache_creation_input_tokens ?? 0) + (b.cache_creation_input_tokens ?? 0),
    cache_read_input_tokens: (a.cache_read_input_tokens ?? 0) + (b.cache_read_input_tokens ?? 0),
  }
}

/** Names are shown to Coni and the guides ban em dashes: whatever Claude writes, none gets through. */
export function sinRaya(texto: string): string {
  return texto.replace(/\s*[—–]\s*/g, ", ").trim()
}
