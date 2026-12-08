// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest"

const { datos, panel } = vi.hoisted(() => ({
  datos: {
    listarTemasParaElegir: vi.fn(async (..._: unknown[]): Promise<unknown[]> => []),
    leerComun: vi.fn(async (..._: unknown[]): Promise<unknown> => null),
    leerSugerenciaNueva: vi.fn(async (..._: unknown[]): Promise<unknown> => null),
  },
  panel: { leerPanelDelTaller: vi.fn(async (..._: unknown[]): Promise<unknown> => null) },
}))
vi.mock("@/lib/sesion/coni", () => ({ exigirConi: async () => ({ db: {} }) }))
vi.mock("@/lib/datos/pantallas", () => ({ leerPresupuesto: async () => ({ limite: 10, usado: 0 }) }))
vi.mock("@/lib/datos/pausas", () => ({ leerPausasAbiertas: async () => [] }))
vi.mock("@/lib/datos/taller", () => datos)
vi.mock("@/lib/taller/panel", () => panel)
vi.mock("@/app/(app)/biblioteca/taller/acciones", () => ({
  combinarAccion: vi.fn(),
  descartarSugerenciaAccion: vi.fn(),
}))
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND")
  },
  redirect: (ruta: string) => {
    throw new Error(`NEXT_REDIRECT ${ruta}`)
  },
  usePathname: () => "/biblioteca/taller",
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
}))

import { type ReactElement, type ReactNode, Suspense } from "react"
import Taller from "@/app/(app)/biblioteca/taller/page"
import { PanelDeSugerencias } from "@/app/(app)/biblioteca/taller/panel-de-sugerencias"
import { SeleccionDeTemas } from "@/app/(app)/biblioteca/taller/seleccion-de-temas"
import { IslaDeSugerencias } from "@/app/(app)/biblioteca/taller/sin-sugerencias"

type Elemento = ReactElement<Record<string, unknown> & { children?: ReactNode }>

/** The elements of the page's tree, without rendering it (its children are server and client components). */
function elementos(nodo: ReactNode): Elemento[] {
  if (Array.isArray(nodo)) return nodo.flatMap(elementos)
  if (nodo === null || typeof nodo !== "object" || !("props" in nodo)) return []
  const elemento = nodo as Elemento
  return [elemento, ...elementos(elemento.props.children)]
}

const conParams = (params: Record<string, string>) => ({ searchParams: Promise.resolve(params) })

beforeEach(() => vi.clearAllMocks())

describe("the Taller page", () => {
  it("keeps the topic picker when the week's suggestions cannot be read", async () => {
    const falla = new Error("No pude leer los pares de temas: se cortó")
    panel.leerPanelDelTaller.mockRejectedValue(falla)
    const arbol = elementos(await Taller(conParams({})))
    expect(arbol.some((e) => e.type === SeleccionDeTemas)).toBe(true)

    // The panel reads in its own island: a boundary around a Suspense, so its failure stays there and is not lost.
    const isla = arbol.find((e) => e.type === IslaDeSugerencias)
    if (!isla) throw new Error("Falta la isla de sugerencias")
    const dentro = elementos(isla.props.children)
    expect(dentro[0]?.type).toBe(Suspense)
    const componente = dentro.find((e) => e.type === PanelDeSugerencias)
    if (!componente) throw new Error("Falta el panel de sugerencias")
    await expect(PanelDeSugerencias(componente.props as Parameters<typeof PanelDeSugerencias>[0])).rejects.toBe(falla)
  })

  it("does not read the suggestions while she has topics picked", async () => {
    const arbol = elementos(await Taller(conParams({ temas: "11111111-1111-4111-8111-111111111111" })))
    expect(arbol.some((e) => e.type === IslaDeSugerencias)).toBe(false)
    expect(panel.leerPanelDelTaller).not.toHaveBeenCalled()
  })
})
