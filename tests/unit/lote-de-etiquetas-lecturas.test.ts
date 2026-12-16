// @vitest-environment node
import { createClient } from "@supabase/supabase-js"
import { HttpResponse, http } from "msw"
import { afterEach, describe, expect, it, vi } from "vitest"
import { contarParaRevisarEnInicio, leerRevisionDeEtiquetas } from "@/lib/datos/lote-de-etiquetas"
import type { Database } from "@/lib/supabase/database.types"
import { servidor } from "../msw"

const BASE = "http://127.0.0.1:9"
afterEach(() => vi.restoreAllMocks())

// Every list the catalog needs, empty: enough for the read to get past it.
const LISTAS_VIGENTES = [
  ["tipo", "todas"],
  ["evidencia", "todas"],
  ["publico", "linkedin"],
  ["publico", "instagram"],
  ["dolor", "linkedin"],
  ["dolor", "instagram"],
  ["emocion", "todas"],
  ["gancho", "todas"],
].map(([lista, red], i) => ({ id: i + 1, lista, red, valores: [] }))

const caida = () => servidor.use(http.all(`${BASE}/*`, () => HttpResponse.json({ message: "caída" }, { status: 500 })))

describe("contarParaRevisarEnInicio", () => {
  it("counts 0 and logs the failure when the batch cannot be read, so Inicio still opens", async () => {
    caida()
    const registro = vi.spyOn(console, "error").mockImplementation(() => {})
    expect(await contarParaRevisarEnInicio(createClient<Database>(BASE, "clave-de-prueba"))).toBe(0)
    expect(registro).toHaveBeenCalledWith("No pude contar lo que hay para revisar para Inicio", expect.any(Error))
  })

  it("counts the pending cards the page draws: a pending item whose claim is gone is not counted", async () => {
    servidor.use(
      http.post(`${BASE}/rest/v1/rpc/lote_de_la_semana`, () =>
        HttpResponse.json([
          {
            posicion: 1,
            afirmacion_id: "00000000-0000-4000-8000-000000000001",
            campo: "tipo",
            red: "todas",
            marca_id: null,
            motivo: "sin_clasificar",
            hecha: false,
          },
        ]),
      ),
      http.post(`${BASE}/rest/v1/rpc/voces_de_la_semana`, () => HttpResponse.json([])),
      http.get(`${BASE}/rest/v1/versiones_de_vocabulario`, () => HttpResponse.json(LISTAS_VIGENTES)),
      http.get(`${BASE}/rest/v1/afirmaciones`, () => HttpResponse.json([])),
    )
    const registro = vi.spyOn(console, "error")
    expect(await contarParaRevisarEnInicio(createClient<Database>(BASE, "clave-de-prueba"))).toBe(0)
    expect(registro).not.toHaveBeenCalled()
  })

  it("adds the pending voices", async () => {
    servidor.use(
      http.post(`${BASE}/rest/v1/rpc/lote_de_la_semana`, () => HttpResponse.json([])),
      http.post(`${BASE}/rest/v1/rpc/voces_de_la_semana`, () =>
        HttpResponse.json([
          { posicion: 1, voz_id: "00000000-0000-4000-8000-0000000000a1", hecha: false },
          { posicion: 3, voz_id: "00000000-0000-4000-8000-0000000000a2", hecha: true },
        ]),
      ),
      http.get(`${BASE}/rest/v1/voces`, () =>
        HttpResponse.json(
          ["a1", "a2"].map((sufijo) => ({
            id: `00000000-0000-4000-8000-0000000000${sufijo}`,
            etiqueta: `speaker_${sufijo}`,
            rol: "moderador",
            nombre_propuesto: "Kilian M. Pohl",
            nombre_de_claude: true,
            ideas_descartadas: false,
            frase: null,
            frase_segundo: null,
            autor_id: null,
            estado: sufijo === "a2" ? "confirmada" : "propuesta",
            afirmaciones: 3,
            origen_del_nombre: null,
            primer_segundo: null,
            autores: null,
            materiales: null,
          })),
        ),
      ),
    )
    expect(await contarParaRevisarEnInicio(createClient<Database>(BASE, "clave-de-prueba"))).toBe(1)
  })

  it("reads the week's voices only after the batch read answered, since that read builds the week's batch", async () => {
    const orden: string[] = []
    servidor.use(
      http.post(`${BASE}/rest/v1/rpc/lote_de_la_semana`, async () => {
        orden.push("lote pedido")
        await new Promise((listo) => setTimeout(listo, 20))
        orden.push("lote respondido")
        return HttpResponse.json([])
      }),
      http.post(`${BASE}/rest/v1/rpc/voces_de_la_semana`, () => {
        orden.push("voces pedidas")
        return HttpResponse.json([])
      }),
    )
    expect(await contarParaRevisarEnInicio(createClient<Database>(BASE, "clave-de-prueba"))).toBe(0)
    expect(orden).toEqual(["lote pedido", "lote respondido", "voces pedidas"])
  })
})

describe("leerRevisionDeEtiquetas", () => {
  it("says it failed and logs why, so the page can say it in her words", async () => {
    caida()
    const registro = vi.spyOn(console, "error").mockImplementation(() => {})
    expect(await leerRevisionDeEtiquetas(createClient<Database>(BASE, "clave-de-prueba"))).toEqual({ estado: "error" })
    expect(registro).toHaveBeenCalledWith("No pude cargar las etiquetas para revisar", expect.any(Error))
  })
})
