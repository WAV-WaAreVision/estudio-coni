import { inspect } from "node:util"
import type { SupabaseClient } from "@supabase/supabase-js"
import { HttpResponse, http } from "msw"
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { anotarApertura, buscarIdeas, cambiarPerilla, type DepsBuscar, leerPerilla } from "@/lib/buscador/buscar"
import { leerCalibracion } from "@/lib/datos/huellas"
import { costoDeBusqueda, type EntradaDeBusqueda, normalizarFrase } from "@/lib/dominio/buscador"
import { notificadorEnMemoria } from "@/lib/proveedores/avisos"
import { costoReranker, costoVoyage } from "@/lib/proveedores/voyage"
import type { Database } from "@/lib/supabase/database.types"
import { servidor } from "../msw"
import { pool, sinLimiteFijado } from "./db"
import { afirmacion, reiniciarHuellas, tema, temasDeRelleno, vec } from "./huellas-comun"
import { clienteDeServicio, credencialesDeServicio, servicioQueFallaEn } from "./servicio"
import { clienteDeConi } from "./sesion-coni"

const URL_EMBEDDINGS = "https://api.voyageai.com/v1/embeddings"
const URL_RERANK = "https://api.voyageai.com/v1/rerank"
const TOKENS_DE_EMBED = 5
const TOKENS_DE_RERANK = 4_000

let coni: SupabaseClient<Database>

