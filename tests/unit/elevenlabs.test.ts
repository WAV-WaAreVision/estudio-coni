// @vitest-environment node
import { HttpResponse, http, type JsonBodyType } from "msw"
import { afterEach, describe, expect, it, vi } from "vitest"
import { Falla, FallaDeConfiguracion } from "@/lib/dominio/falla"
import { PausaDeProveedor } from "@/lib/dominio/pausas"
import { detalleTecnico } from "@/lib/produccion/fallas"
import type { ConfigElevenlabs } from "@/lib/proveedores/config"
import {
  estimarCostoTranscripcion,
  FallaPasajeraDeElevenlabs,
  generarVoz,
  RechazoDeElevenlabs,
  rechazoSinCobro,
  transcribir,
  verificarVoz,
} from "@/lib/proveedores/elevenlabs"
import { servidor } from "../msw"

const CLAVE = "sk_secreta_de_prueba"
const BASE = "https://api.elevenlabs.io"
const AUDIO = new Uint8Array([73, 68, 51, 4, 0, 255, 251])

const CONFIG: ConfigElevenlabs = {
  voice_id: "F2SkAeaaVSlAUrRS3rDg",
  model_id: "eleven_multilingual_v2",
  voice_settings: { stability: 0.5, similarity_boost: 0.75, style: 0, use_speaker_boost: true, speed: 1 },
  output_format: "mp3_44100_128",
}

interface Capturada {
  metodo: string
  url: URL
  cabeceras: Headers
  cuerpo: unknown
}

function capturando(respuesta: () => Response): { capturas: Capturada[] } {
  const capturas: Capturada[] = []
  servidor.use(
    http.all(`${BASE}/*`, async ({ request }) => {
      const texto = await request.clone().text()
      capturas.push({
        metodo: request.method,
        url: new URL(request.url),
        cabeceras: request.headers,
        cuerpo: texto ? JSON.parse(texto) : null,
      })
      return respuesta()
    }),
  )
  return { capturas }
}

function audioOk(): Response {
  return new HttpResponse(AUDIO, { headers: { "Content-Type": "audio/mpeg" } })
}

async function rechazo(promesa: Promise<unknown>): Promise<Error> {
  try {
    await promesa
  } catch (error) {
    if (error instanceof Error) return error
    throw error
  }
  throw new Error("Se esperaba un rechazo")
}

function esReintentable(error: Error): boolean {
  return !(error instanceof FallaDeConfiguracion) && !(error instanceof Falla)
}

afterEach(() => {
  delete process.env.ELEVENLABS_BASE_URL
})

