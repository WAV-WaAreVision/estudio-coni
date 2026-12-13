// @vitest-environment node
import { HttpResponse, http } from "msw"
import { describe, expect, it } from "vitest"
import { FallaDeConfiguracion } from "@/lib/dominio/falla"
import { PausaDeProveedor } from "@/lib/dominio/pausas"
import { MaterialNoProcesable } from "@/lib/ingesta/falla-material"
import { type Segmento, vocesConocidasDe } from "@/lib/ingesta/gemini-tramos"
import {
  cobroDeFallaDeGemini,
  costoGemini,
  estimarGemini,
  estimarPedidoGemini,
  MODELO_GEMINI,
  pedidoDeVentana,
  precioGemini,
  RechazoDeVideoDeGemini,
  RespuestaInservibleDeGemini,
  SinRespuestaDeGemini,
  transcribirVentana,
} from "@/lib/proveedores/gemini"
import { servidor } from "../msw"

const URL_GEMINI = "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent"
const LLAVE = "llave-de-gemini-de-prueba"
const ID = "z2TSHNK8fY8"
const VENTANA = { numero: 2, desde: 1140, hasta: 2340 }
const VOCES = [
  {
    hablante: "Hablante 1",
    nombre: "Rebecca Brendel",
    pista: "Moderadora, presenta a los panelistas",
    desde: 0,
    hasta: 1140,
    muestra: "Bienvenidos al panel.",
  },
  {
    hablante: "Hablante 2",
    nombre: null,
    pista: "Psiquiatra, habla de terapia virtual",
    desde: 120,
    hasta: 1110,
    muestra: "La terapia virtual llegó para quedarse.",
  },
]

const INSTRUCCIONES = `Transcribe el tramo de este video que va del segundo 1140 al segundo 2340.

Reglas:
1. Transcribe cada palabra que se dice, en el idioma en que se dice. No resumas, no traduzcas y no inventes: si algo no se entiende, déjalo fuera.
2. Un segmento por cada turno de quien habla. Si un turno dura más de 30 segundos, divídelo en segmentos de 30 segundos o menos.
3. «inicio» y «fin» van en segundos contados desde el comienzo del video completo, no desde el comienzo del tramo: todos quedan entre 1140 y 2340.
4. «hablante» es una etiqueta: «Hablante 1», «Hablante 2», y así. En este tramo, la misma persona lleva siempre la misma etiqueta.
5. «nombre» es el nombre de la persona si aparece escrito en pantalla o alguien la presenta; si no, null.
6. «pista» es una línea que describe a la persona (su rol, de qué habla, cómo se presenta); si no hay nada que decir, null.
7. «enPantalla» lista cada nombre de persona escrito en pantalla en este tramo (rótulos, tarjetas de título, diapositivas), una vez: «rol» es su cargo o rol si aparece escrito (si no, null) y «hablante» es la etiqueta de quien lleva ese nombre solo si lo sabes con seguridad (si no, null). Si no hay nombres en pantalla, una lista vacía.

Estas etiquetas ya se usaron antes en el video. Usa una solo si la voz es claramente esa misma persona: la misma voz, y coherente con su rol y con lo que dijo antes. Si dudas, o si es otra persona, usa una etiqueta nueva; la próxima es «Hablante 3». Separar a una persona en dos etiquetas se corrige después; juntar a dos personas en una sola etiqueta no.
- Hablante 1 (Rebecca Brendel): Moderadora, presenta a los panelistas. Habló de 0:00 a 19:00. Dijo, por ejemplo: «Bienvenidos al panel.»
- Hablante 2: Psiquiatra, habla de terapia virtual. Habló de 2:00 a 18:30. Dijo, por ejemplo: «La terapia virtual llegó para quedarse.»`

const SEGMENTOS = [
  {
    inicio: 1150,
    fin: 1175.5,
    hablante: "Hablante 2",
    nombre: "Marlynn Wei",
    pista: "Psiquiatra",
    texto: "Hola a todos.",
  },
  { inicio: 1176, fin: 1200, hablante: "Hablante 1", nombre: null, pista: null, texto: "Gracias, Marlynn." },
]

function respuesta(texto: string, extra: Record<string, unknown> = {}) {
  return {
    candidates: [{ content: { role: "model", parts: [{ text: texto }] }, finishReason: "STOP" }],
    usageMetadata: {
      promptTokenCount: 120_000,
      candidatesTokenCount: 9000,
      thoughtsTokenCount: 1000,
      totalTokenCount: 130_000,
    },
    ...extra,
  }
}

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

