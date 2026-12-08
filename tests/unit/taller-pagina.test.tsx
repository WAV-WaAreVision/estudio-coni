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

import type { ReactElement, ReactNode } from "react"
import { BotonCombinar } from "@/app/(app)/biblioteca/taller/boton-combinar"
import Taller from "@/app/(app)/biblioteca/taller/page"
import { SeleccionDeTemas } from "@/app/(app)/biblioteca/taller/seleccion-de-temas"
import { SIN_SUGERENCIAS, SugerenciasDelTaller } from "@/app/(app)/biblioteca/taller/sugerencias"
import { presentarComun } from "@/lib/dominio/taller/comun"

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
  it("reads the week's suggestions with the page and shows them above the picker", async () => {
    const leido = { sugerencias: { tipo: "umbral", texto: "Llevas 3." }, balance: [] }
    panel.leerPanelDelTaller.mockResolvedValue(leido)
    const arbol = elementos(await Taller(conParams({})))
    const sugerencias = arbol.findIndex((e) => e.type === SugerenciasDelTaller)
    expect(arbol[sugerencias]?.props.panel).toBe(leido)
    // Read before the first paint, not streamed in: the picker below never moves when they arrive.
    expect(sugerencias).toBeLessThan(arbol.findIndex((e) => e.type === SeleccionDeTemas))
  })

  it("keeps the topic picker and shows one calm line when the week's suggestions cannot be read", async () => {
    const falla = new Error("No pude leer los pares de temas: se cortó")
    panel.leerPanelDelTaller.mockRejectedValue(falla)
    const registro = vi.spyOn(console, "error").mockImplementation(() => {})
    const arbol = elementos(await Taller(conParams({})))
    expect(arbol.some((e) => e.type === SeleccionDeTemas)).toBe(true)
    expect(arbol.some((e) => e.type === SugerenciasDelTaller)).toBe(false)
    expect(arbol.some((e) => e.props.children === SIN_SUGERENCIAS)).toBe(true)
    expect(registro).toHaveBeenCalledWith("Las sugerencias del Taller no pudieron cargar", falla)
    registro.mockRestore()
  })

  it("does not read the suggestions while she has topics picked", async () => {
    const arbol = elementos(await Taller(conParams({ temas: "11111111-1111-4111-8111-111111111111" })))
    expect(arbol.some((e) => e.type === SugerenciasDelTaller)).toBe(false)
    expect(panel.leerPanelDelTaller).not.toHaveBeenCalled()
  })
})

const A = "11111111-1111-4111-8111-111111111111"
const B = "22222222-2222-4222-8222-222222222222"
const C = "33333333-3333-4333-8333-333333333333"
const SUGERENCIA = "44444444-4444-4444-8444-444444444444"

/** What the topics share, for the picked `ids` (every topic backed by two authors, so she can combine). */
const comunDe = (ids: string[]) =>
  presentarComun({
    temas: ids.map((id) => ({ id, nombre: `Tema ${id.slice(0, 1)}` })),
    pilares: [],
    autoresEnComun: [],
    afirmaciones: { total: 4, fuertes: 2, autores: 2 },
  })

describe("the Taller's «Combinar» from a suggestion", () => {
  beforeEach(() => {
    datos.leerSugerenciaNueva.mockResolvedValue({ id: SUGERENCIA, temas: [A, B] })
  })

  const sugerenciaDelBoton = async (ids: string[]) => {
    datos.leerComun.mockResolvedValue(comunDe(ids))
    const arbol = elementos(await Taller(conParams({ temas: ids.join(","), sugerencia: SUGERENCIA })))
    const boton = arbol.find((e) => e.type === BotonCombinar)
    if (!boton) throw new Error("Falta el botón Combinar")
    return boton.props.sugerenciaId
  }

  it("carries the suggestion while both of its topics are picked, a third one included", async () => {
    expect(await sugerenciaDelBoton([A, B])).toBe(SUGERENCIA)
    expect(await sugerenciaDelBoton([B, A, C])).toBe(SUGERENCIA)
  })

  it("drops the suggestion once one of its topics is no longer picked", async () => {
    expect(await sugerenciaDelBoton([A, C])).toBeNull()
  })

  it("hands the picker the suggestion only while it fits, so adding a topic keeps it", async () => {
    const delSelector = async (ids: string[]) => {
      datos.leerComun.mockResolvedValue(comunDe(ids))
      const arbol = elementos(await Taller(conParams({ temas: ids.join(","), sugerencia: SUGERENCIA })))
      return arbol.find((e) => e.type === SeleccionDeTemas)?.props.sugerencia
    }
    expect(await delSelector([A, B])).toBe(SUGERENCIA)
    expect(await delSelector([A, C])).toBeNull()
  })
})