describe("generarVoz", () => {
  it("returns the audio bytes and sends the exact request coni.py sends", async () => {
    const { capturas } = capturando(audioOk)
    const audio = await generarVoz({ clave: CLAVE, config: CONFIG, texto: "Hola, soy Coni." })

    expect(audio).toBeInstanceOf(Uint8Array)
    expect([...audio]).toEqual([...AUDIO])
    expect(capturas).toHaveLength(1)
    const [pedido] = capturas
    expect(pedido?.metodo).toBe("POST")
    expect(pedido?.url.pathname).toBe("/v1/text-to-speech/F2SkAeaaVSlAUrRS3rDg")
    expect(pedido?.url.search).toBe("?output_format=mp3_44100_128")
    expect(pedido?.cabeceras.get("xi-api-key")).toBe(CLAVE)
    expect(pedido?.cabeceras.get("content-type")).toBe("application/json")
    expect(pedido?.cabeceras.get("accept")).toBe("audio/mpeg")
    expect(pedido?.cuerpo).toEqual({
      text: "Hola, soy Coni.",
      model_id: "eleven_multilingual_v2",
      voice_settings: { stability: 0.5, similarity_boost: 0.75, style: 0, use_speaker_boost: true, speed: 1 },
    })
  })

  it("omits voice_settings when the config has none", async () => {
    const { capturas } = capturando(audioOk)
    const { voice_settings: _sin, ...sinAjustes } = CONFIG
    await generarVoz({ clave: CLAVE, config: sinAjustes, texto: "Hola." })
    expect(capturas[0]?.cuerpo).toEqual({ text: "Hola.", model_id: "eleven_multilingual_v2" })
  })

  it("omits voice_settings when the config has an empty object, like coni.py", async () => {
    const { capturas } = capturando(audioOk)
    await generarVoz({ clave: CLAVE, config: { ...CONFIG, voice_settings: {} }, texto: "Hola." })
    expect(capturas[0]?.cuerpo).toEqual({ text: "Hola.", model_id: "eleven_multilingual_v2" })
  })

  it("uses the base URL given by the caller", async () => {
    servidor.use(http.post("http://elevenlabs.test/v1/text-to-speech/:voz", audioOk))
    const audio = await generarVoz({ clave: CLAVE, config: CONFIG, texto: "Hola.", base: "http://elevenlabs.test" })
    expect(audio).toHaveLength(AUDIO.length)
  })

  it("uses ELEVENLABS_BASE_URL when the caller gives no base", async () => {
    process.env.ELEVENLABS_BASE_URL = "http://espejo.test"
    servidor.use(http.post("http://espejo.test/v1/text-to-speech/:voz", audioOk))
    const audio = await generarVoz({ clave: CLAVE, config: CONFIG, texto: "Hola." })
    expect(audio).toHaveLength(AUDIO.length)
  })

  it("refuses ELEVENLABS_BASE_URL where Trigger runs, without calling the mirror", async () => {
    process.env.ELEVENLABS_BASE_URL = "http://espejo.test"
    let llamadas = 0
    servidor.use(
      http.post("http://espejo.test/v1/text-to-speech/:voz", () => {
        llamadas += 1
        return audioOk()
      }),
    )
    vi.stubEnv("TRIGGER_SECRET_KEY", "tr_prod_x")
    try {
      const error = await rechazo(generarVoz({ clave: CLAVE, config: CONFIG, texto: "Hola." }))
      expect(error).toBeInstanceOf(FallaDeConfiguracion)
    } finally {
      vi.unstubAllEnvs()
    }
    expect(llamadas).toBe(0)
  })

  it("fails as a configuration error, without calling ElevenLabs, when the voice is not set", async () => {
    const { capturas } = capturando(audioOk)
    const error = await rechazo(generarVoz({ clave: CLAVE, config: { ...CONFIG, voice_id: null }, texto: "Hola." }))
    expect(error).toBeInstanceOf(FallaDeConfiguracion)
    expect(error.message).toContain("elevenlabs.voice_id")
    expect(capturas).toHaveLength(0)
  })

  it("pauses ElevenLabs for the key, without the key, on an invalid API key", async () => {
    capturando(() =>
      HttpResponse.json({ detail: { status: "invalid_api_key", message: "Invalid API key" } }, { status: 401 }),
    )
    const error = await rechazo(generarVoz({ clave: CLAVE, config: CONFIG, texto: "Hola." }))
    expect(error).toBeInstanceOf(PausaDeProveedor)
    expect((error as PausaDeProveedor).detalle).toBe("ElevenLabs respondió HTTP 401: invalid_api_key · Invalid API key")
    expect((error as PausaDeProveedor).detalle).not.toContain(CLAVE)
  })

  it.each([400, 403, 404, 422])("fails as a configuration error on HTTP %i", async (estado) => {
    capturando(() => HttpResponse.json({ detail: "No se puede" }, { status: estado }))
    const error = await rechazo(generarVoz({ clave: CLAVE, config: CONFIG, texto: "Hola." }))
    expect(error).toBeInstanceOf(FallaDeConfiguracion)
    expect(error.message).toBe(`ElevenLabs respondió HTTP ${estado}: No se puede`)
  })

  it.each([429, 500, 502, 503, 529])("fails with a plain retryable error on HTTP %i", async (estado) => {
    capturando(() => new HttpResponse("upstream error", { status: estado }))
    const error = await rechazo(generarVoz({ clave: CLAVE, config: CONFIG, texto: "Hola." }))
    expect(esReintentable(error)).toBe(true)
    expect(error.message).toContain(`HTTP ${estado}`)
    expect(error.message).not.toContain(CLAVE)
  })

  it("never prints the key, even when ElevenLabs echoes it in the error body", async () => {
    capturando(() => new HttpResponse(`bad key ${CLAVE}`, { status: 401 }))
    const error = await rechazo(generarVoz({ clave: CLAVE, config: CONFIG, texto: "Hola." }))
    expect(error).toBeInstanceOf(PausaDeProveedor)
    expect(error.message).not.toContain(CLAVE)
    expect((error as PausaDeProveedor).detalle).not.toContain(CLAVE)
  })

  it("fails with a plain retryable error when the network drops", async () => {
    capturando(() => HttpResponse.error())
    const error = await rechazo(generarVoz({ clave: CLAVE, config: CONFIG, texto: "Hola." }))
    expect(esReintentable(error)).toBe(true)
    expect(error.message).toContain("ElevenLabs")
    expect(error.message).not.toContain(CLAVE)
  })

  it("fails with a plain retryable error when ElevenLabs answers with an empty audio", async () => {
    capturando(() => new HttpResponse(new Uint8Array(), { headers: { "Content-Type": "audio/mpeg" } }))
    const error = await rechazo(generarVoz({ clave: CLAVE, config: CONFIG, texto: "Hola." }))
    expect(esReintentable(error)).toBe(true)
    expect(error.message).toContain("vacío")
  })
})

