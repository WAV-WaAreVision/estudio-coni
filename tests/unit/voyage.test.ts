// @vitest-environment node
import { delay, HttpResponse, http } from "msw"
import { afterEach, describe, expect, it, vi } from "vitest"
import { FallaDeConfiguracion } from "@/lib/dominio/falla"
import { PausaDeProveedor } from "@/lib/dominio/pausas"
import { detalleTecnico } from "@/lib/produccion/fallas"
import {
  costoReranker,
  costoVoyage,
  costoVoyagePeorCaso,
  DIMENSIONES,
  embeber,
  MODELO_RERANKER,
  reordenar,
} from "@/lib/proveedores/voyage"
import { servidor } from "../msw"

const URL_VOYAGE = "https://api.voyageai.com/v1/embeddings"
const CLAVE = "pa-secreta-de-prueba"

const vector = (n = DIMENSIONES) => Array.from({ length: n }, (_, i) => i / n)

function responder(vectores: number[][], tokens = 12) {
  const capturas: { cabeceras: Headers; cuerpo: Record<string, unknown> }[] = []
  servidor.use(
    http.post(URL_VOYAGE, async ({ request }) => {
      capturas.push({ cabeceras: request.headers, cuerpo: (await request.json()) as Record<string, unknown> })
      return HttpResponse.json({
        object: "list",
        data: vectores.map((embedding, index) => ({ object: "embedding", embedding, index })),
        model: "voyage-3.5",
        usage: { total_tokens: tokens },
      })
    }),
  )
  return capturas
}

describe("embeber", () => {
  it("posts the texts with the key, the model and the input type, and returns the vectors with the tokens", async () => {
    const capturas = responder([vector(), vector()], 20)

    const r = await embeber({ clave: CLAVE, textos: ["uno", "dos"], tipo: "query", modelo: "voyage-3.5" })

    expect(capturas).toHaveLength(1)
    expect(capturas[0]?.cabeceras.get("authorization")).toBe(`Bearer ${CLAVE}`)
    expect(capturas[0]?.cuerpo).toEqual({
      input: ["uno", "dos"],
      model: "voyage-3.5",
      input_type: "query",
      output_dimension: 1024,
    })
    expect(r.vectores).toHaveLength(2)
    expect(r.vectores[0]).toHaveLength(1024)
    expect(r.tokens).toBe(20)
  })

  it("sends the model it is given, always asking for 1024 dimensions", async () => {
    const capturas = responder([vector()])
    await embeber({ clave: CLAVE, textos: ["x"], tipo: "document", modelo: "voyage-4" })
    expect(capturas[0]?.cuerpo).toMatchObject({ model: "voyage-4", output_dimension: 1024 })
  })

  it("sends document as the input type for cards", async () => {
    const capturas = responder([vector()])
    await embeber({ clave: CLAVE, textos: ["ficha"], tipo: "document", modelo: "voyage-3.5" })
    expect(capturas[0]?.cuerpo.input_type).toBe("document")
  })

  it.each([400, 422])(
    "never leaks the key when Voyage answers %i, and does not retry a configuration error",
    async (estado) => {
      servidor.use(http.post(URL_VOYAGE, () => HttpResponse.json({ detail: `bad ${CLAVE}` }, { status: estado })))

      const error = await embeber({ clave: CLAVE, textos: ["x"], tipo: "document", modelo: "voyage-3.5" }).catch(
        (e: unknown) => e,
      )

      expect(error).toBeInstanceOf(FallaDeConfiguracion)
      expect(String((error as Error).message)).not.toContain(CLAVE)
      expect(String((error as Error).message)).toContain(String(estado))
    },
  )

  it.each([400, 401, 402, 403, 422, 500])(
    "measures what Voyage answers on HTTP %i without copying it",
    async (estado) => {
      const cuerpo = JSON.stringify({ detail: [{ loc: ["body", "input"], input: "Marcela contó en sesión" }] })
      servidor.use(http.post(URL_VOYAGE, () => new HttpResponse(cuerpo, { status: estado })))
      const error = await embeber({ clave: CLAVE, textos: ["x"], tipo: "document", modelo: "voyage-3.5" }).catch(
        (e: unknown) => e,
      )
      const detalle = error instanceof PausaDeProveedor ? error.detalle : detalleTecnico(error)
      expect(detalle).toContain(`Voyage respondió HTTP ${estado} (${cuerpo.length} caracteres)`)
      expect(detalle).not.toContain("Marcela")
    },
  )

  it("does not copy a stretch of an answer that is not JSON", async () => {
    servidor.use(http.post(URL_VOYAGE, () => new HttpResponse("Marcela contó en sesión", { status: 200 })))
    const error = await embeber({ clave: CLAVE, textos: ["x"], tipo: "document", modelo: "voyage-3.5" }).catch(
      (e: unknown) => e,
    )
    expect(detalleTecnico(error)).toBe("Error: Voyage devolvió una respuesta ilegible.")
  })

  it.each([
    [401, "llave"],
    [402, "pago"],
    [403, "llave"],
  ])("pauses Voyage on HTTP %i", async (estado, motivo) => {
    servidor.use(http.post(URL_VOYAGE, () => new HttpResponse(`no ${CLAVE}`, { status: estado })))
    const error = await embeber({ clave: CLAVE, textos: ["hola"], tipo: "document", modelo: "voyage-3.5" }).catch(
      (e: unknown) => e,
    )
    expect(error).toBeInstanceOf(PausaDeProveedor)
    expect(error).toMatchObject({ proveedor: "voyage", motivo, http: estado })
    expect((error as PausaDeProveedor).detalle).not.toContain(CLAVE)
  })

  it("raises a plain error on a 500 so it can be retried", async () => {
    servidor.use(http.post(URL_VOYAGE, () => HttpResponse.text("boom", { status: 500 })))
    const error = await embeber({ clave: CLAVE, textos: ["x"], tipo: "document", modelo: "voyage-3.5" }).catch(
      (e: unknown) => e,
    )
    expect(error).toBeInstanceOf(Error)
    expect(error).not.toBeInstanceOf(FallaDeConfiguracion)
  })

  it("fails when a vector does not have 1024 dimensions", async () => {
    responder([vector(512)])
    await expect(embeber({ clave: CLAVE, textos: ["x"], tipo: "document", modelo: "voyage-3.5" })).rejects.toThrow(
      /1024/,
    )
  })

  it("fails when the answer has an unexpected shape", async () => {
    servidor.use(http.post(URL_VOYAGE, () => HttpResponse.json({ data: "nada" })))
    await expect(embeber({ clave: CLAVE, textos: ["x"], tipo: "document", modelo: "voyage-3.5" })).rejects.toThrow(
      /formato inesperado/,
    )
  })

  it("fails when the number of vectors differs from the number of texts", async () => {
    responder([vector()])
    await expect(embeber({ clave: CLAVE, textos: ["a", "b"], tipo: "document", modelo: "voyage-3.5" })).rejects.toThrow(
      /vectores/,
    )
  })
})