const transcribir = () => transcribirVentana({ llave: LLAVE }, { idVideo: ID, ventana: VENTANA, vocesConocidas: VOCES })

describe("pedidoDeVentana", () => {
  it("asks for the window of the public video, low media resolution and the segments as JSON", () => {
    expect(pedidoDeVentana({ idVideo: ID, ventana: VENTANA, vocesConocidas: VOCES })).toEqual({
      contents: [
        {
          role: "user",
          parts: [
            {
              fileData: { fileUri: "https://www.youtube.com/watch?v=z2TSHNK8fY8", mimeType: "video/*" },
              videoMetadata: { startOffset: "1140s", endOffset: "2340s" },
            },
            { text: INSTRUCCIONES },
          ],
        },
      ],
      generationConfig: {
        responseMimeType: "application/json",
        responseSchema: {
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
                required: ["inicio", "fin", "hablante", "nombre", "pista", "texto"],
                propertyOrdering: ["inicio", "fin", "hablante", "nombre", "pista", "texto"],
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
                required: ["nombre", "rol", "hablante"],
                propertyOrdering: ["nombre", "rol", "hablante"],
              },
            },
          },
          required: ["segmentos", "enPantalla"],
        },
        mediaResolution: "MEDIA_RESOLUTION_LOW",
        thinkingConfig: { thinkingLevel: "LOW" },
      },
    })
  })

  it("describes the host of window 1 as such to window 2, so a new panelist gets a new label (staging Keynote Panel)", () => {
    // Shaped like the stored windows of the staging test: the host only opens the event and hands over to Carolyn.
    const ventana1: Segmento[] = [
      {
        inicio: 0,
        fin: 28,
        hablante: "Hablante 1",
        nombre: null,
        pista: "Anfitrión del evento",
        texto: "Good morning and welcome to the keynote panel on the future of mental health care.",
      },
      {
        inicio: 28,
        fin: 60,
        hablante: "Hablante 1",
        nombre: null,
        pista: null,
        texto: "Please join me in welcoming our moderator, Carolyn. Come on up.",
      },
      ...Array.from({ length: 38 }, (_, i) => ({
        inicio: 60 + i * 30,
        fin: 90 + i * 30,
        hablante: i % 2 === 0 ? "Hablante 2" : "Hablante 3",
        nombre: i % 2 === 0 ? "Carolyn" : "Ehsan",
        pista: i % 2 === 0 ? "Moderadora del panel" : "Panelista",
        texto: i % 2 === 0 ? "Let me turn to our panel." : "Access is the main problem.",
      })),
    ]
    const texto = JSON.stringify(
      pedidoDeVentana({
        idVideo: ID,
        ventana: { numero: 2, desde: 1140, hasta: 2340 },
        vocesConocidas: vocesConocidasDe(ventana1),
      }),
    )
    expect(texto).toContain(
      "- Hablante 1: Anfitrión del evento. Habló de 0:00 a 1:00. Dijo, por ejemplo: «Good morning and welcome to the keynote panel",
    )
    expect(texto).toContain("Come on up.")
    expect(texto).toContain("Usa una solo si la voz es claramente esa misma persona")
    expect(texto).toContain("la próxima es «Hablante 4»")
    expect(texto).toContain("juntar a dos personas en una sola etiqueta no")
    expect(texto).not.toContain("usa exactamente su misma etiqueta")
  })

  it("leaves the known voices out of the first window", () => {
    const pedido = pedidoDeVentana({ idVideo: ID, ventana: { numero: 1, desde: 0, hasta: 1200 }, vocesConocidas: [] })
    const texto = JSON.stringify(pedido)
    expect(texto).not.toContain("ya aparecieron")
    expect(texto).toContain('"startOffset":"0s"')
  })
})

