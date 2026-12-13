import { HttpResponse, http } from "msw"
import { afterAll, afterEach, describe, expect, it, onTestFinished } from "vitest"
import { FallaDeConfiguracion } from "@/lib/dominio/falla"
import type { Segmento } from "@/lib/ingesta/gemini-tramos"
import { estimarAntesDeGemini, procesarMaterial } from "@/lib/ingesta/procesar"
import type { AlmacenEnMemoria } from "@/lib/proveedores/almacen"
import { notificadorEnMemoria } from "@/lib/proveedores/avisos"
import { costoGemini, estimarGemini, estimarPedidoGemini, RespuestaInservibleDeGemini } from "@/lib/proveedores/gemini"
import { servidor } from "../msw"
import { pool } from "./db"
import { almacenEnMemoria, crearMaterial, deps, gastos, limpiar, material, simularClaude } from "./procesar-comun"

afterEach(limpiar)
afterAll(() => pool.end())

const URL_VIDEOS = "https://www.googleapis.com/youtube/v3/videos"
const URL_GEMINI = "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent"
const ID = "z2TSHNK8fY8"
const ENLACE = `https://youtu.be/${ID}`
const LLAVES = { llaveGemini: () => "llave-gemini-de-prueba", llaveYoutube: () => "llave-youtube-de-prueba" }
const SIN_TRANSCRIPCION = "Gemini no pudo transcribir este video. Pega la transcripción."

interface Video {
  segundos: number
  privacidad?: string
}

function simularYoutube(video: Video): { n: number } {
  const llamadas = { n: 0 }
  const minutos = Math.floor(video.segundos / 60)
  servidor.use(
    http.get(URL_VIDEOS, () => {
      llamadas.n += 1
      return HttpResponse.json({
        items: [
          {
            id: ID,
            snippet: { title: "Terapia virtual", liveBroadcastContent: "none" },
            contentDetails: { duration: `PT${minutos}M${video.segundos - minutos * 60}S` },
            status: { uploadStatus: "processed", privacyStatus: video.privacidad ?? "public", embeddable: true },
          },
        ],
      })
    }),
  )
  return llamadas
}

type Ventana = { desde: number; hasta: number }

/** Turns of 30 s that cover the window, alternating two speakers; Hablante 2's name shows on screen. */
function turnos(v: Ventana, opciones: { desplazar?: number; saltar?: Ventana } = {}): Segmento[] {
  const segmentos: Segmento[] = []
  for (let inicio = v.desde, n = 0; inicio < v.hasta; inicio += 30, n++) {
    const fin = Math.min(inicio + 30, v.hasta)
    if (opciones.saltar && inicio >= opciones.saltar.desde && fin <= opciones.saltar.hasta) continue
    const hablante = n % 2 === 0 ? "Hablante 1" : "Hablante 2"
    segmentos.push({
      inicio: inicio - (opciones.desplazar ?? 0),
      fin: fin - (opciones.desplazar ?? 0),
      hablante,
      nombre: hablante === "Hablante 2" ? "Marlynn Wei" : null,
      pista: hablante === "Hablante 2" ? "Psiquiatra" : "Moderadora",
      texto: `Se dice algo entre el segundo ${inicio} y el ${fin} sobre el deseo en la pareja.`,
    })
  }
  return segmentos
}

interface LlamadasGemini {
  ventanas: Ventana[]
  textos: string[]
}

const USO = { promptTokenCount: 100_000, candidatesTokenCount: 8000, thoughtsTokenCount: 500 }
const USO_LEIDO = { entrada: 100_000, salida: 8500 }

/**
 * Gemini answers `responder(window, call number)`: segments, an HTTP status (number), or a raw 200 body (string).
 * `alResponder` runs on every call, to move a fake clock.
 */
