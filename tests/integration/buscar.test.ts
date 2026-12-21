import type { SupabaseClient } from "@supabase/supabase-js"
import { HttpResponse, http } from "msw"
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { anotarApertura, buscarIdeas, type DepsBuscar } from "@/lib/buscador/buscar"
import { costoDeBusqueda, type EntradaDeBusqueda } from "@/lib/dominio/buscador"
import { notificadorEnMemoria } from "@/lib/proveedores/avisos"
import { costoReranker, costoVoyage } from "@/lib/proveedores/voyage"
import type { Database } from "@/lib/supabase/database.types"
import { servidor } from "../msw"
import { pool, sinLimiteFijado } from "./db"
import { afirmacion, reiniciarHuellas, tema, vec } from "./huellas-comun"
import { clienteDeServicio, credencialesDeServicio } from "./servicio"
import { clienteDeConi } from "./sesion-coni"

const URL_EMBEDDINGS = "https://api.voyageai.com/v1/embeddings"
const URL_RERANK = "https://api.voyageai.com/v1/rerank"
const TOKENS_DE_EMBED = 5
const TOKENS_DE_RERANK = 4_000

let coni: SupabaseClient<Database>

async function limpiar(): Promise<void> {
  await pool.query("delete from public.busquedas")
  await pool.query("delete from public.busqueda_terminos")
  await pool.query("delete from public.gastos where paso = 'busqueda'")
  await pool.query("update public.ajustes set tope_mensual_usd = 40")
  await reiniciarHuellas()
}

beforeAll(async () => {
  coni = await clienteDeConi()
})
beforeEach(async () => {
  await limpiar()
  await sinLimiteFijado()
})
afterEach(() => vi.restoreAllMocks())
afterAll(async () => {
  await limpiar()
  await pool.end()
})

function preparar(extra: Partial<DepsBuscar> = {}) {
  const avisos = notificadorEnMemoria()
  const deps: DepsBuscar = {
    db: coni,
    servicio: clienteDeServicio,
    llaveVoyage: "pa-de-prueba",
    avisos: () => avisos,
    ahora: () => new Date().toISOString(),
    ...extra,
  }
  return { deps, avisos }
}

const entrada = (frase: string, extra: Partial<EntradaDeBusqueda> = {}): EntradaDeBusqueda => ({
  frase,
  filtros: {},
  verOcultas: false,
  ...extra,
})

/** Voyage answers `vector` for any phrase; the reranker reverses the order it is sent, so a test sees it win. */
function voyageResponde(vector: readonly number[]) {
  const pedidos = { embeddings: 0, rerank: 0 }
  servidor.use(
    http.post(URL_EMBEDDINGS, () => {
      pedidos.embeddings += 1
      return HttpResponse.json({ data: [{ embedding: vector, index: 0 }], usage: { total_tokens: TOKENS_DE_EMBED } })
    }),
    http.post(URL_RERANK, async ({ request }) => {
      pedidos.rerank += 1
      const { documents } = (await request.json()) as { documents: string[] }
      return HttpResponse.json({
        object: "list",
        data: documents.map((_, i) => ({ index: i, relevance_score: (i + 1) / (documents.length + 1) })),
        model: "rerank-3",
        usage: { total_tokens: TOKENS_DE_RERANK },
      })
    }),
  )
  return pedidos
}

async function laBusqueda(): Promise<Record<string, unknown> | undefined> {
  const { rows } = await pool.query(
    "select frase, modo, motivo_modo, con_reranker, costo_usd::float8 as costo_usd from public.busquedas",
  )
  return rows[0]
}

async function gastosDeBusqueda(): Promise<{ estado: string }[]> {
  const { rows } = await pool.query<{ estado: string }>("select estado from public.gastos where paso = 'busqueda'")
  return rows
}