describe("transcribirVentana", () => {
  it("posts to the model with the key in a header and answers the segments and the usage", async () => {
    const pedidos = responder(respuesta(JSON.stringify({ segmentos: SEGMENTOS })))

    const r = await transcribir()

    expect(MODELO_GEMINI).toBe("gemini-3.8-flash")
    expect(pedidos).toHaveLength(1)
    expect(pedidos[0]?.cabeceras.get("x-goog-api-key")).toBe(LLAVE)
    expect(pedidos[0]?.cuerpo).toEqual(pedidoDeVentana({ idVideo: ID, ventana: VENTANA, vocesConocidas: VOCES }))
    expect(r.segmentos).toEqual(SEGMENTOS)
    // Thinking is billed as output.
    expect(r.uso).toEqual({ entrada: 120_000, salida: 10_000 })
  })

  it("reads the names shown on screen, and none when the answer leaves them out", async () => {
    responder(
      respuesta(
        JSON.stringify({
          segmentos: SEGMENTOS,
          enPantalla: [
            { nombre: "Vaile Wright", rol: "Senior Director, APA", hablante: null },
            { nombre: " ", rol: null, hablante: null },
          ],
        }),
      ),
    )
    expect((await transcribir()).enPantalla).toEqual([
      { nombre: "Vaile Wright", rol: "Senior Director, APA", hablante: null },
    ])
    responder(respuesta(JSON.stringify({ segmentos: SEGMENTOS })))
    expect((await transcribir()).enPantalla).toEqual([])
  })

  it("reads the answer when the model splits it in several parts and skips its thoughts", async () => {
    const json = JSON.stringify({ segmentos: SEGMENTOS })
    responder({
      ...respuesta(""),
      candidates: [
        {
          content: {
            parts: [{ text: "pienso", thought: true }, { text: json.slice(0, 40) }, { text: json.slice(40) }],
          },
          finishReason: "STOP",
        },
      ],
    })
    expect((await transcribir()).segmentos).toEqual(SEGMENTOS)
  })

  it("leaves out segments without words", async () => {
    responder(
      respuesta(
        JSON.stringify({ segmentos: [...SEGMENTOS, { ...SEGMENTOS[0], inicio: 1201, fin: 1205, texto: "  " }] }),
      ),
    )
    expect((await transcribir()).segmentos).toEqual(SEGMENTOS)
  })

  it.each([
    ["not JSON", "{ segmentos: ["],
    [
      "a segment that ends before it starts",
      JSON.stringify({ segmentos: [{ ...SEGMENTOS[0], inicio: 1180, fin: 1170 }] }),
    ],
    ["a negative time", JSON.stringify({ segmentos: [{ ...SEGMENTOS[0], inicio: -3 }] })],
    ["a missing speaker", JSON.stringify({ segmentos: [{ inicio: 1, fin: 2, texto: "x" }] })],
  ])("reports %s as an answer Gemini billed, with its usage", async (_caso, texto) => {
    responder(respuesta(texto))
    const error = await transcribir().catch((e: unknown) => e)
    expect(error).toBeInstanceOf(RespuestaInservibleDeGemini)
    expect((error as RespuestaInservibleDeGemini).uso).toEqual({ entrada: 120_000, salida: 10_000 })
    expect(error).not.toBeInstanceOf(MaterialNoProcesable)
    expect(error).not.toBeInstanceOf(PausaDeProveedor)
  })

  it("reports a cut answer (out of tokens) as billed, even when its text happens to parse", async () => {
    responder({
      ...respuesta(""),
      candidates: [{ content: { parts: [{ text: '{"segmentos": []}' }] }, finishReason: "MAX_TOKENS" }],
    })
    const error = await transcribir().catch((e: unknown) => e)
    expect(error).toBeInstanceOf(RespuestaInservibleDeGemini)
    expect((error as Error).message).toMatch(/MAX_TOKENS/)
  })

  it("reports an answer of an unexpected shape as billed, with no usage when it cannot be read", async () => {
    responder({ candidates: "no" })
    const error = await transcribir().catch((e: unknown) => e)
    expect(error).toBeInstanceOf(RespuestaInservibleDeGemini)
    expect((error as RespuestaInservibleDeGemini).uso).toBeNull()
  })

  it("marks a timeout as possibly billed and a refused connection as not", async () => {
    servidor.use(http.post(URL_GEMINI, () => HttpResponse.error()))
    const caida = await transcribir().catch((e: unknown) => e)
    expect(caida).toBeInstanceOf(SinRespuestaDeGemini)
    expect((caida as SinRespuestaDeGemini).quizaCobrada).toBe(false)
    const timeout = SinRespuestaDeGemini.desde(new DOMException("timed out", "TimeoutError"))
    expect(timeout.quizaCobrada).toBe(true)
    expect(timeout.message).toBe("No pude conectar con Gemini.")
  })

  it.each([
    ["a blocked prompt", { promptFeedback: { blockReason: "PROHIBITED_CONTENT" }, candidates: [] }],
    ["a candidate stopped for safety", { candidates: [{ content: { parts: [] }, finishReason: "SAFETY" }] }],
    ["a candidate stopped for recitation", { candidates: [{ content: { parts: [] }, finishReason: "RECITATION" }] }],
  ])("tells Coni to paste the transcript on %s", async (_caso, cambios) => {
    responder({ ...respuesta(""), ...cambios })
    const error = await transcribir().catch((e: unknown) => e)
    expect(error).toBeInstanceOf(MaterialNoProcesable)
    expect((error as Error).message).toBe("Gemini no pudo transcribir este video. Pega la transcripción.")
  })

  it.each([429, 500, 503, 504])("leaves HTTP %i to the retries, without the key in the message", async (estado) => {
    responder(errorDeGoogle(estado, "UNAVAILABLE", "The model is overloaded."), estado)
    const error = await transcribir().catch((e: unknown) => e)
    expect(error).toBeInstanceOf(Error)
    expect(error).not.toBeInstanceOf(FallaDeConfiguracion)
    expect(error).not.toBeInstanceOf(PausaDeProveedor)
    expect((error as Error).message).toContain(`HTTP ${estado}`)
    expect((error as Error).message).not.toContain(LLAVE)
  })

  it("leaves a dropped connection to the retries", async () => {
    servidor.use(http.post(URL_GEMINI, () => HttpResponse.error()))
    const error = await transcribir().catch((e: unknown) => e)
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
    ["a key without permission", 403, "PERMISSION_DENIED", "The API key does not have permission.", undefined, "llave"],
  ] as const)("pauses Google on %s", async (_caso, estado, status, mensaje, razon, motivo) => {
    responder(errorDeGoogle(estado, status, mensaje, razon), estado)
    const error = await transcribir().catch((e: unknown) => e)
    expect(error).toBeInstanceOf(PausaDeProveedor)
    expect(error).toMatchObject({ proveedor: "google", motivo, http: estado })
    expect((error as PausaDeProveedor).detalle).not.toContain(LLAVE)
  })

  it.each([
    [400, "INVALID_ARGUMENT", "Request contains an invalid argument."],
    [403, "PERMISSION_DENIED", "This video is age restricted."],
    [400, "FAILED_PRECONDITION", "User location is not supported for the API use."],
  ])(
    "fails only the material on a refusal about the video (HTTP %i %s), keeping the detail for WAV",
    async (estado, status, mensaje) => {
      responder(errorDeGoogle(estado, status, mensaje), estado)
      const error = await transcribir().catch((e: unknown) => e)
      expect(error).toBeInstanceOf(RechazoDeVideoDeGemini)
      expect(error).toBeInstanceOf(MaterialNoProcesable)
      expect((error as Error).message).toBe("Gemini no pudo leer este video. Pega la transcripción.")
      expect((error as RechazoDeVideoDeGemini).detalle).toContain(`HTTP ${estado} ${status}: ${mensaje}`)
      expect((error as RechazoDeVideoDeGemini).detalle).not.toContain(LLAVE)
    },
  )

  it.each([[404, "NOT_FOUND", "models/gemini-3.8-flash is not found."]])(
    "hands any other refusal (HTTP %i %s) to WAV",
    async (estado, status, mensaje) => {
      responder(errorDeGoogle(estado, status, mensaje), estado)
      const error = await transcribir().catch((e: unknown) => e)
      expect(error).toBeInstanceOf(FallaDeConfiguracion)
      expect(error).not.toBeInstanceOf(PausaDeProveedor)
      expect((error as Error).message).not.toContain(LLAVE)
    },
  )
})