describe("generarVoz pausa a ElevenLabs", () => {
  function contestar(cuerpo: JsonBodyType, estado: number) {
    servidor.use(http.post(`${BASE}/v1/text-to-speech/:voz`, () => HttpResponse.json(cuerpo, { status: estado })))
  }

  it("pauses for payment on the 2026-10-17 answer (401 payment_issue)", async () => {
    contestar(
      { detail: { status: "payment_issue", message: "You have an unpaid invoice. Please pay it to continue." } },
      401,
    )
    const error = await rechazo(generarVoz({ clave: CLAVE, config: CONFIG, texto: "Hola.", base: BASE }))
    expect(error).toBeInstanceOf(PausaDeProveedor)
    expect(error).toMatchObject({ proveedor: "elevenlabs", motivo: "pago", http: 401 })
    expect(error.message).toBe("Tu voz está en pausa. Ya le avisamos a WAV.")
    expect((error as PausaDeProveedor).detalle).toContain("payment_issue")
    expect(rechazoSinCobro(error)).toBe(true)
  })

  it("pauses for quota on quota_exceeded", async () => {
    contestar({ detail: { status: "quota_exceeded", message: "This request exceeds your quota." } }, 401)
    const error = await rechazo(generarVoz({ clave: CLAVE, config: CONFIG, texto: "Hola.", base: BASE }))
    expect(error).toMatchObject({ proveedor: "elevenlabs", motivo: "cuota", http: 401 })
  })

  it("pauses for quota on 402 insufficient_credits, refused without charge", async () => {
    contestar(
      { detail: { type: "payment_required", code: "insufficient_credits", message: "Not enough credits." } },
      402,
    )
    const error = await rechazo(generarVoz({ clave: CLAVE, config: CONFIG, texto: "Hola.", base: BASE }))
    expect(error).toMatchObject({ proveedor: "elevenlabs", motivo: "cuota", http: 402 })
    expect(rechazoSinCobro(error)).toBe(true)
  })

  it("pauses for quota on any 402, which never fixes itself, refused without charge", async () => {
    contestar({ detail: "No se puede" }, 402)
    const error = await rechazo(generarVoz({ clave: CLAVE, config: CONFIG, texto: "Hola.", base: BASE }))
    expect(error).toMatchObject({ proveedor: "elevenlabs", motivo: "cuota", http: 402 })
    expect(rechazoSinCobro(error)).toBe(true)
  })

  it("pauses for the key on any other 401, and never puts the key in the detail", async () => {
    contestar({ detail: { status: "invalid_api_key", message: `Invalid API key: ${CLAVE}` } }, 401)
    const error = await rechazo(generarVoz({ clave: CLAVE, config: CONFIG, texto: "Hola.", base: BASE }))
    expect(error).toMatchObject({ proveedor: "elevenlabs", motivo: "llave", http: 401 })
    expect((error as PausaDeProveedor).detalle).not.toContain(CLAVE)
  })

  it("does not pause on a 500 or a 403", async () => {
    contestar({ detail: "upstream" }, 500)
    expect(await rechazo(generarVoz({ clave: CLAVE, config: CONFIG, texto: "Hola.", base: BASE }))).not.toBeInstanceOf(
      PausaDeProveedor,
    )
    contestar({ detail: "forbidden" }, 403)
    expect(await rechazo(generarVoz({ clave: CLAVE, config: CONFIG, texto: "Hola.", base: BASE }))).toBeInstanceOf(
      RechazoDeElevenlabs,
    )
  })
})