function simularGemini(
  responder: (v: Ventana, n: number) => Segmento[] | number | { cuerpo: unknown; estado?: number } = (v) => turnos(v),
  alResponder?: () => void,
): LlamadasGemini {
  const llamadas: LlamadasGemini = { ventanas: [], textos: [] }
  servidor.use(
    http.post(URL_GEMINI, async ({ request }) => {
      const cuerpo = (await request.json()) as {
        contents: { parts: ({ videoMetadata?: { startOffset: string; endOffset: string } } & { text?: string })[] }[]
      }
      const partes = cuerpo.contents[0]?.parts ?? []
      const meta = partes[0]?.videoMetadata
      const v = {
        desde: Number.parseInt(meta?.startOffset ?? "0", 10),
        hasta: Number.parseInt(meta?.endOffset ?? "0", 10),
      }
      llamadas.ventanas.push(v)
      llamadas.textos.push(partes[1]?.text ?? "")
      const r = responder(v, llamadas.ventanas.length)
      alResponder?.()
      if (typeof r === "number") {
        return HttpResponse.json({ error: { code: r, status: "UNAVAILABLE", message: "ocupado" } }, { status: r })
      }
      if (!Array.isArray(r)) return HttpResponse.json(r.cuerpo as Record<string, unknown>, { status: r.estado ?? 200 })
      return HttpResponse.json({
        candidates: [{ content: { parts: [{ text: JSON.stringify({ segmentos: r }) }] }, finishReason: "STOP" }],
        usageMetadata: USO,
      })
    }),
  )
  return llamadas
}

async function link(almacen: AlmacenEnMemoria, extra: { texto_pegado?: string } = {}): Promise<string> {
  return crearMaterial(almacen, { tipo: "link", origen_url: ENLACE, ...extra })
}

async function filaGemini(id: string) {
  const { rows } = await pool.query<{
    minutos_faltantes: unknown
    costo_estimado_usd: string | null
    titulo: string
    estado: string
    corrida_id: string | null
    corrida_desde: string | null
  }>(
    "select minutos_faltantes, costo_estimado_usd, titulo, estado, corrida_id, corrida_desde from public.materiales where id = $1",
    [id],
  )
  return rows[0]
}

const deGoogle = async (id: string) => (await gastos(id)).filter((g) => g.proveedor === "google")