describe("a request Gemini does not accept", () => {
  it("hands WAV the API's message and the fields it names, so the staging test shows what to fix", async () => {
    responder(
      {
        error: {
          code: 400,
          status: "INVALID_ARGUMENT",
          message:
            "Invalid JSON payload received. Unknown name \"thinkingLevel\" at 'generation_config.thinking_config': Cannot find field.",
          details: [
            {
              "@type": "type.googleapis.com/google.rpc.BadRequest",
              fieldViolations: [
                { field: "generation_config.thinking_config", description: 'Unknown name "thinkingLevel"' },
              ],
            },
          ],
        },
      },
      400,
    )
    const error = await transcribir().catch((e: unknown) => e)
    expect(error).toBeInstanceOf(RechazoDeVideoDeGemini)
    const mensaje = (error as RechazoDeVideoDeGemini).detalle
    expect(mensaje).toContain("HTTP 400 INVALID_ARGUMENT")
    expect(mensaje).toContain("Unknown name \"thinkingLevel\" at 'generation_config.thinking_config'")
    expect(mensaje).toContain('generation_config.thinking_config: Unknown name "thinkingLevel"')
  })
})

describe("precioGemini", () => {
  it("is US$ 0.75 and 3.75 per million tokens through 2026-12-31 (UTC) and double from 2027-01-01", () => {
    expect(precioGemini(new Date("2026-12-31T23:59:59Z"))).toEqual({ entradaPorMillon: 0.75, salidaPorMillon: 3.75 })
    expect(precioGemini(new Date("2027-01-01T00:00:00Z"))).toEqual({ entradaPorMillon: 1.5, salidaPorMillon: 7.5 })
  })
})