describe("generarVoz dice qué respondió ElevenLabs", () => {
  it.each([400, 403, 404, 409, 422])("marks HTTP %i as answered and refused without charge", async (estado) => {
    capturando(() => HttpResponse.json({ detail: "No se puede" }, { status: estado }))
    const error = await rechazo(generarVoz({ clave: CLAVE, config: CONFIG, texto: "Hola." }))
    expect(error).toBeInstanceOf(RechazoDeElevenlabs)
    expect(error).toBeInstanceOf(FallaDeConfiguracion)
    expect(error).toMatchObject({ respondio: true, http: estado })
    expect(rechazoSinCobro(error)).toBe(true)
  })

  it("marks a 429 as answered, refused without charge and still retryable", async () => {
    capturando(() => new HttpResponse("slow down", { status: 429 }))
    const error = await rechazo(generarVoz({ clave: CLAVE, config: CONFIG, texto: "Hola." }))
    expect(error).toBeInstanceOf(FallaPasajeraDeElevenlabs)
    expect(esReintentable(error)).toBe(true)
    expect(error).toMatchObject({ respondio: true, http: 429 })
    expect(rechazoSinCobro(error)).toBe(true)
  })

  it.each([500, 503, 529])("marks HTTP %i as answered with an unknown charge", async (estado) => {
    capturando(() => new HttpResponse("upstream error", { status: estado }))
    const error = await rechazo(generarVoz({ clave: CLAVE, config: CONFIG, texto: "Hola." }))
    expect(error).toMatchObject({ respondio: true, http: estado })
    expect(rechazoSinCobro(error)).toBe(false)
  })

  it("marks a network drop as not answered", async () => {
    capturando(() => HttpResponse.error())
    const error = await rechazo(generarVoz({ clave: CLAVE, config: CONFIG, texto: "Hola." }))
    expect(error).toMatchObject({ respondio: false, http: null })
    expect(rechazoSinCobro(error)).toBe(false)
  })

  it("marks an empty audio as answered with an unknown charge", async () => {
    capturando(() => new HttpResponse(new Uint8Array(), { headers: { "Content-Type": "audio/mpeg" } }))
    const error = await rechazo(generarVoz({ clave: CLAVE, config: CONFIG, texto: "Hola." }))
    expect(error).toMatchObject({ respondio: true, http: 200 })
    expect(rechazoSinCobro(error)).toBe(false)
  })

  it("marks an audio cut while reading as answered with an unknown charge, still retryable", async () => {
    capturando(
      () =>
        new HttpResponse(
          new ReadableStream({
            start(control) {
              control.enqueue(new Uint8Array([73, 68]))
              control.error(new Error("cortado"))
            },
          }),
          { headers: { "Content-Type": "audio/mpeg" } },
        ),
    )
    const error = await rechazo(generarVoz({ clave: CLAVE, config: CONFIG, texto: "Hola." }))
    expect(error).toBeInstanceOf(FallaPasajeraDeElevenlabs)
    expect(esReintentable(error)).toBe(true)
    expect(error).toMatchObject({ respondio: true, http: 200 })
    expect(rechazoSinCobro(error)).toBe(false)
  })

  it("does not call an error from elsewhere a refusal", () => {
    expect(rechazoSinCobro(new Error("HTTP 401"))).toBe(false)
    expect(rechazoSinCobro(new FallaDeConfiguracion("ElevenLabs respondió HTTP 401"))).toBe(false)
  })
})