async function limpiar(): Promise<void> {
  await pool.query("delete from public.colecciones")
  await pool.query("delete from public.busquedas")
  await pool.query("delete from public.busqueda_terminos")
  await pool.query("delete from public.gastos where paso = 'busqueda'")
  await pool.query("update public.ajustes set tope_mensual_usd = 40")
  await pool.query("update public.ajustes set perilla_del_buscador = 0.5 where id")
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
  origen: "frase",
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

const URL_RPC = (funcion: string) => `${credencialesDeServicio().url}/rest/v1/rpc/${funcion}`

/** Caches `vector` for `frase` under the vigente model, as an earlier search would have. */
async function frasePrevia(frase: string, vector: readonly number[]): Promise<void> {
  const servicio = clienteDeServicio()
  const { modelo } = await leerCalibracion(servicio)
  const { error } = await servicio.rpc("anotar_termino", {
    p_texto: normalizarFrase(frase),
    p_vector: JSON.stringify(vector),
    p_modelo: modelo,
  })
  if (error) throw new Error(error.message)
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
    servidor.use(http.post(URL_RPC("buscar_ideas"), () => HttpResponse.json({ message: "caída" }, { status: 500 })))
    const { deps } = preparar()

    await expect(buscarIdeas(deps, entrada("soledad"))).rejects.toThrow("No pude buscar en la biblioteca")
    expect(await gastosDeBusqueda()).toEqual([{ estado: "confirmado" }])
  })

  it("neither reads nor keeps the vector of a phrase that looks like a person's name", async () => {
    const frase = "lo que dijo Juan Pérez sobre la culpa"
    await frasePrevia(frase, vec({ 3: 1 }))
    const pedidos = voyageResponde(vec({ 0: 1 }))
    const { deps } = preparar()

    const busqueda = await buscarIdeas(deps, entrada(frase))

    expect(busqueda.pareceNombre).toBe(true)
    expect(pedidos.embeddings).toBe(1)
    expect(await laBusqueda()).toMatchObject({ frase: null, modo: "completo" })
    const { rows } = await pool.query("select veces_usado from public.busqueda_terminos")
    expect(rows).toEqual([{ veces_usado: 1 }])
  })

  it("releases the reservation when the phrase was cached and the reranker fails", async () => {
    await afirmacion(vec({ 0: 1 }), { texto: "Soledad en la vejez." })
    await frasePrevia("soledad", vec({ 0: 1 }))
    const pedidos = voyageResponde(vec({ 0: 1 }))
    servidor.use(http.post(URL_RERANK, () => HttpResponse.text("caído", { status: 500 })))
    vi.spyOn(console, "error").mockImplementation(() => undefined)
    const { deps } = preparar()

    expect(await buscarIdeas(deps, entrada("soledad"))).toMatchObject({ modo: "completo" })
    expect(pedidos.embeddings).toBe(0)
    expect(await laBusqueda()).toMatchObject({ con_reranker: false, costo_usd: 0 })
    expect(await gastosDeBusqueda()).toEqual([{ estado: "liberado" }])
  })

  it("settles the spend once when the library answers rows it cannot read", async () => {
    voyageResponde(vec({ 0: 1 }))
    servidor.use(http.post(URL_RPC("buscar_ideas"), () => HttpResponse.json([{ afirmacion_id: 1 }])))
    const { deps } = preparar()

    await expect(buscarIdeas(deps, entrada("soledad"))).rejects.toThrow()
    expect(await gastosDeBusqueda()).toEqual([{ estado: "confirmado" }])
  })

  it("still answers without topics when the topics cannot be read", async () => {
    const id = await afirmacion(null, { texto: "La soledad duele." })
    servidor.use(
      http.post(URL_RPC("temas_por_palabras"), () => HttpResponse.json({ message: "caída" }, { status: 500 })),
    )
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined)
    const { deps } = preparar({ llaveVoyage: undefined })

    const busqueda = await buscarIdeas(deps, entrada("soledad"))

    expect(busqueda.temas).toEqual([])
    expect(busqueda.resultados.map((r) => r.afirmacionId)).toEqual([id])
    expect(error).toHaveBeenCalled()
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
    expect(await gastosDeBusqueda()).toEqual([])
    expect(await laBusqueda()).toMatchObject({ modo: "solo_palabras", motivo_modo: "limite", costo_usd: 0 })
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

  it.each([401, 403])("does not pause Voyage when only the app's key is rejected (%i)", async (estado) => {
    servidor.use(http.post(URL_EMBEDDINGS, () => HttpResponse.text("no", { status: estado })))
    vi.spyOn(console, "error").mockImplementation(() => undefined)
    const { deps } = preparar()

    expect(await buscarIdeas(deps, entrada("soledad"))).toMatchObject({ modo: "solo_palabras", motivo: "proveedor" })
    expect((await pool.query("select 1 from public.pausas_de_proveedor")).rowCount).toBe(0)
    expect(await gastosDeBusqueda()).toEqual([{ estado: "liberado" }])
  })

  it("still searches by words when the email to WAV about the pause fails", async () => {
    const id = await afirmacion(null, { texto: "La soledad duele." })
    servidor.use(http.post(URL_EMBEDDINGS, () => HttpResponse.text("pago", { status: 402 })))
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined)
    const avisos = {
      ...notificadorEnMemoria(),
      aWav: async () => {
        throw new Error("Resend caído")
      },
    }
    const { deps } = preparar({ avisos: () => avisos })

    const busqueda = await buscarIdeas(deps, entrada("soledad"))

    expect(busqueda).toMatchObject({ modo: "solo_palabras", motivo: "proveedor" })
    expect(busqueda.resultados.map((r) => r.afirmacionId)).toEqual([id])
    expect(await gastosDeBusqueda()).toEqual([{ estado: "liberado" }])
    expect(error).toHaveBeenCalled()
  })

  it("still searches by words when the reservation cannot be released", async () => {
    const id = await afirmacion(null, { texto: "La soledad duele." })
    servidor.use(http.post(URL_EMBEDDINGS, () => HttpResponse.text("caído", { status: 500 })))
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined)
    const { deps } = preparar({ servicio: () => servicioQueFallaEn("liberar_gasto") })

    const busqueda = await buscarIdeas(deps, entrada("soledad"))

    expect(busqueda).toMatchObject({ modo: "solo_palabras", motivo: "proveedor" })
    expect(busqueda.resultados.map((r) => r.afirmacionId)).toEqual([id])
    expect(error).toHaveBeenCalled()
  })
  it("searches by words, without Voyage and without logging the phrase, when the spend cannot be reserved", async () => {
    const id = await afirmacion(null, { texto: "La soledad duele." })
    let llamoAVoyage = false
    servidor.use(
      http.post(URL_EMBEDDINGS, () => {
        llamoAVoyage = true
        return HttpResponse.text("no debía llamar", { status: 500 })
      }),
    )
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined)
    const { deps } = preparar({ servicio: () => servicioQueFallaEn("reservar_gasto_general") })

    const busqueda = await buscarIdeas(deps, entrada("soledad"))

    expect(busqueda).toMatchObject({ modo: "solo_palabras", motivo: "proveedor" })
    expect(busqueda.resultados.map((r) => r.afirmacionId)).toEqual([id])
    expect(llamoAVoyage).toBe(false)
    expect(await gastosDeBusqueda()).toEqual([])
    expect(error).toHaveBeenCalled()
    expect(inspect(error.mock.calls, { depth: null })).not.toContain("soledad")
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

async function escenaDeConexiones(vecina = vec({ 0: 0.45, 1: 1 })) {
  const temaA = await tema("Tema A", vec({ 0: 1, 1: 1 }))
  const temaB = await tema("Tema B", vec({ 1: 1 }))
  // Tema B must not be a bridge itself (deviation 15).
  await temasDeRelleno()
  const cerca = await afirmacion(vec({ 0: 1, 1: 1 }), { tema: temaA, texto: "Soledad en la vejez." })
  const lejana = await afirmacion(vecina, { tema: temaB, texto: "Una idea vecina." })
  return { temaA, temaB, cerca, vecina: lejana }
}

async function filasDelRegistro(): Promise<Record<string, unknown>[]> {
  const { rows } = await pool.query(
    `select afirmacion_id, bloque, puesto, via, similitud, camino, bajo_umbral
       from public.busqueda_resultados order by bloque, puesto`,
  )
  return rows
}

describe("buscarIdeas, new connections", () => {
  it("brings a claim of another topic through the nearest topic and logs it in its own block", async () => {
    const { temaA, cerca, vecina } = await escenaDeConexiones()
    voyageResponde(vec({ 0: 1 }))
    const { deps } = preparar()

    const busqueda = await buscarIdeas(deps, entrada("soledad"))

    expect(busqueda.perilla).toBe(0.5)
    expect(busqueda.resultados.map((r) => r.afirmacionId)).toEqual([cerca])
    expect(busqueda.conexiones.estado).toBe("listas")
    expect(busqueda.conexiones.resultados).toEqual([
      expect.objectContaining({
        afirmacionId: vecina,
        texto: "Una idea vecina.",
        temaNombre: "Tema B",
        temaPuente: { id: temaA, nombre: "Tema A" },
        insignias: expect.objectContaining({ tipo: expect.any(String) }),
      }),
    ])
    expect(busqueda.conexiones.resultados[0]).not.toHaveProperty("via")

    const { rows } = await pool.query<{ perilla: number }>("select perilla::float8 as perilla from public.busquedas")
    expect(rows).toEqual([{ perilla: 0.5 }])
    const registro = await filasDelRegistro()
    // One block per claim: the neighbour was a close candidate below the threshold, now logged only as a connection.
    expect(registro.filter((fila) => fila.afirmacion_id === vecina)).toHaveLength(1)
    expect(registro).toEqual([
      expect.objectContaining({ afirmacion_id: cerca, bloque: "cercano", via: "ambas" }),
      expect.objectContaining({
        afirmacion_id: vecina,
        bloque: "conexion",
        puesto: 1,
        via: null,
        similitud: expect.closeTo(0.4104, 3),
        camino: {
          tema_puente_id: temaA,
          tema_puente_nombre: "Tema A",
          salto1: expect.closeTo(Math.SQRT1_2, 3),
          salto2: expect.closeTo(0.935, 2),
          novedad: expect.closeTo(1, 3),
        },
      }),
    ])
  })

  it("says there are none when nothing clears the floor", async () => {
    await escenaDeConexiones(vec({ 1: 1 }))
    voyageResponde(vec({ 0: 1 }))
    const { deps } = preparar()

    expect((await buscarIdeas(deps, entrada("soledad"))).conexiones).toEqual({ estado: "vacias", resultados: [] })
  })

  it("runs with Coni's saved step", async () => {
    await escenaDeConexiones()
    await pool.query("update public.ajustes set perilla_del_buscador = 1 where id")
    voyageResponde(vec({ 0: 1 }))
    const { deps } = preparar()

    expect((await buscarIdeas(deps, entrada("soledad"))).perilla).toBe(1)
    const { rows } = await pool.query<{ perilla: number }>("select perilla::float8 as perilla from public.busquedas")
    expect(rows).toEqual([{ perilla: 1 }])
  })

  it("never asks for connections by words only", async () => {
    await escenaDeConexiones()
    let llamadas = 0
    servidor.use(
      http.post(URL_RPC("conexiones_nuevas"), () => {
        llamadas += 1
        return HttpResponse.json([])
      }),
    )
    const { deps } = preparar({ llaveVoyage: undefined })

    const busqueda = await buscarIdeas(deps, entrada("soledad"))

    expect(llamadas).toBe(0)
    expect(busqueda.conexiones).toEqual({ estado: "sin_significado", resultados: [] })
  })

  it("goes on without connections when they fail, and never logs the phrase", async () => {
    const { cerca, vecina } = await escenaDeConexiones()
    voyageResponde(vec({ 0: 1 }))
    servidor.use(
      http.post(URL_RPC("conexiones_nuevas"), () => HttpResponse.json({ message: "caída" }, { status: 500 })),
    )
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined)
    const { deps } = preparar()

    const busqueda = await buscarIdeas(deps, entrada("soledad"))

    expect(busqueda.resultados.map((r) => r.afirmacionId)).toEqual([cerca])
    expect(busqueda.conexiones).toEqual({ estado: "error", resultados: [] })
    expect(error).toHaveBeenCalledWith(
      "No pude leer las conexiones nuevas; la búsqueda sigue sin ellas",
      expect.anything(),
    )
    expect(inspect(error.mock.calls, { depth: null })).not.toContain("soledad")
    // The neighbour stays a close candidate below the threshold: with no connections, both are logged as close.
    expect(await filasDelRegistro()).toEqual([
      // The test reranker reverses the order it is sent.
      expect.objectContaining({ afirmacion_id: vecina, bloque: "cercano", bajo_umbral: true }),
      expect.objectContaining({ afirmacion_id: cerca, bloque: "cercano", bajo_umbral: false }),
    ])
    expect(await gastosDeBusqueda()).toEqual([{ estado: "confirmado" }])
  })

  it("searches at the default step when the slider cannot be read", async () => {
    const { cerca } = await escenaDeConexiones()
    await pool.query("update public.ajustes set perilla_del_buscador = 1 where id")
    voyageResponde(vec({ 0: 1 }))
    servidor.use(
      http.get(`${credencialesDeServicio().url}/rest/v1/ajustes`, () =>
        HttpResponse.json({ message: "caída" }, { status: 500 }),
      ),
    )
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined)
    const { deps } = preparar()

    const busqueda = await buscarIdeas(deps, entrada("soledad"))

    expect(busqueda.perilla).toBe(0.5)
    expect(busqueda.resultados.map((r) => r.afirmacionId)).toEqual([cerca])
    expect(error).toHaveBeenCalledWith(
      "No pude leer la perilla del buscador; busco con la de siempre",
      expect.anything(),
    )
  })

  it("gives room to connections only when there are some to show", async () => {
    await pool.query("update public.ajustes set perilla_del_buscador = 1 where id")
    const temaA = await tema("Tema A", vec({ 0: 1, 1: 1 }))
    for (let i = 0; i < 22; i += 1) await afirmacion(vec({ 0: 1, 1: 1 }), { tema: temaA, texto: `Soledad ${i}.` })
    voyageResponde(vec({ 0: 1 }))
    const { deps } = preparar()

    const sinConexiones = await buscarIdeas(deps, entrada("soledad"))
    expect(sinConexiones.conexiones.estado).toBe("vacias")
    expect(sinConexiones.resultados).toHaveLength(20)

    const temaB = await tema("Tema B", vec({ 1: 1 }))
    await temasDeRelleno()
    await afirmacion(vec({ 0: 0.45, 1: 1 }), { tema: temaB, texto: "Una idea vecina." })
    const conConexiones = await buscarIdeas(deps, entrada("soledad"))
    expect(conConexiones.conexiones.estado).toBe("listas")
    expect(conConexiones.resultados).toHaveLength(12)
  })

  it("keeps the whole close block when connections fail", async () => {
    await pool.query("update public.ajustes set perilla_del_buscador = 1 where id")
    const temaA = await tema("Tema A", vec({ 0: 1, 1: 1 }))
    for (let i = 0; i < 22; i += 1) await afirmacion(vec({ 0: 1, 1: 1 }), { tema: temaA, texto: `Soledad ${i}.` })
    voyageResponde(vec({ 0: 1 }))
    servidor.use(
      http.post(URL_RPC("conexiones_nuevas"), () => HttpResponse.json({ message: "caída" }, { status: 500 })),
    )
    vi.spyOn(console, "error").mockImplementation(() => undefined)
    const { deps } = preparar()

    expect((await buscarIdeas(deps, entrada("soledad"))).resultados).toHaveLength(20)
  })
})