describe("buscarIdeas, full mode", () => {
  it("embeds, fuses, reranks, drops what only meaning found below the threshold, charges and logs", async () => {
    const cerca = await afirmacion(vec({ 0: 1 }), { texto: "Soledad en la vejez." })
    const parecida = await afirmacion(vec({ 0: 1, 1: 0.2 }), { texto: "Aislamiento en personas mayores." })
    const lejos = await afirmacion(vec({ 5: 1 }), { texto: "Una receta de cocina." })
    const pedidos = voyageResponde(vec({ 0: 1 }))
    const { deps } = preparar()

    const busqueda = await buscarIdeas(deps, entrada("soledad"))

    expect(pedidos).toEqual({ embeddings: 1, rerank: 1 })
    expect(busqueda).toMatchObject({ modo: "completo", motivo: null, pareceNombre: false })
    expect(busqueda.resultados.map((r) => r.afirmacionId)).toEqual([parecida, cerca])
    expect(busqueda.resultados[1]).toMatchObject({ via: "ambas", texto: "Soledad en la vejez.", oculta: false })
    expect(busqueda.resultados[1]?.insignias).toMatchObject({ tipo: expect.any(String), evidencia: expect.any(String) })
    const costo = costoDeBusqueda(costoVoyage(TOKENS_DE_EMBED, "voyage-3.5"), costoReranker(TOKENS_DE_RERANK))
    expect(await laBusqueda()).toEqual({
      frase: "soledad",
      modo: "completo",
      motivo_modo: null,
      con_reranker: true,
      costo_usd: costo,
    })
    expect(await gastosDeBusqueda()).toEqual([{ estado: "confirmado" }])
    const { rows } = await pool.query(
      "select afirmacion_id, puesto, puesto_sin_reranker, bajo_umbral from public.busqueda_resultados order by puesto",
    )
    expect(rows).toEqual([
      { afirmacion_id: lejos, puesto: 1, puesto_sin_reranker: 3, bajo_umbral: true },
      { afirmacion_id: parecida, puesto: 2, puesto_sin_reranker: 2, bajo_umbral: false },
      { afirmacion_id: cerca, puesto: 3, puesto_sin_reranker: 1, bajo_umbral: false },
    ])
    expect(busqueda.busquedaId).toEqual(expect.any(String))
  })

  it("reuses the vector of a phrase it already embedded", async () => {
    await afirmacion(vec({ 0: 1 }), { texto: "Soledad en la vejez." })
    const pedidos = voyageResponde(vec({ 0: 1 }))
    const { deps } = preparar()

    await buscarIdeas(deps, entrada("soledad"))
    await buscarIdeas(deps, entrada("  Soledad "))

    expect(pedidos.embeddings).toBe(1)
    const { rows } = await pool.query("select texto_normalizado, veces_usado from public.busqueda_terminos")
    expect(rows).toEqual([{ texto_normalizado: "soledad", veces_usado: 2 }])
  })

  it("keeps the fused order and charges only the embedding when the reranker fails", async () => {
    const cerca = await afirmacion(vec({ 0: 1 }), { texto: "Soledad en la vejez." })
    const parecida = await afirmacion(vec({ 0: 1, 1: 0.2 }), { texto: "Aislamiento en personas mayores." })
    voyageResponde(vec({ 0: 1 }))
    servidor.use(http.post(URL_RERANK, () => HttpResponse.text("caído", { status: 500 })))
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined)
    const { deps } = preparar()

    const busqueda = await buscarIdeas(deps, entrada("soledad"))

    expect(busqueda.modo).toBe("completo")
    expect(busqueda.resultados.map((r) => r.afirmacionId)).toEqual([cerca, parecida])
    expect(await laBusqueda()).toMatchObject({
      con_reranker: false,
      costo_usd: costoDeBusqueda(costoVoyage(5, "voyage-3.5"), 0),
    })
    expect(error).toHaveBeenCalled()
  })

  it("still settles the paid embedding when the library cannot be searched", async () => {
    voyageResponde(vec({ 0: 1 }))
    servidor.use(
      http.post(`${credencialesDeServicio().url}/rest/v1/rpc/buscar_ideas`, () =>
        HttpResponse.json({ message: "caída" }, { status: 500 }),
      ),
    )
    const { deps } = preparar()

    await expect(buscarIdeas(deps, entrada("soledad"))).rejects.toThrow("No pude buscar en la biblioteca")
    expect(await gastosDeBusqueda()).toEqual([{ estado: "confirmado" }])
  })

  it("does not keep a phrase that looks like a person's name", async () => {
    voyageResponde(vec({ 0: 1 }))
    const { deps } = preparar()

    const busqueda = await buscarIdeas(deps, entrada("lo que dijo Juan Pérez sobre la culpa"))

    expect(busqueda.pareceNombre).toBe(true)
    expect(await laBusqueda()).toMatchObject({ frase: null, modo: "completo" })
    expect((await pool.query("select 1 from public.busqueda_terminos")).rowCount).toBe(0)
  })
})