describe("YouTube link without a pasted transcript (5c)", () => {
  it("reads the video, pays one Gemini window at a time and feeds speakers and names to the voices step", async () => {
    const almacen = almacenEnMemoria()
    const youtube = simularYoutube({ segundos: 2340 })
    const gemini = simularGemini()
    const claude = simularClaude()
    const id = await link(almacen)

    expect(await procesarMaterial(await deps(almacen, LLAVES), id)).toEqual({ resultado: "listo" })

    expect(youtube.n).toBe(1)
    expect(gemini.ventanas).toEqual([
      { desde: 0, hasta: 1200 },
      { desde: 1140, hasta: 2340 },
    ])
    // The second window knows the voices of the first.
    expect(gemini.textos[0]).not.toContain("ya se usaron")
    expect(gemini.textos[1]).toContain("- Hablante 2 (Marlynn Wei): Psiquiatra. Habló de 0:30 a ")
    expect(await deGoogle(id)).toEqual([
      expect.objectContaining({ paso: "transcripcion", estado: "confirmado" }),
      expect.objectContaining({ paso: "transcripcion", estado: "confirmado" }),
    ])
    expect(almacen.obtener(`materiales/${id}/gemini/tramo-001.json`)).toBeDefined()
    expect(almacen.obtener(`materiales/${id}/gemini/tramo-002.json`)).toBeDefined()
    expect(claude.voces).toHaveLength(1)
    expect(claude.voces[0]).toContain('"enVideo":{"nombre":"Marlynn Wei","pista":"Psiquiatra"}')
    expect(await filaGemini(id)).toMatchObject({ minutos_faltantes: null, titulo: "Terapia virtual" })
    const { rows } = await pool.query<{ ubicacion: { hablante?: string; hasta?: number } }>(
      "select ubicacion from public.afirmaciones where material_id = $1",
      [id],
    )
    expect(rows.length).toBeGreaterThan(0)
    for (const { ubicacion } of rows) expect(ubicacion.hablante).toMatch(/^Hablante [12]$/)
  })

  it("hands the names shown on screen to the voices step, tied to a voice or loose (staging Keynote Panel)", async () => {
    // The sure voice creates its author: it goes after the material (on delete set null), so the shared database keeps
    // only the authors other files seed.
    onTestFinished(async () => {
      await limpiar()
      await pool.query("delete from public.autores where nombre = 'Rebecca Brendel'")
    })
    const almacen = almacenEnMemoria()
    simularYoutube({ segundos: 600 })
    const voz = (etiqueta: string, nombre: string, certeza: string) => ({
      etiqueta,
      rol: "expositor",
      nombre,
      frase: null,
      frase_segundo: null,
      certeza,
      autor_existente: null,
    })
    const claude = simularClaude({
      voces: [voz("Hablante 1", "Rebecca Brendel", "alta"), voz("Hablante 2", "Vaile Wright", "media")],
    })
    simularGemini((v) => ({
      cuerpo: {
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    segmentos: turnos(v),
                    enPantalla: [
                      { nombre: "Rebecca Brendel", rol: "Moderadora, APA", hablante: "Hablante 1" },
                      { nombre: "Vaile Wright", rol: "Senior Director, APA", hablante: null },
                    ],
                  }),
                },
              ],
            },
            finishReason: "STOP",
          },
        ],
        usageMetadata: USO,
      },
    }))
    const id = await link(almacen)

    expect(await procesarMaterial(await deps(almacen, LLAVES), id)).toEqual({ resultado: "listo" })
    expect(claude.voces[0]).toContain('"enVideo":{"nombre":"Rebecca Brendel","pista":"Moderadora"}')
    expect(claude.voces[0]).toContain('"enPantallaSinVoz":[{"nombre":"Vaile Wright","rol":"Senior Director, APA"}]')
    // Federico: a name read on screen for a voice still confirms it, but Coni sees where it came from and when to listen.
    const { rows } = await pool.query(
      "select etiqueta, estado, origen_del_nombre, primer_segundo from public.voces where material_id = $1 order by etiqueta",
      [id],
    )
    expect(rows).toEqual([
      { etiqueta: "Hablante 1", estado: "confirmada", origen_del_nombre: "pantalla", primer_segundo: 0 },
      { etiqueta: "Hablante 2", estado: "propuesta", origen_del_nombre: "pantalla", primer_segundo: 30 },
    ])
  })

  it("after a failure on window 3, a retry pays only windows 3 and 4", async () => {
    const almacen = almacenEnMemoria()
    simularYoutube({ segundos: 3660 })
    simularClaude()
    const primera = simularGemini((v, n) => (n === 3 ? 503 : turnos(v)))
    const id = await link(almacen)
    // The same run retried by Trigger.dev keeps its claim on the material.
    const mismaCorrida = await deps(almacen, LLAVES)

    await expect(procesarMaterial(mismaCorrida, id)).rejects.toThrow(/HTTP 503/)
    expect(primera.ventanas).toHaveLength(3)

    const segunda = simularGemini()
    expect(await procesarMaterial(mismaCorrida, id)).toEqual({ resultado: "listo" })
    expect(segunda.ventanas).toEqual([
      { desde: 2280, hasta: 3480 },
      { desde: 3420, hasta: 3660 },
    ])
    const google = await deGoogle(id)
    expect(google.filter((g) => g.estado === "confirmado")).toHaveLength(4)
    expect(google.filter((g) => g.estado === "liberado")).toHaveLength(1)
  })

  it("asks again once for a window answered with times of another reference, then uses the good answer", async () => {
    const almacen = almacenEnMemoria()
    simularYoutube({ segundos: 2340 })
    simularClaude()
    const gemini = simularGemini((v, n) => (n === 2 ? turnos(v, { desplazar: 1140 }) : turnos(v)))
    const id = await link(almacen)

    expect(await procesarMaterial(await deps(almacen, LLAVES), id)).toEqual({ resultado: "listo" })
    expect(gemini.ventanas).toHaveLength(3)
    expect(await deGoogle(id)).toHaveLength(3)
    expect(almacen.obtener(`materiales/${id}/gemini/tramo-002-2.json`)).toBeDefined()
  })

  it("fails the material when the window comes back out of place twice", async () => {
    const almacen = almacenEnMemoria()
    simularYoutube({ segundos: 2340 })
    simularClaude()
    simularGemini((v, n) => (n >= 2 ? turnos(v, { desplazar: 1140 }) : turnos(v)))
    const id = await link(almacen)

    expect(await procesarMaterial(await deps(almacen, LLAVES), id)).toEqual({
      resultado: "fallido",
      motivo: SIN_TRANSCRIPCION,
    })
    expect(await deGoogle(id)).toHaveLength(3)
  })

  it("asks again for a gap as its own window and keeps what is still missing", async () => {
    const almacen = almacenEnMemoria()
    simularYoutube({ segundos: 2340 })
    simularClaude()
    const hueco = { desde: 600, hasta: 900 }
    // The first window skips 600 to 900; asked again, Gemini fills 600 to 750 only.
    const gemini = simularGemini((v, n) =>
      n === 1 ? turnos(v, { saltar: hueco }) : n === 3 ? turnos({ desde: 570, hasta: 750 }) : turnos(v),
    )
    const id = await link(almacen)

    expect(await procesarMaterial(await deps(almacen, LLAVES), id)).toEqual({ resultado: "listo" })
    expect(gemini.ventanas[2]).toEqual({ desde: 570, hasta: 930 })
    expect(almacen.obtener(`materiales/${id}/gemini/tramo-003.json`)).toBeDefined()
    expect((await filaGemini(id))?.minutos_faltantes).toEqual([{ desde: 750, hasta: 900 }])
  })

  it("fails at once, without asking for the gaps, when more than a quarter of the video is missing", async () => {
    const almacen = almacenEnMemoria()
    simularYoutube({ segundos: 2340 })
    const claude = simularClaude()
    // Window 1 hears only its first minute: 1080 s of 2340 are missing, too much to be worth asking again.
    const gemini = simularGemini((v, n) => (n === 1 ? turnos({ desde: 0, hasta: 60 }) : turnos(v)))
    const id = await link(almacen)

    expect(await procesarMaterial(await deps(almacen, LLAVES), id)).toEqual({
      resultado: "fallido",
      motivo: SIN_TRANSCRIPCION,
    })
    expect(gemini.ventanas).toHaveLength(2)
    expect(claude.afirmaciones).toEqual([])
  })

  it("fails a private video before any spend", async () => {
    const almacen = almacenEnMemoria()
    simularYoutube({ segundos: 2340, privacidad: "private" })
    const gemini = simularGemini()
    const id = await link(almacen)

    expect(await procesarMaterial(await deps(almacen, LLAVES), id)).toEqual({
      resultado: "fallido",
      motivo: "Ese video no es público. Pega la transcripción.",
    })
    expect(gemini.ventanas).toEqual([])
    expect(await gastos(id)).toEqual([])
  })

  it("fails a link without a video id without calling anyone", async () => {
    const almacen = almacenEnMemoria()
    const youtube = simularYoutube({ segundos: 2340 })
    const id = await crearMaterial(almacen, { tipo: "link", origen_url: "https://www.youtube.com/@CenterForBioethics" })

    expect(await procesarMaterial(await deps(almacen, LLAVES), id)).toEqual({
      resultado: "fallido",
      motivo: "No reconozco ese enlace de YouTube.",
    })
    expect(youtube.n).toBe(0)
    expect(await gastos(id)).toEqual([])
  })

  it.each([
    ["GEMINI_API_KEY", { llaveGemini: () => undefined }],
    ["YOUTUBE_API_KEY", { llaveYoutube: () => undefined }],
  ])("hands a missing %s to WAV without paying", async (nombre, sinLlave) => {
    const almacen = almacenEnMemoria()
    const youtube = simularYoutube({ segundos: 2340 })
    const gemini = simularGemini()
    const id = await link(almacen)

    const error = await procesarMaterial(await deps(almacen, { ...LLAVES, ...sinLlave }), id).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(FallaDeConfiguracion)
    expect((error as Error).message).toContain(nombre)
    expect(youtube.n).toBe(0)
    expect(gemini.ventanas).toEqual([])
    expect(await gastos(id)).toEqual([])
  })

  it("shows the estimate from the real duration and the date's price before paying", async () => {
    const almacen = almacenEnMemoria()
    simularYoutube({ segundos: 5378 })
    simularGemini(() => 404)
    const id = await link(almacen)
    const ahora = "2026-12-31T12:00:00.000Z"

    await expect(procesarMaterial(await deps(almacen, { ...LLAVES, ahora: () => ahora }), id)).rejects.toThrow()

    const estimado = Number((await filaGemini(id))?.costo_estimado_usd)
    expect(estimado).toBe(estimarAntesDeGemini(5378, "referente", new Date(ahora)))
    expect(estimado).toBeGreaterThan(estimarGemini(5378, new Date(ahora)))
    expect(estimarAntesDeGemini(5378, "referente", new Date("2027-01-01T12:00:00Z"))).toBeGreaterThan(estimado)
  })
})