describe("verificarVoz", () => {
  // Ports TestVerificarElevenLabs of coni-heygen/tests/test_coni.py.
  it("explains why ElevenLabs rejects the voice, without the key", async () => {
    capturando(() =>
      HttpResponse.json(
        { detail: { status: "voice_not_found", message: "A voice with that id was not found." } },
        { status: 400 },
      ),
    )
    const resultado = await verificarVoz({ clave: CLAVE, voiceId: "el_789" })
    expect(resultado.ok).toBe(false)
    if (resultado.ok) throw new Error("se esperaba un rechazo")
    expect(resultado.motivo).toContain("HTTP 400")
    expect(resultado.motivo).toContain("voice_not_found · A voice with that id was not found.")
    expect(resultado.motivo).not.toContain(CLAVE)
  })

  it("finds the voice when ElevenLabs returns it", async () => {
    const { capturas } = capturando(() => HttpResponse.json({ name: "Coni" }))
    const resultado = await verificarVoz({ clave: CLAVE, voiceId: "el_789" })
    expect(resultado).toEqual({ ok: true, nombre: "Coni" })
    expect(capturas[0]?.metodo).toBe("GET")
    expect(capturas[0]?.url.pathname).toBe("/v1/voices/el_789")
    expect(capturas[0]?.cabeceras.get("xi-api-key")).toBe(CLAVE)
  })

  it("says the voice has no name when ElevenLabs omits it", async () => {
    capturando(() => HttpResponse.json({}))
    expect(await verificarVoz({ clave: CLAVE, voiceId: "el_789" })).toEqual({ ok: true, nombre: "(sin nombre)" })
  })

  it("reports a network failure without throwing", async () => {
    capturando(() => HttpResponse.error())
    const resultado = await verificarVoz({ clave: CLAVE, voiceId: "el_789" })
    expect(resultado.ok).toBe(false)
    if (resultado.ok) throw new Error("se esperaba un rechazo")
    expect(resultado.motivo).toContain("No pude conectar con ElevenLabs")
    expect(resultado.motivo).not.toContain(CLAVE)
  })

  it("reports an unreadable answer without throwing", async () => {
    capturando(() => new HttpResponse("<html>no es JSON</html>", { status: 200 }))
    const resultado = await verificarVoz({ clave: CLAVE, voiceId: "el_789" })
    expect(resultado).toEqual({ ok: false, motivo: "ElevenLabs devolvió una respuesta ilegible." })
  })

  it("never prints the key, even when ElevenLabs echoes it", async () => {
    capturando(() => new HttpResponse(`bad key ${CLAVE}`, { status: 401 }))
    const resultado = await verificarVoz({ clave: CLAVE, voiceId: "el_789" })
    expect(resultado.ok).toBe(false)
    if (resultado.ok) throw new Error("se esperaba un rechazo")
    expect(resultado.motivo).toContain("HTTP 401")
    expect(resultado.motivo).not.toContain(CLAVE)
  })

  it("uses the base URL given by the caller", async () => {
    servidor.use(http.get("http://elevenlabs.test/v1/voices/:voz", () => HttpResponse.json({ name: "Coni" })))
    expect(await verificarVoz({ clave: CLAVE, voiceId: "el_789", base: "http://elevenlabs.test" })).toEqual({
      ok: true,
      nombre: "Coni",
    })
  })
})