describe("costoVoyage", () => {
  it("prices each model per million tokens, and estimates with the dearest one", () => {
    expect(costoVoyage(1_000_000, "voyage-3.5")).toBeCloseTo(0.06, 10)
    expect(costoVoyage(1_000_000, "voyage-4")).toBeCloseTo(0.06, 10)
    expect(costoVoyage(0, "voyage-4")).toBe(0)
    expect(costoVoyagePeorCaso(2_000_000)).toBeCloseTo(0.12, 10)
  })
})

const URL_RERANK = "https://api.voyageai.com/v1/rerank"

function reordenarResponde(data: { index: number; relevance_score: number }[], tokens = 300) {
  const capturas: Record<string, unknown>[] = []
  servidor.use(
    http.post(URL_RERANK, async ({ request }) => {
      capturas.push((await request.json()) as Record<string, unknown>)
      return HttpResponse.json({ object: "list", data, model: "rerank-3", usage: { total_tokens: tokens } })
    }),
  )
  return capturas
}

const pedirReorden = () =>
  reordenar({ clave: CLAVE, consulta: "soledad", documentos: ["uno", "dos", "tres"], esperaMs: 5_000 })

describe("reordenar", () => {
  it("posts the query and every document to rerank-3 and returns each score by index with the tokens", async () => {
    const capturas = reordenarResponde([
      { index: 2, relevance_score: 0.9 },
      { index: 0, relevance_score: 0.4 },
      { index: 1, relevance_score: 0.1 },
    ])

    const r = await pedirReorden()

    expect(MODELO_RERANKER).toBe("rerank-3")
    expect(capturas).toEqual([
      { query: "soledad", documents: ["uno", "dos", "tres"], model: "rerank-3", top_k: 3, truncation: true },
    ])
    expect(r).toEqual({
      puntajes: [
        { indice: 2, puntaje: 0.9 },
        { indice: 0, puntaje: 0.4 },
        { indice: 1, puntaje: 0.1 },
      ],
      tokens: 300,
    })
  })

  it("maps errors as embeber does", async () => {
    for (const [estado, esperado] of [
      [401, { motivo: "llave" }],
      [403, { motivo: "llave" }],
      [402, { motivo: "pago" }],
    ] as const) {
      servidor.use(http.post(URL_RERANK, () => HttpResponse.text("no", { status: estado })))
      const error = await pedirReorden().catch((e: unknown) => e)
      expect(error).toBeInstanceOf(PausaDeProveedor)
      expect(error).toMatchObject(esperado)
    }
    servidor.use(http.post(URL_RERANK, () => HttpResponse.text("mal", { status: 400 })))
    await expect(pedirReorden()).rejects.toBeInstanceOf(FallaDeConfiguracion)
    servidor.use(http.post(URL_RERANK, () => HttpResponse.text("caido", { status: 500 })))
    const caido = await pedirReorden().catch((e: unknown) => e)
    expect(caido).toBeInstanceOf(Error)
    expect(caido).not.toBeInstanceOf(PausaDeProveedor)
    expect(caido).not.toBeInstanceOf(FallaDeConfiguracion)
  })

  it("refuses a score for a document it was not sent and an unexpected shape", async () => {
    reordenarResponde([{ index: 3, relevance_score: 0.5 }])
    await expect(pedirReorden()).rejects.toThrow("Voyage devolvió un puntaje para un texto que no le mandé.")
    servidor.use(http.post(URL_RERANK, () => HttpResponse.json({ results: [] })))
    await expect(pedirReorden()).rejects.toThrow("Voyage devolvió una respuesta con un formato inesperado.")
  })
})