describe("long videos (5c)", () => {
  it("refuses a video longer than 4 hours before paying anything", async () => {
    const almacen = almacenEnMemoria()
    simularYoutube({ segundos: 4 * 3600 + 1 })
    const gemini = simularGemini()
    const id = await link(almacen)

    expect(await procesarMaterial(await deps(almacen, LLAVES), id)).toEqual({
      resultado: "fallido",
      motivo: "Este video dura más de 4 horas. Pega la transcripción o súbelo en partes.",
    })
    expect(gemini.ventanas).toEqual([])
    expect(await deGoogle(id)).toEqual([])
  })

  it("hands the video to a new run after 15 minutes, which goes on from the windows already paid", async () => {
    const almacen = almacenEnMemoria()
    simularYoutube({ segundos: 2340 })
    simularClaude()
    let reloj = Date.parse("2026-12-20T12:00:00.000Z")
    // Every window takes Gemini 16 minutes: a run pays one, then stops before the next.
    const gemini = simularGemini(undefined, () => {
      reloj += 16 * 60 * 1000
    })
    const id = await link(almacen)
    const seguidos: string[] = []
    const corrida = async (nombre: string) =>
      deps(almacen, {
        ...LLAVES,
        ahora: () => new Date(reloj).toISOString(),
        corrida: nombre,
        seguir: async (materialId) => {
          seguidos.push(`${nombre}:${materialId}`)
        },
      })

    expect(await procesarMaterial(await corrida("run_a"), id)).toEqual({ resultado: "sigue" })
    expect(gemini.ventanas).toHaveLength(1)
    expect(seguidos).toEqual([`run_a:${id}`])
    // Released, with the time of the hand-off: if the new run never starts, the dead-run rescue finds it.
    const soltado = await filaGemini(id)
    expect(soltado).toMatchObject({ estado: "procesando", corrida_id: null })
    expect(new Date(soltado?.corrida_desde ?? 0).getTime()).toBe(reloj)

    // The second run reuses window 1, pays window 2 and, past 15 minutes again, leaves the claims to a third one.
    expect(await procesarMaterial(await corrida("run_b"), id)).toEqual({ resultado: "sigue" })
    expect(gemini.ventanas).toHaveLength(2)

    expect(await procesarMaterial(await corrida("run_c"), id)).toEqual({ resultado: "listo" })
    expect(gemini.ventanas).toHaveLength(2)
    expect(seguidos).toEqual([`run_a:${id}`, `run_b:${id}`])
  })
})