describe("costoGemini", () => {
  it("prices the usage at the date's price", () => {
    const uso = { entrada: 1_000_000, salida: 100_000 }
    expect(costoGemini(uso, new Date("2026-12-09T12:00:00Z"))).toBeCloseTo(1.125, 10)
    expect(costoGemini(uso, new Date("2027-02-01T12:00:00Z"))).toBeCloseTo(2.25, 10)
  })
})

describe("estimarGemini", () => {
  const diciembre = new Date("2026-12-31T12:00:00Z")
  const enero = new Date("2027-01-01T12:00:00Z")

  it("is not below what the 90-minute test video really cost (about US$ 0.46)", () => {
    expect(estimarGemini(5378, diciembre)).toBeGreaterThanOrEqual(0.46)
  })

  it("grows with the duration and is in whole cents", () => {
    const corto = estimarGemini(300, diciembre)
    const largo = estimarGemini(10_800, diciembre)
    expect(corto).toBeGreaterThan(0)
    expect(largo).toBeGreaterThan(corto)
    expect(Math.round(largo * 100)).toBe(largo * 100)
  })

  it("is the worst case of the rules: every window and every gap up to 25 % (with its padding) paid twice", () => {
    // 5 windows (5618 s) and up to 14 gaps of 1344.5 s plus 30 s on each side, in 16 windows (2304.5 s); all twice:
    // 15845 s and 42 requests, 1647500 tokens in and 274140 out at US$ 0.75 and 3.75 per million.
    expect(estimarGemini(5378, diciembre)).toBe(2.27)
    // Under 6 minutes no gap of more than 90 s fits in a quarter: one window, paid at most twice.
    expect(estimarGemini(300, diciembre)).toBe(
      Math.ceil(((600 * 100 + 3000) * 0.75 + (600 * 12 + 4000) * 3.75) / 1e4) / 100,
    )
  })

  it("doubles from 2027-01-01", () => {
    const antes = estimarGemini(5378, diciembre)
    const despues = estimarGemini(5378, enero)
    expect(despues).toBeGreaterThanOrEqual(2 * antes - 0.01)
    expect(despues).toBeLessThanOrEqual(2 * antes + 0.01)
  })
})

describe("cobroDeFallaDeGemini", () => {
  const fecha = new Date("2026-12-20T12:00:00Z")

  it("charges what an unusable answer used, or the reservation when it does not say", () => {
    const uso = { entrada: 100_000, salida: 8500 }
    expect(cobroDeFallaDeGemini(new RespuestaInservibleDeGemini("x", uso), 0.5, fecha)).toBe(costoGemini(uso, fecha))
    expect(cobroDeFallaDeGemini(new RespuestaInservibleDeGemini("x", null), 0.5, fecha)).toBe(0.5)
  })

  it("keeps the reservation for a timeout and charges nothing for a refused connection or a refusal", () => {
    expect(cobroDeFallaDeGemini(SinRespuestaDeGemini.desde(new DOMException("x", "TimeoutError")), 0.5, fecha)).toBe(
      0.5,
    )
    expect(cobroDeFallaDeGemini(SinRespuestaDeGemini.desde(new TypeError("fetch failed")), 0.5, fecha)).toBe(0)
    expect(cobroDeFallaDeGemini(new Error("HTTP 503"), 0.5, fecha)).toBe(0)
  })
})

describe("estimarPedidoGemini", () => {
  const diciembre = new Date("2026-12-31T12:00:00Z")

  it("is the worst case of one request for a window of that length, in whole cents", () => {
    // 1200 s: 121500 tokens in and 16400 out (thinking included) at US$ 0.75 and 3.75 per million: US$ 0.1526.
    expect(estimarPedidoGemini(1200, diciembre)).toBe(0.16)
  })

  it("is far below the whole video's worst case, which pays every window twice plus the gaps", () => {
    expect(estimarPedidoGemini(1200, diciembre)).toBeLessThan(estimarGemini(1200, diciembre) / 2)
  })

  it("doubles from 2027-01-01", () => {
    expect(estimarPedidoGemini(1200, new Date("2027-01-01T00:00:00Z"))).toBe(0.31)
  })
})