describe("costoReranker", () => {
  it("charges US$ 0.05 per million tokens", () => {
    expect(costoReranker(1_000_000)).toBeCloseTo(0.05)
    expect(costoReranker(3_500)).toBeCloseTo(0.000175)
  })
})

describe("esperaMs", () => {
  it("gives up after the wait it is given", async () => {
    servidor.use(
      http.post(URL_VOYAGE, async () => {
        await delay("infinite")
        return HttpResponse.json({})
      }),
    )
    await expect(
      embeber({ clave: CLAVE, textos: ["x"], tipo: "query", modelo: "voyage-3.5", esperaMs: 50 }),
    ).rejects.toThrow("No pude conectar con Voyage.")
  })
})

describe("reordenar sin documentos", () => {
  it("answers no scores and no tokens without calling Voyage", async () => {
    let llamadas = 0
    servidor.use(
      http.post(URL_RERANK, () => {
        llamadas += 1
        return HttpResponse.json({})
      }),
    )
    await expect(reordenar({ clave: CLAVE, consulta: "soledad", documentos: [] })).resolves.toEqual({
      puntajes: [],
      tokens: 0,
    })
    expect(llamadas).toBe(0)
  })
})

describe("esperas de Voyage", () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it("gives up a rerank after the wait it is given", async () => {
    servidor.use(
      http.post(URL_RERANK, async () => {
        await delay("infinite")
        return HttpResponse.json({})
      }),
    )
    await expect(reordenar({ clave: CLAVE, consulta: "soledad", documentos: ["uno"], esperaMs: 50 })).rejects.toThrow(
      "No pude conectar con Voyage.",
    )
  })

  it("treats a body that stops arriving like a dropped connection", async () => {
    servidor.use(
      http.post(
        URL_RERANK,
        () =>
          new HttpResponse(
            new ReadableStream({
              start(controlador) {
                controlador.enqueue(new TextEncoder().encode('{"data": ['))
              },
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          ),
      ),
    )
    const error = await reordenar({ clave: CLAVE, consulta: "soledad", documentos: ["uno"], esperaMs: 50 }).catch(
      (e: unknown) => e,
    )
    expect(error).toBeInstanceOf(Error)
    expect(error).toMatchObject({ message: "No pude conectar con Voyage." })
  })

  it("keeps embeber's default wait at 60 seconds", async () => {
    const espera = vi.spyOn(AbortSignal, "timeout")
    responder([vector()])
    await embeber({ clave: CLAVE, textos: ["x"], tipo: "query", modelo: "voyage-3.5" })
    expect(espera).toHaveBeenCalledWith(60_000)
  })
})
