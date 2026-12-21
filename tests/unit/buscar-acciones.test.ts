// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { z } from "zod"

const DB = { soy: "el cliente de Coni" }
const BUSQUEDA = { busquedaId: null, resultados: [], temas: [], modo: "completo", motivo: null, pareceNombre: false }

const { buscarIdeas, anotarApertura, cambiarPerilla } = vi.hoisted(() => ({
  buscarIdeas: vi.fn(),
  anotarApertura: vi.fn(),
  cambiarPerilla: vi.fn(),
}))

vi.mock("@/lib/buscador/buscar", () => ({ buscarIdeas, anotarApertura, cambiarPerilla }))
vi.mock("@/lib/acciones/servidor", () => ({
  clienteDeServicio: vi.fn(),
  conSesionDeConi: vi.fn(
    async (
      _nombre: string,
      esquema: z.ZodType,
      entrada: unknown,
      trabajo: (db: unknown, datos: unknown) => Promise<unknown>,
    ) => {
      const datos = esquema.safeParse(entrada)
      return datos.success ? trabajo(DB, datos.data) : { ok: false, error: "solicitud" }
    },
  ),
}))

import { abrirResultadoAccion, buscarAccion, cambiarPerillaAccion } from "@/app/(app)/biblioteca/buscar/acciones"
import { TEXTOS_DEL_BUSCADOR } from "@/lib/dominio/buscador"

const UUID_A = "c0000000-0000-4000-8000-000000000001"
const UUID_B = "c0000000-0000-4000-8000-000000000002"

beforeEach(() => {
  buscarIdeas.mockResolvedValue(BUSQUEDA)
  anotarApertura.mockResolvedValue(undefined)
  cambiarPerilla.mockResolvedValue(undefined)
})
afterEach(() => {
  vi.clearAllMocks()
  vi.unstubAllEnvs()
})

describe("buscarAccion", () => {
  it("searches with Coni's client, Vercel's key and the parsed input", async () => {
    vi.stubEnv("VOYAGE_API_KEY", "pa-de-vercel")

    const resultado = await buscarAccion({ frase: "  soledad ", filtros: { red: "linkedin" }, verOcultas: false })

    expect(resultado).toEqual({ ok: true, busqueda: BUSQUEDA })
    const [deps, entrada] = buscarIdeas.mock.calls[0] ?? []
    expect(deps).toMatchObject({ db: DB, llaveVoyage: "pa-de-vercel" })
    expect(entrada).toEqual({ frase: "soledad", filtros: { red: "linkedin" }, verOcultas: false, origen: "frase" })
  })

  it("passes on a slider re-search as such and refuses any other origin", async () => {
    await buscarAccion({ frase: "soledad", filtros: {}, verOcultas: false, origen: "perilla" })
    expect(buscarIdeas.mock.calls[0]?.[1]).toMatchObject({ origen: "perilla" })
    expect(await buscarAccion({ frase: "soledad", filtros: {}, verOcultas: false, origen: "otro" })).toEqual({
      ok: false,
      error: "solicitud",
    })
  })

  it("treats an empty key as no key", async () => {
    vi.stubEnv("VOYAGE_API_KEY", "")
    await buscarAccion({ frase: "soledad", filtros: {}, verOcultas: false })
    expect(buscarIdeas.mock.calls[0]?.[0]).toMatchObject({ llaveVoyage: undefined })
  })

  it("never searches with a malformed input", async () => {
    expect(await buscarAccion({ frase: "", filtros: {}, verOcultas: false })).toEqual({ ok: false, error: "solicitud" })
    expect(await buscarAccion({ frase: "x", filtros: { color: "rojo" }, verOcultas: false })).toMatchObject({
      ok: false,
    })
    expect(buscarIdeas).not.toHaveBeenCalled()
  })

  it("says it could not search when the search fails, and logs why", async () => {
    buscarIdeas.mockRejectedValueOnce(new Error("la base no responde"))
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined)

    expect(await buscarAccion({ frase: "soledad", filtros: {}, verOcultas: false })).toEqual({
      ok: false,
      error: "No pude buscar. Inténtalo de nuevo en un rato.",
    })
    expect(error).toHaveBeenCalled()
  })
})

describe("abrirResultadoAccion", () => {
  it("records the opening", async () => {
    expect(await abrirResultadoAccion({ busquedaId: UUID_A, afirmacionId: UUID_B })).toEqual({ ok: true })
    expect(anotarApertura).toHaveBeenCalledWith(DB, { busquedaId: UUID_A, afirmacionId: UUID_B })
  })

  it("refuses ids that are not uuids", async () => {
    expect(await abrirResultadoAccion({ busquedaId: "x", afirmacionId: UUID_B })).toMatchObject({ ok: false })
    expect(anotarApertura).not.toHaveBeenCalled()
  })
})

describe("cambiarPerillaAccion", () => {
  it("saves one of the five steps with Coni's client", async () => {
    expect(await cambiarPerillaAccion(0.75)).toEqual({ ok: true })
    expect(cambiarPerilla).toHaveBeenCalledWith(DB, 0.75)
  })

  it("refuses a value off the steps without touching her account", async () => {
    for (const valor of [0.6, "0.5", null]) {
      expect(await cambiarPerillaAccion(valor)).toEqual({ ok: false, error: "solicitud" })
    }
    expect(cambiarPerilla).not.toHaveBeenCalled()
  })

  it("says it could not save, in her words, and logs the cause for WAV", async () => {
    cambiarPerilla.mockRejectedValue(new Error("sin conexión"))
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined)

    expect(await cambiarPerillaAccion(0.25)).toEqual({ ok: false, error: TEXTOS_DEL_BUSCADOR.perillaError })
    expect(error).toHaveBeenCalledWith("No pude guardar la perilla del buscador", expect.any(Error))
  })
})