describe("transcribir", () => {
  const AUDIO_ENTRADA = new Uint8Array([1, 2, 3, 4])
  const palabra = (text: string, start: number, speaker_id?: string) => ({
    text,
    start,
    end: start + 0.4,
    type: "word",
    ...(speaker_id ? { speaker_id } : {}),
  })
  const espacio = (start: number) => ({ text: " ", start, end: start + 0.1, type: "spacing" })

  function respuestaScribe(languageCode: string, words: unknown[]): Response {
    return HttpResponse.json({ language_code: languageCode, language_probability: 0.99, text: "x", words })
  }

  function capturandoFormulario(respuesta: () => Response): {
    capturas: { url: URL; cabeceras: Headers; form: FormData }[]
  } {
    const capturas: { url: URL; cabeceras: Headers; form: FormData }[] = []
    servidor.use(
      http.post(`${BASE}/v1/speech-to-text`, async ({ request }) => {
        capturas.push({ url: new URL(request.url), cabeceras: request.headers, form: await request.clone().formData() })
        return respuesta()
      }),
    )
    return { capturas }
  }

  it("posts multipart to speech-to-text with scribe_v2 and word timestamps, without forcing a language", async () => {
    const { capturas } = capturandoFormulario(() => respuestaScribe("spa", [palabra("Hola.", 1.5)]))
    await transcribir({ clave: CLAVE, audio: AUDIO_ENTRADA, tipo: "audio/mpeg" })

    expect(capturas).toHaveLength(1)
    const [pedido] = capturas
    expect(pedido?.cabeceras.get("xi-api-key")).toBe(CLAVE)
    expect(pedido?.form.get("model_id")).toBe("scribe_v2")
    expect(pedido?.form.get("timestamps_granularity")).toBe("word")
    expect(pedido?.form.has("language_code")).toBe(false)
    const archivo = pedido?.form.get("file")
    expect(archivo).toBeInstanceOf(File)
    expect(archivo instanceof File ? archivo.type : "").toBe("audio/mpeg")
  })

  it("asks Scribe to separate speakers", async () => {
    const { capturas } = capturandoFormulario(() => respuestaScribe("spa", [palabra("Hola.", 1.5)]))
    await transcribir({ clave: CLAVE, audio: AUDIO_ENTRADA, tipo: "audio/mpeg" })
    expect(capturas[0]?.form.get("diarize")).toBe("true")
  })

  it("closes a segment when the speaker changes and keeps end and speaker", async () => {
    capturandoFormulario(() =>
      respuestaScribe("spa", [
        palabra("Gracias", 0, "speaker_0"),
        palabra("María", 0.5, "speaker_0"),
        palabra("Hola", 1.2, "speaker_1"),
        palabra("a todos.", 1.7, "speaker_1"),
      ]),
    )
    const { segmentos } = await transcribir({ clave: CLAVE, audio: AUDIO_ENTRADA, tipo: "audio/mpeg" })
    expect(segmentos).toEqual([
      { segundo: 0, hasta: 0.9, hablante: "speaker_0", texto: "Gracias María" },
      { segundo: 1.2, hasta: 2.1, hablante: "speaker_1", texto: "Hola a todos." },
    ])
  })

  it("keeps a word without speaker in the open segment of the voice around it", async () => {
    capturandoFormulario(() =>
      respuestaScribe("spa", [palabra("Esto", 0, "speaker_1"), palabra("eh", 0.5), palabra("sigue.", 1, "speaker_1")]),
    )
    const { segmentos } = await transcribir({ clave: CLAVE, audio: AUDIO_ENTRADA, tipo: "audio/mpeg" })
    expect(segmentos).toEqual([{ segundo: 0, hasta: 1.4, hablante: "speaker_1", texto: "Esto eh sigue." }])
  })

  it("gives a segment opened by a word without speaker the voice that follows it", async () => {
    capturandoFormulario(() =>
      respuestaScribe("spa", [palabra("Eh", 0), palabra("bueno", 0.5, "speaker_1"), palabra("sí.", 1, "speaker_1")]),
    )
    const { segmentos } = await transcribir({ clave: CLAVE, audio: AUDIO_ENTRADA, tipo: "audio/mpeg" })
    expect(segmentos).toEqual([{ segundo: 0, hasta: 1.4, hablante: "speaker_1", texto: "Eh bueno sí." }])
  })

  it("does not carry a stretch of a transcript that is not JSON in its error", async () => {
    capturandoFormulario(() => new HttpResponse("Marcela contó en sesión", { status: 200 }))
    const error = await transcribir({ clave: CLAVE, audio: AUDIO_ENTRADA, tipo: "audio/mpeg" }).catch(
      (causa: unknown) => causa,
    )
    expect(detalleTecnico(error)).toBe("Error: ElevenLabs devolvió una transcripción ilegible.")
  })

  it("leaves the speaker empty when Scribe sends none", async () => {
    capturandoFormulario(() => respuestaScribe("spa", [palabra("Hola.", 0)]))
    const { segmentos } = await transcribir({ clave: CLAVE, audio: AUDIO_ENTRADA, tipo: "audio/mpeg" })
    expect(segmentos).toEqual([{ segundo: 0, hasta: 0.4, hablante: null, texto: "Hola." }])
  })

  it("uses the start as the end of a word without an end", async () => {
    capturandoFormulario(() => respuestaScribe("spa", [{ text: "Hola.", start: 3, type: "word" }]))
    const { segmentos } = await transcribir({ clave: CLAVE, audio: AUDIO_ENTRADA, tipo: "audio/mpeg" })
    expect(segmentos[0]?.hasta).toBe(3)
  })

  it.each([
    ["spa", "es"],
    ["eng", "en"],
    ["por", "pt"],
    ["es", "es"],
    ["en", "en"],
  ])("returns the detected language as ISO 639-1 (%s -> %s)", async (detectado, esperado) => {
    capturandoFormulario(() => respuestaScribe(detectado, [palabra("Hola.", 0)]))
    const resultado = await transcribir({ clave: CLAVE, audio: AUDIO_ENTRADA, tipo: "audio/mpeg" })
    expect(resultado.idioma).toBe(esperado)
  })

  it("groups words into one segment per sentence, starting at its first word, ignoring audio events", async () => {
    capturandoFormulario(() =>
      respuestaScribe("spa", [
        palabra("Hola", 1),
        espacio(1.4),
        palabra("a", 1.5),
        espacio(1.9),
        palabra("todos.", 2),
        { text: "(risas)", start: 2.5, end: 3, type: "audio_event" },
        espacio(3),
        palabra("Segunda", 4),
        espacio(4.4),
        palabra("frase?", 4.5),
        palabra("Tercera", 6),
      ]),
    )
    const resultado = await transcribir({ clave: CLAVE, audio: AUDIO_ENTRADA, tipo: "audio/mpeg" })
    expect(resultado.segmentos).toEqual([
      { segundo: 1, hasta: 2.4, hablante: null, texto: "Hola a todos." },
      { segundo: 4, hasta: 4.9, hablante: null, texto: "Segunda frase?" },
      { segundo: 6, hasta: 6.4, hablante: null, texto: "Tercera" },
    ])
  })

  it("does not close a segment on a known abbreviation", async () => {
    capturandoFormulario(() =>
      respuestaScribe(
        "spa",
        [
          "Habló",
          "el",
          "Dr.",
          "Pérez",
          "sobre",
          "el",
          "deseo.",
          "Hay",
          "temas,",
          "etc.",
          "y",
          "más",
          "e.g.",
          "esto.",
        ].map((t, i) => palabra(t, i)),
      ),
    )
    const { segmentos } = await transcribir({ clave: CLAVE, audio: AUDIO_ENTRADA, tipo: "audio/mpeg" })
    expect(segmentos).toEqual([
      { segundo: 0, hasta: 6.4, hablante: null, texto: "Habló el Dr. Pérez sobre el deseo." },
      { segundo: 7, hasta: 13.4, hablante: null, texto: "Hay temas, etc. y más e.g. esto." },
    ])
  })

  it("cuts a segment every 30 seconds at most when there is no sentence end", async () => {
    const palabras = Array.from({ length: 70 }, (_, i) => palabra(`p${i}`, i))
    capturandoFormulario(() => respuestaScribe("spa", palabras))
    const { segmentos } = await transcribir({ clave: CLAVE, audio: AUDIO_ENTRADA, tipo: "audio/mpeg" })
    expect(segmentos.map((s) => s.segundo)).toEqual([0, 30, 60])
    expect(segmentos[0]?.texto.split(" ")).toHaveLength(30)
  })

  it("returns no segments for audio without speech", async () => {
    capturandoFormulario(() => respuestaScribe("eng", []))
    const resultado = await transcribir({ clave: CLAVE, audio: AUDIO_ENTRADA, tipo: "audio/mpeg" })
    expect(resultado.segmentos).toEqual([])
  })

  it("uses the base URL given by the caller", async () => {
    servidor.use(
      http.post("http://elevenlabs.test/v1/speech-to-text", () => respuestaScribe("spa", [palabra("Hola.", 0)])),
    )
    const resultado = await transcribir({
      clave: CLAVE,
      audio: AUDIO_ENTRADA,
      tipo: "audio/mpeg",
      base: "http://elevenlabs.test",
    })
    expect(resultado.segmentos).toHaveLength(1)
  })

  it("pauses ElevenLabs for the key, without the key in the detail, on a 401", async () => {
    capturandoFormulario(() => new HttpResponse(`bad key ${CLAVE}`, { status: 401 }))
    const error = await rechazo(transcribir({ clave: CLAVE, audio: AUDIO_ENTRADA, tipo: "audio/mpeg" }))
    expect(error).toBeInstanceOf(PausaDeProveedor)
    expect(error).toMatchObject({ proveedor: "elevenlabs", motivo: "llave", http: 401 })
    expect((error as PausaDeProveedor).detalle).toContain("HTTP 401")
    expect((error as PausaDeProveedor).detalle).not.toContain(CLAVE)
  })

  it("pauses ElevenLabs when a transcription meets payment_issue", async () => {
    capturandoFormulario(() =>
      HttpResponse.json({ detail: { status: "payment_issue", message: "Unpaid invoice." } }, { status: 401 }),
    )
    const error = await rechazo(transcribir({ clave: CLAVE, audio: AUDIO_ENTRADA, tipo: "audio/mpeg" }))
    expect(error).toMatchObject({ proveedor: "elevenlabs", motivo: "pago" })
  })

  it("still fails as a configuration error, without the key, on a 403", async () => {
    capturandoFormulario(() => new HttpResponse(`forbidden ${CLAVE}`, { status: 403 }))
    const error = await rechazo(transcribir({ clave: CLAVE, audio: AUDIO_ENTRADA, tipo: "audio/mpeg" }))
    expect(error).toBeInstanceOf(FallaDeConfiguracion)
    expect(error.message).toContain("HTTP 403")
    expect(error.message).not.toContain(CLAVE)
  })

  it("fails with a plain retryable error on a 503", async () => {
    capturandoFormulario(() => new HttpResponse("upstream", { status: 503 }))
    const error = await rechazo(transcribir({ clave: CLAVE, audio: AUDIO_ENTRADA, tipo: "audio/mpeg" }))
    expect(esReintentable(error)).toBe(true)
  })

  it("fails with a plain retryable error when the answer does not have the expected shape", async () => {
    capturandoFormulario(() => HttpResponse.json({ nada: true }))
    const error = await rechazo(transcribir({ clave: CLAVE, audio: AUDIO_ENTRADA, tipo: "audio/mpeg" }))
    expect(esReintentable(error)).toBe(true)
    expect(error.message).toContain("ElevenLabs")
  })
})

describe("estimarCostoTranscripcion", () => {
  it("charges Coni's price per hour of audio", () => {
    expect(estimarCostoTranscripcion(3 * 3600, 0.22)).toBeCloseTo(0.66)
    expect(estimarCostoTranscripcion(1800, 0.4)).toBeCloseTo(0.2)
    expect(estimarCostoTranscripcion(0, 0.22)).toBe(0)
  })
})
