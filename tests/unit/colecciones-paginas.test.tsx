// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest"
import type { DetalleDeColeccion, ResumenDeColeccion } from "@/lib/dominio/colecciones"

const { esConi, datos } = vi.hoisted(() => ({
  esConi: { valor: false },
  datos: {
    listarColecciones: vi.fn(async (..._: unknown[]): Promise<ResumenDeColeccion[]> => []),
    leerColeccion: vi.fn(async (..._: unknown[]): Promise<DetalleDeColeccion | null> => null),
  },
}))
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: "u-1", email: "alguien@ejemplo.cl" } } }) },
    rpc: async () => ({ data: esConi.valor, error: null }),
  }),
}))
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND")
  },
  redirect: (ruta: string) => {
    throw new Error(`NEXT_REDIRECT ${ruta}`)
  },
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
}))
vi.mock("@/lib/datos/colecciones", () => datos)
vi.mock("@/app/(app)/biblioteca/colecciones/acciones", () => ({
  renombrarColeccionAccion: vi.fn(),
  borrarColeccionAccion: vi.fn(),
  quitarDeColeccionAccion: vi.fn(),
}))

import type { ReactElement, ReactNode } from "react"
import PaginaDeColeccion from "@/app/(app)/biblioteca/colecciones/[id]/page"
import { ColeccionAbierta } from "@/app/(app)/biblioteca/colecciones/detalle-de-coleccion"
import { ListaDeColecciones } from "@/app/(app)/biblioteca/colecciones/lista-de-colecciones"
import Colecciones from "@/app/(app)/biblioteca/colecciones/page"
import { Volver } from "@/components/ui/volver"

type Elemento = ReactElement<Record<string, unknown> & { children?: ReactNode }>

/** The elements of the page's tree, without rendering it (its children are server and client components). */
function elementos(nodo: ReactNode): Elemento[] {
  if (Array.isArray(nodo)) return nodo.flatMap(elementos)
  if (nodo === null || typeof nodo !== "object" || !("props" in nodo)) return []
  const elemento = nodo as Elemento
  return [elemento, ...elementos(elemento.props.children)]
}

const ID = "11111111-2222-4333-8444-555555555555"
const resumen: ResumenDeColeccion = { id: ID, nombre: "Para el lunes", ideas: 0, actualizadaEn: "2026-12-22T12:00:00Z" }
const detalle: DetalleDeColeccion = {
  id: ID,
  nombre: "Para el lunes",
  actualizadaEn: "2026-12-22T12:00:00Z",
  ideas: [],
}

beforeEach(() => {
  vi.clearAllMocks()
  esConi.valor = true
})

describe("the Colecciones page", () => {
  it("refuses a session that is not Coni's before reading anything", async () => {
    esConi.valor = false
    await expect(Colecciones()).rejects.toThrow("NEXT_NOT_FOUND")
    expect(datos.listarColecciones).not.toHaveBeenCalled()
  })

  it("lays her collections out across the width, none of them open", async () => {
    datos.listarColecciones.mockResolvedValueOnce([resumen])
    const lista = elementos(await Colecciones()).find((e) => e.type === ListaDeColecciones)
    expect(lista?.props).toMatchObject({ colecciones: [resumen], actual: null, disposicion: "grilla" })
  })

  it("lets a failed read reach the Biblioteca's error screen", async () => {
    datos.listarColecciones.mockRejectedValueOnce(new Error("No pude leer las colecciones"))
    await expect(Colecciones()).rejects.toThrow("No pude leer las colecciones")
  })
})

describe("a collection's page", () => {
  it("is not found for an id that is not a uuid, without reading", async () => {
    await expect(PaginaDeColeccion({ params: Promise.resolve({ id: "x" }) })).rejects.toThrow("NEXT_NOT_FOUND")
    expect(datos.leerColeccion).not.toHaveBeenCalled()
    expect(datos.listarColecciones).not.toHaveBeenCalled()
  })

  it("is not found for a collection that is not there", async () => {
    await expect(PaginaDeColeccion({ params: Promise.resolve({ id: ID }) })).rejects.toThrow("NEXT_NOT_FOUND")
    expect(datos.leerColeccion).toHaveBeenCalledWith(expect.anything(), ID)
  })

  it("opens the collection beside the list, which marks it, with a way back to the list", async () => {
    datos.listarColecciones.mockResolvedValueOnce([resumen])
    datos.leerColeccion.mockResolvedValueOnce(detalle)
    const arbol = elementos(await PaginaDeColeccion({ params: Promise.resolve({ id: ID }) }))
    expect(arbol.find((e) => e.type === ColeccionAbierta)?.props.coleccion).toEqual(detalle)
    expect(arbol.find((e) => e.type === ListaDeColecciones)?.props).toMatchObject({
      colecciones: [resumen],
      actual: ID,
      disposicion: "columna",
    })
    expect(arbol.find((e) => e.type === Volver)?.props).toMatchObject({
      href: "/biblioteca/colecciones",
      children: "Colecciones",
    })
  })

  it("lets a failed read reach the Biblioteca's error screen", async () => {
    datos.leerColeccion.mockRejectedValueOnce(new Error("No pude leer la colección"))
    await expect(PaginaDeColeccion({ params: Promise.resolve({ id: ID }) })).rejects.toThrow(
      "No pude leer la colección",
    )
  })
})