describe("what Gemini charges and refuses (5c)", () => {
  it("records what Gemini billed for an answer nobody can use, and leaves the retry to Coni", async () => {
    const almacen = almacenEnMemoria()
    simularYoutube({ segundos: 600 })
    simularGemini(() => ({
      cuerpo: {
        candidates: [{ content: { parts: [{ text: "{ segmentos: [" }] }, finishReason: "STOP" }],
        usageMetadata: USO,
      },
    }))
    const id = await link(almacen)
    const ahora = "2026-12-20T12:00:00.000Z"

    const error = await procesarMaterial(await deps(almacen, { ...LLAVES, ahora: () => ahora }), id).catch(
      (e: unknown) => e,
    )

    expect(error).toBeInstanceOf(RespuestaInservibleDeGemini)
    expect(await deGoogle(id)).toEqual([
      expect.objectContaining({
        estado: "confirmado",
        real: Number(costoGemini(USO_LEIDO, new Date(ahora)).toFixed(4)),
      }),
    ])
  })

  it("charges one request's reservation, not the whole video's, when an unusable answer does not say its usage", async () => {
    const almacen = almacenEnMemoria()
    simularYoutube({ segundos: 600 })
    simularGemini(() => ({ cuerpo: { candidates: "no" } }))
    const id = await link(almacen)
    const ahora = "2026-12-20T12:00:00.000Z"

    await procesarMaterial(await deps(almacen, { ...LLAVES, ahora: () => ahora }), id).catch((e: unknown) => e)

    expect(await deGoogle(id)).toEqual([
      expect.objectContaining({ estado: "confirmado", real: estimarPedidoGemini(600, new Date(ahora)) }),
    ])
  })

  it("fails only this material when Gemini refuses the video, and sends WAV the API's whole answer", async () => {
    const almacen = almacenEnMemoria()
    simularYoutube({ segundos: 600 })
    simularGemini(() => ({
      cuerpo: { error: { code: 403, status: "PERMISSION_DENIED", message: "This video is age restricted." } },
      estado: 403,
    }))
    const avisos = notificadorEnMemoria()
    const id = await link(almacen)

    expect(await procesarMaterial(await deps(almacen, { ...LLAVES, avisos }), id)).toEqual({
      resultado: "fallido",
      motivo: "Gemini no pudo leer este video. Pega la transcripción.",
    })
    expect(avisos.aWavEnviados).toEqual([
      expect.objectContaining({
        detalle: expect.stringContaining("HTTP 403 PERMISSION_DENIED: This video is age restricted."),
      }),
    ])
  })

  it("prices each window at the moment it is paid, across the change of price on 2027-01-01", async () => {
    const almacen = almacenEnMemoria()
    simularYoutube({ segundos: 2340 })
    simularClaude()
    let reloj = Date.parse("2026-12-31T23:55:00.000Z")
    simularGemini(undefined, () => {
      reloj += 5 * 60 * 1000
    })
    const id = await link(almacen)

    await procesarMaterial(await deps(almacen, { ...LLAVES, ahora: () => new Date(reloj).toISOString() }), id)

    const redondeo = (usd: number) => Number(usd.toFixed(4))
    expect((await deGoogle(id)).map((g) => g.real)).toEqual([
      redondeo(costoGemini(USO_LEIDO, new Date("2026-12-31T23:55:00Z"))),
      redondeo(costoGemini(USO_LEIDO, new Date("2027-01-01T00:00:00Z"))),
    ])
  })
})

describe("YouTube link with a pasted transcript (5c)", () => {
  it("keeps the 5a path: no Data API, no Gemini", async () => {
    const almacen = almacenEnMemoria()
    const youtube = simularYoutube({ segundos: 2340 })
    const gemini = simularGemini()
    simularClaude()
    const id = await link(almacen, { texto_pegado: "0:00\nLa ansiedad es una alarma.\n0:15\nSe calibra." })

    expect(await procesarMaterial(await deps(almacen, LLAVES), id)).toEqual({ resultado: "listo" })
    expect(youtube.n).toBe(0)
    expect(gemini.ventanas).toEqual([])
    expect((await material(id)).estado).toBe("listo")
  })
})