describe("buscarIdeas, the origin in the log", () => {
  it("tells a slider re-search apart from a phrase she sent", async () => {
    voyageResponde(vec({ 0: 1 }))
    const { deps } = preparar()

    await buscarIdeas(deps, entrada("soledad"))
    await buscarIdeas(deps, entrada("soledad", { origen: "perilla" }))

    const { rows } = await pool.query("select origen from public.busquedas order by creada_en, id")
    expect(rows.map((r) => r.origen).toSorted()).toEqual(["frase", "perilla"])
  })
})

describe("cambiarPerilla", () => {
  it("saves one of the five steps in Coni's account and the next read sees it", async () => {
    await cambiarPerilla(coni, 0.75)

    expect(await leerPerilla(coni)).toBe(0.75)
    const { rows } = await pool.query<{ p: number }>("select perilla_del_buscador::float8 as p from public.ajustes")
    expect(rows).toEqual([{ p: 0.75 }])
  })
})

describe("saving from a search", () => {
  it("tells which results have a confirmed author and in which collections each already is", async () => {
    const confirmada = await afirmacion(null, { texto: "La soledad pesa en invierno." })
    const sinAutor = await afirmacion(null, { texto: "La soledad pesa en verano." })
    await pool.query("update public.afirmaciones set autor_id = null where id = $1", [sinAutor])
    const { rows } = await pool.query<{ id: string }>(
      "insert into public.colecciones (nombre) values ('Para el lunes') returning id",
    )
    const coleccion = rows[0]?.id ?? ""
    await pool.query("insert into public.coleccion_afirmaciones (coleccion_id, afirmacion_id) values ($1, $2)", [
      coleccion,
      confirmada,
    ])
    const { deps } = preparar({ llaveVoyage: undefined })
    const busqueda = await buscarIdeas(deps, entrada("soledad pesa"))
    expect(busqueda.resultados).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          afirmacionId: confirmada,
          autorConfirmado: true,
          guardadaEn: [{ id: coleccion, nombre: "Para el lunes" }],
        }),
        expect.objectContaining({ afirmacionId: sinAutor, autorConfirmado: false, guardadaEn: [] }),
      ]),
    )
  })

  it("treats a claim gone between the search and the saved-state read as not savable", async () => {
    const idea = await afirmacion(null, { texto: "La soledad pesa en otoño." })
    // The claim is deleted after the search found it: the read of authors no longer returns it.
    servidor.use(
      http.get(`${credencialesDeServicio().url}/rest/v1/afirmaciones`, ({ request }) =>
        new URL(request.url).searchParams.get("select") === "id,autor_id" ? HttpResponse.json([]) : undefined,
      ),
    )
    const { deps } = preparar({ llaveVoyage: undefined })

    const busqueda = await buscarIdeas(deps, entrada("soledad pesa"))

    expect(busqueda.resultados).toEqual([
      expect.objectContaining({ afirmacionId: idea, autorConfirmado: false, guardadaEn: [] }),
    ])
  })

  it("still answers, with nothing savable, when the saved-state read fails", async () => {
    await afirmacion(null, { texto: "La soledad pesa en primavera." })
    servidor.use(
      http.get(`${credencialesDeServicio().url}/rest/v1/afirmaciones`, ({ request }) =>
        new URL(request.url).searchParams.get("select") === "id,autor_id"
          ? HttpResponse.json({ message: "caído" }, { status: 500 })
          : undefined,
      ),
    )
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined)
    const { deps } = preparar({ llaveVoyage: undefined })

    const busqueda = await buscarIdeas(deps, entrada("soledad pesa"))

    expect(busqueda.resultados.length).toBeGreaterThan(0)
    for (const r of busqueda.resultados) expect(r).toMatchObject({ autorConfirmado: false, guardadaEn: [] })
    expect(error).toHaveBeenCalledWith(
      "No pude leer el estado de guardado; las tarjetas salen sin guardar",
      expect.anything(),
    )
  })
})
