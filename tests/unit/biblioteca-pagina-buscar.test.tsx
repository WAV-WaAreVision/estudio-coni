// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, type MockInstance, vi } from "vitest"

const { colecciones } = vi.hoisted(() => ({
  colecciones: {
    listarColecciones: vi.fn(async (..._: unknown[]): Promise<unknown[]> => []),
    listarColeccionesBreves: vi.fn(async (..._: unknown[]): Promise<unknown[]> => []),
  },
}))
vi.mock("@/lib/sesion/coni", () => ({ exigirConi: async () => ({ db: {} }) }))
vi.mock("@/lib/datos/vocabulario", () => ({ leerCatalogoDeEtiquetas: async () => ({}) }))
// The catalog is only reshaped into the filters' options, which these cases do not look at.
vi.mock("@/lib/dominio/buscador", async (original) => ({
  ...(await original<typeof import("@/lib/dominio/buscador")>()),
  opcionesDeFiltros: () => ({}),
}))
vi.mock("@/lib/datos/pilares", () => ({ leerPilares: async () => [] }))
vi.mock("@/lib/datos/biblioteca", () => ({ listarAutores: async () => [] }))
vi.mock("@/lib/buscador/buscar", () => ({ leerPerilla: async () => 0.5 }))
vi.mock("@/lib/datos/colecciones", () => colecciones)
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
}))
vi.mock("@/app/(app)/biblioteca/buscar/acciones", () => ({
  buscarAccion: vi.fn(),
  abrirResultadoAccion: vi.fn(),
  cambiarPerillaAccion: vi.fn(),
}))
vi.mock("@/app/(app)/biblioteca/colecciones/acciones", () => ({ agregarAColeccionAccion: vi.fn() }))

import type { ReactElement, ReactNode } from "react"
import { BuscadorDeIdeas } from "@/app/(app)/biblioteca/buscar/buscador-de-ideas"
import Buscar from "@/app/(app)/biblioteca/buscar/page"

type Elemento = ReactElement<Record<string, unknown> & { children?: ReactNode }>

function elementos(nodo: ReactNode): Elemento[] {
  if (Array.isArray(nodo)) return nodo.flatMap(elementos)
  if (nodo === null || typeof nodo !== "object" || !("props" in nodo)) return []
  const elemento = nodo as Elemento
  return [elemento, ...elementos(elemento.props.children)]
}

async function buscador(): Promise<Elemento | undefined> {
  return elementos(await Buscar()).find((elemento) => elemento.type === BuscadorDeIdeas)
}

let consola: MockInstance<typeof console.error>

beforeEach(() => {
  consola = vi.spyOn(console, "error").mockImplementation(() => undefined)
})
afterEach(() => {
  consola.mockRestore()
  vi.clearAllMocks()
})

describe("the Buscar page", () => {
  it("hands the picker her collections from the brief read, never the one that counts saved ideas", async () => {
    colecciones.listarColeccionesBreves.mockResolvedValueOnce([{ id: "c-1", nombre: "Vejez" }])
    expect((await buscador())?.props.colecciones).toEqual([{ id: "c-1", nombre: "Vejez" }])
    expect(colecciones.listarColeccionesBreves).toHaveBeenCalledTimes(1)
    expect(colecciones.listarColecciones).not.toHaveBeenCalled()
  })

  it("still draws Buscar with no collections to offer when they cannot be read, and logs why", async () => {
    const falla = new Error("No pude leer las colecciones")
    colecciones.listarColeccionesBreves.mockRejectedValueOnce(falla)
    expect((await buscador())?.props.colecciones).toEqual([])
    expect(consola).toHaveBeenCalledWith(expect.any(String), falla)
  })
})
