// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest"
import type { LoteConDetalle, LoteLeido } from "@/lib/datos/lotes"

const { esConi, datos } = vi.hoisted(() => ({
  esConi: { valor: false },
  datos: {
    listarLotes: vi.fn(async (..._: unknown[]): Promise<unknown[]> => []),
    leerLote: vi.fn(async (..._: unknown[]): Promise<unknown> => null),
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
vi.mock("@/lib/datos/lotes", () => datos)
vi.mock("@/lib/datos/pausas", () => ({ leerPausasAbiertas: async () => [] }))
vi.mock("@/app/(app)/biblioteca/carpetas/acciones", () => ({}))
vi.mock("@/app/(app)/biblioteca/acciones", () => ({}))

import type { ReactElement, ReactNode } from "react"
import PaginaDeCarpeta from "@/app/(app)/biblioteca/carpetas/[id]/page"
import Carpetas from "@/app/(app)/biblioteca/carpetas/page"
import { ResumenDeCarpeta } from "@/app/(app)/biblioteca/carpetas/resumen-de-carpeta"
import { RefrescoAutomatico } from "@/components/refresco-automatico"
import { LineaDeEstado } from "@/components/ui/linea-de-estado"

type Elemento = ReactElement<Record<string, unknown> & { children?: ReactNode }>

/** The elements of the page's tree, without rendering it (its children are server and client components). */
function elementos(nodo: ReactNode): Elemento[] {
  if (Array.isArray(nodo)) return nodo.flatMap(elementos)
  if (nodo === null || typeof nodo !== "object" || !("props" in nodo)) return []
  const elemento = nodo as Elemento
  return [elemento, ...elementos(elemento.props.children)]
}

const ID = "11111111-2222-4333-8444-555555555555"
function carpeta(lote: Partial<LoteLeido>, extra: Partial<LoteConDetalle> = {}): LoteConDetalle {
  return {
    lote: {
      id: ID,
      autor: "Ana",
      creado_en: "2026-12-29T12:00:00Z",
      estado: "procesando",
      motivoDePausa: null,
      archivos: 1,
      repetidos: 0,
      sinSubir: 0,
      subidaCortada: false,
      estimado: { min: 0.1, max: 1 },
      ...lote,
    },
    materiales: [],
    gastado: 1.3,
    ideas: [],
    ...extra,
  }
}
const abrir = async (id = ID) => elementos(await PaginaDeCarpeta({ params: Promise.resolve({ id }) }))
const de = (arbol: Elemento[], tipo: unknown) => arbol.find((e) => e.type === tipo)?.props

beforeEach(() => {
  vi.clearAllMocks()
  esConi.valor = true
})

describe("the folders' pages", () => {
  it("refuse a session that is not Coni's before reading anything", async () => {
    esConi.valor = false
    await expect(Carpetas()).rejects.toThrow("NEXT_NOT_FOUND")
    await expect(abrir()).rejects.toThrow("NEXT_NOT_FOUND")
    expect(datos.listarLotes).not.toHaveBeenCalled()
    expect(datos.leerLote).not.toHaveBeenCalled()
  })

  it("answer not found for an id that is not one, and for a folder that is not there", async () => {
    await expect(abrir("x")).rejects.toThrow("NEXT_NOT_FOUND")
    expect(datos.leerLote).not.toHaveBeenCalled()
    await expect(abrir()).rejects.toThrow("NEXT_NOT_FOUND")
  })

  it("keeps asking while it works, without a summary yet", async () => {
    datos.leerLote.mockResolvedValueOnce(carpeta({}))
    const arbol = await abrir()
    expect(de(arbol, RefrescoAutomatico)).toMatchObject({ activo: true })
    expect(de(arbol, ResumenDeCarpeta)).toBeUndefined()
  })

  it("explains the brake with its figures, and stops asking", async () => {
    datos.leerLote.mockResolvedValueOnce(carpeta({ estado: "pausado", motivoDePausa: "desvio" }))
    const arbol = await abrir()
    expect(de(arbol, LineaDeEstado)?.titulo).toContain("ya costó US$\u00a01,30 y el máximo estimado era US$\u00a01,00")
    expect(de(arbol, RefrescoAutomatico)).toMatchObject({ activo: false })
  })

  it("keeps asking after a pause while a run ends its step", async () => {
    const material = {
      id: "m",
      titulo: "a",
      tipo: "documento",
      estado: "procesando",
      motivo_fallo: null,
      reprocesado_en: null,
      corrida_desde: "2026-12-29T12:00:00Z",
    }
    datos.leerLote.mockResolvedValueOnce(
      carpeta({ estado: "pausado", motivoDePausa: "coni" }, { materiales: [material] }),
    )
    expect(de(await abrir(), RefrescoAutomatico)).toMatchObject({ activo: true })
  })

  it("tells what it left once it ended", async () => {
    datos.leerLote.mockResolvedValueOnce(
      carpeta({ estado: "terminado" }, { ideas: [{ autor: { id: "a", nombre: "Ana" }, tema: null }] }),
    )
    expect(de(await abrir(), ResumenDeCarpeta)?.resumen).toMatchObject({ total: 1, sinTema: 1 })
  })
})