describe("buscarIdeas, words only", () => {
  it("searches by words and says why when there is no key", async () => {
    const porPalabra = await afirmacion(vec({ 0: 1 }), { texto: "La soledad duele." })
    await afirmacion(vec({ 0: 1 }), { texto: "Aislamiento en personas mayores." })
    const { deps } = preparar({ llaveVoyage: undefined })

    const busqueda = await buscarIdeas(deps, entrada("soledad"))

    expect(busqueda).toMatchObject({ modo: "solo_palabras", motivo: "sin_llave" })
    expect(busqueda.resultados.map((r) => r.afirmacionId)).toEqual([porPalabra])
    expect(await laBusqueda()).toMatchObject({ modo: "solo_palabras", motivo_modo: "sin_llave", costo_usd: 0 })
    expect(await gastosDeBusqueda()).toEqual([])
  })

  it("does not call Voyage while it is paused", async () => {
    await pool.query(
      "insert into public.pausas_de_proveedor (proveedor, motivo, detalle) values ('voyage', 'pago', 'x')",
    )
    const { deps } = preparar()

    expect(await buscarIdeas(deps, entrada("soledad"))).toMatchObject({ modo: "solo_palabras", motivo: "proveedor" })
    expect(await gastosDeBusqueda()).toEqual([])
  })

  it("does not call Voyage past the month's limit", async () => {
    await pool.query("update public.ajustes set tope_mensual_usd = 0")
    const { deps } = preparar()

    expect(await buscarIdeas(deps, entrada("soledad"))).toMatchObject({ modo: "solo_palabras", motivo: "limite" })
  })

  it("opens Voyage's pause on a 402 and releases the reservation", async () => {
    servidor.use(http.post(URL_EMBEDDINGS, () => HttpResponse.text("pago", { status: 402 })))
    vi.spyOn(console, "error").mockImplementation(() => undefined)
    const { deps, avisos } = preparar()

    expect(await buscarIdeas(deps, entrada("soledad"))).toMatchObject({ modo: "solo_palabras", motivo: "proveedor" })
    const { rows } = await pool.query(
      "select proveedor, motivo from public.pausas_de_proveedor where cerrada_en is null",
    )
    expect(rows).toEqual([{ proveedor: "voyage", motivo: "pago" }])
    expect(avisos.aWavEnviados.length).toBeGreaterThan(0)
    expect(await gastosDeBusqueda()).toEqual([{ estado: "liberado" }])
  })

  it("does not pause Voyage when only the app's key is rejected", async () => {
    servidor.use(http.post(URL_EMBEDDINGS, () => HttpResponse.text("no", { status: 401 })))
    vi.spyOn(console, "error").mockImplementation(() => undefined)
    const { deps } = preparar()

    expect(await buscarIdeas(deps, entrada("soledad"))).toMatchObject({ modo: "solo_palabras", motivo: "proveedor" })
    expect((await pool.query("select 1 from public.pausas_de_proveedor")).rowCount).toBe(0)
  })
})

describe("buscarIdeas, the rest", () => {
  it("lists the topics whose name has the words", async () => {
    const soledad = await tema("Soledad", vec({ 7: 1 }))
    const { deps } = preparar({ llaveVoyage: undefined })

    expect((await buscarIdeas(deps, entrada("soledad"))).temas).toEqual([{ id: soledad, nombre: "Soledad" }])
  })

  it("shows a hidden claim only when asked", async () => {
    const oculta = await afirmacion(null, { texto: "La soledad duele.", excluida: true })
    const { deps } = preparar({ llaveVoyage: undefined })

    expect((await buscarIdeas(deps, entrada("soledad"))).resultados).toEqual([])
    expect((await buscarIdeas(deps, entrada("soledad", { verOcultas: true }))).resultados).toMatchObject([
      { afirmacionId: oculta, oculta: true },
    ])
  })

  it("still answers when the log cannot be written", async () => {
    const id = await afirmacion(null, { texto: "La soledad duele." })
    await pool.query("alter table public.busquedas add constraint sin_registro check (false) not valid")
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined)
    try {
      const { deps } = preparar({ llaveVoyage: undefined })
      const busqueda = await buscarIdeas(deps, entrada("soledad"))
      expect(busqueda.busquedaId).toBeNull()
      expect(busqueda.resultados.map((r) => r.afirmacionId)).toEqual([id])
      expect(error).toHaveBeenCalled()
    } finally {
      await pool.query("alter table public.busquedas drop constraint sin_registro")
    }
  })
})

describe("anotarApertura", () => {
  it("records that she opened a result of that search, and only one of its results", async () => {
    const id = await afirmacion(null, { texto: "La soledad duele." })
    const otra = await afirmacion(null, { texto: "Otra idea." })
    const { deps } = preparar({ llaveVoyage: undefined })
    const { busquedaId } = await buscarIdeas(deps, entrada("soledad"))
    if (!busquedaId) throw new Error("La búsqueda no quedó anotada")

    await anotarApertura(coni, { busquedaId, afirmacionId: id })
    await expect(anotarApertura(coni, { busquedaId, afirmacionId: otra })).rejects.toThrow("No pude anotar")

    const { rows } = await pool.query("select afirmacion_id, tipo from public.busqueda_eventos")
    expect(rows).toEqual([{ afirmacion_id: id, tipo: "abierto" }])
  })
})
