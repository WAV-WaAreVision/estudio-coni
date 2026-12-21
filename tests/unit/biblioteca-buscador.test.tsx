import { act, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, type MockInstance, vi } from "vitest"
import type { Resultado } from "@/lib/acciones/resultado"
import type { Busqueda, ResultadoDeBusqueda } from "@/lib/buscador/buscar"
import { ETIQUETAS_DE_FILTRO, type OpcionesDeFiltros } from "@/lib/dominio/buscador"

const { buscar, abrir, parametros } = vi.hoisted(() => ({
  buscar: vi.fn(
    async (_: unknown): Promise<Resultado<{ busqueda: Busqueda }>> => ({ ok: false, error: "sin preparar" }),
  ),
  abrir: vi.fn(async (_: unknown): Promise<Resultado> => ({ ok: true })),
  parametros: { actual: new URLSearchParams() },
}))
vi.mock("@/app/(app)/biblioteca/buscar/acciones", () => ({ buscarAccion: buscar, abrirResultadoAccion: abrir }))
vi.mock("next/navigation", () => ({ useSearchParams: () => parametros.actual }))

import { BuscadorDeIdeas } from "@/app/(app)/biblioteca/buscar/buscador-de-ideas"

const BUSQUEDA_ID = "00000000-0000-4000-8000-000000000001"
const IDEA = "00000000-0000-4000-8000-000000000002"
const MATERIAL = "00000000-0000-4000-8000-000000000003"
const TEMA = "00000000-0000-4000-8000-000000000004"
const PILAR = "00000000-0000-4000-8000-000000000005"

const OPCIONES: OpcionesDeFiltros = {
  pilares: [{ valor: PILAR, etiqueta: "Diagnóstico doble (LinkedIn)", red: "linkedin" }],
  autores: [],
  tipo: [{ valor: "dato", etiqueta: "Dato" }],
  evidencia: [{ valor: "estudio", etiqueta: "Estudio" }],
  publico: [],
  dolor: [],
  emocion: [],
  gancho: [],
}

const RESULTADO: ResultadoDeBusqueda = {
  afirmacionId: IDEA,
  texto: "Soledad en la vejez.",
  materialId: MATERIAL,
  materialTitulo: "Informe OMS",
  autorNombre: null,
  temaId: null,
  temaNombre: null,
  oculta: true,
  via: "ambas",
  insignias: { tipo: "Dato", evidencia: "Estudio", emociones: [] },
}

const busqueda = (extra: Partial<Busqueda> = {}): Busqueda => ({
  busquedaId: BUSQUEDA_ID,
  resultados: [RESULTADO],
  temas: [{ id: TEMA, nombre: "Soledad" }],
  modo: "completo",
  motivo: null,
  pareceNombre: false,
  ...extra,
})

const responde = (b: Busqueda) => buscar.mockResolvedValue({ ok: true, busqueda: b })

async function buscarFrase(frase: string): Promise<void> {
  fireEvent.change(screen.getByLabelText("¿Qué buscas?"), { target: { value: frase } })
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Buscar" }))
  })
}

let pushState: MockInstance<History["pushState"]>

beforeEach(() => {
  parametros.actual = new URLSearchParams()
  pushState = vi.spyOn(window.history, "pushState").mockImplementation(() => undefined)
})
afterEach(() => {
  pushState.mockRestore()
  vi.clearAllMocks()
})

describe("BuscadorDeIdeas", () => {
  it("asks what she is looking for and offers four examples, without searching", () => {
    render(<BuscadorDeIdeas opciones={OPCIONES} />)
    expect(screen.getByLabelText("¿Qué buscas?")).toHaveAttribute(
      "placeholder",
      "Escribe una idea, un nombre o una sigla",
    )
    expect(screen.getByText("Prueba con:")).toBeVisible()
    for (const ejemplo of ["soledad en personas mayores", "OMS salud mental"]) {
      expect(screen.getByRole("button", { name: ejemplo })).toBeVisible()
    }
    expect(buscar).not.toHaveBeenCalled()
  })

  it("searches the phrase with the chosen filters and puts it in the address", async () => {
    responde(busqueda())
    render(<BuscadorDeIdeas opciones={OPCIONES} />)
    fireEvent.change(screen.getByLabelText("Red"), { target: { value: "linkedin" } })
    fireEvent.change(screen.getByLabelText(ETIQUETAS_DE_FILTRO.tipo), { target: { value: "dato" } })
    fireEvent.click(screen.getByRole("switch", { name: "Ver ocultas" }))

    await buscarFrase("  soledad ")

    expect(buscar).toHaveBeenCalledWith({
      frase: "soledad",
      filtros: { red: "linkedin", tipo: "dato" },
      verOcultas: true,
    })
    expect(pushState).toHaveBeenCalledWith(null, "", "/biblioteca/buscar?q=soledad")
  })

  it("searches an example when she taps it", async () => {
    responde(busqueda())
    render(<BuscadorDeIdeas opciones={OPCIONES} />)
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "OMS salud mental" }))
    })
    expect(buscar).toHaveBeenCalledWith({ frase: "OMS salud mental", filtros: {}, verOcultas: false })
    expect(screen.getByLabelText("¿Qué buscas?")).toHaveValue("OMS salud mental")
  })

  it("runs the search in the address when she arrives with one, without pushing it again", async () => {
    parametros.actual = new URLSearchParams("q=OMS")
    responde(busqueda())
    await act(async () => {
      render(<BuscadorDeIdeas opciones={OPCIONES} />)
    })
    expect(buscar).toHaveBeenCalledWith({ frase: "OMS", filtros: {}, verOcultas: false })
    expect(screen.getByLabelText("¿Qué buscas?")).toHaveValue("OMS")
    expect(pushState).not.toHaveBeenCalled()
  })

  it("shows each result with where it comes from, how it arrived, its links, and records the opening", async () => {
    responde(busqueda())
    render(<BuscadorDeIdeas opciones={OPCIONES} />)
    await buscarFrase("soledad")

    expect(screen.getByRole("heading", { level: 2, name: "Lo más cercano" })).toBeVisible()
    expect(screen.getByRole("link", { name: "Soledad" })).toHaveAttribute("href", `/biblioteca/temas/${TEMA}`)
    expect(screen.getByRole("link", { name: "Soledad en la vejez." })).toHaveAttribute(
      "href",
      `/biblioteca/afirmaciones/${IDEA}`,
    )
    expect(screen.getByText("Informe OMS · autor por confirmar · sin tema aún")).toBeVisible()
    expect(screen.getByText("Por palabra y significado")).toBeVisible()
    expect(screen.getByText("Oculta")).toBeVisible()
    const alMaterial = screen.getByRole("link", { name: "Ver en el material" })
    expect(alMaterial).toHaveAttribute("href", `/biblioteca/materiales/${MATERIAL}#idea-${IDEA}`)

    // A modified click: next/link leaves it to the browser, so no router is needed here.
    fireEvent.click(alMaterial, { metaKey: true })
    fireEvent.click(screen.getByRole("link", { name: /Ver y corregir las etiquetas/ }), { metaKey: true })
    expect(abrir).toHaveBeenCalledTimes(2)
    expect(abrir).toHaveBeenCalledWith({ busquedaId: BUSQUEDA_ID, afirmacionId: IDEA })
  })

  it("says why it searched only by words, and when the phrase looked like a name", async () => {
    responde(busqueda({ modo: "solo_palabras", motivo: "limite", pareceNombre: true }))
    const { unmount } = render(<BuscadorDeIdeas opciones={OPCIONES} />)
    await buscarFrase("Juan Pérez")
    expect(screen.getByText(/Llegaste al límite del mes: busco solo por palabras/)).toBeVisible()
    expect(screen.getByRole("link", { name: "Presupuesto" })).toHaveAttribute("href", "/ajustes/presupuesto")
    expect(
      screen.getByText("Parece el nombre de una persona: busco igual, pero no guardo lo que escribiste."),
    ).toBeVisible()
    unmount()

    responde(busqueda({ modo: "solo_palabras", motivo: "proveedor" }))
    render(<BuscadorDeIdeas opciones={OPCIONES} />)
    await buscarFrase("soledad")
    expect(screen.getByText("Hoy busco solo por palabras: el buscador por significado no responde.")).toBeVisible()
  })

  it("says when nothing is close enough", async () => {
    responde(busqueda({ resultados: [], temas: [] }))
    render(<BuscadorDeIdeas opciones={OPCIONES} />)
    await buscarFrase("zzz")
    expect(screen.getByText("No encontré nada suficientemente parecido. Prueba con otras palabras.")).toBeVisible()
  })

  it("shows the action's error", async () => {
    buscar.mockResolvedValue({ ok: false, error: "No pude buscar. Inténtalo de nuevo en un rato." })
    render(<BuscadorDeIdeas opciones={OPCIONES} />)
    await buscarFrase("soledad")
    expect(screen.getByRole("alert")).toHaveTextContent("No pude buscar. Inténtalo de nuevo en un rato.")
  })

  it("never searches an empty phrase", async () => {
    render(<BuscadorDeIdeas opciones={OPCIONES} />)
    await buscarFrase("   ")
    expect(buscar).not.toHaveBeenCalled()
  })
  it("moves the focus to the results once her search is back, and keeps it in place when she arrives with one", async () => {
    responde(busqueda())
    const { unmount } = render(<BuscadorDeIdeas opciones={OPCIONES} />)
    await buscarFrase("soledad")
    expect(screen.getByRole("heading", { level: 2, name: "Lo más cercano" })).toHaveFocus()
    unmount()

    parametros.actual = new URLSearchParams("q=OMS")
    await act(async () => {
      render(<BuscadorDeIdeas opciones={OPCIONES} />)
    })
    expect(screen.getByRole("heading", { level: 2, name: "Lo más cercano" })).not.toHaveFocus()
  })

  it("says it is searching in a live region and never sends a second search while one runs", async () => {
    let terminar: (valor: Resultado<{ busqueda: Busqueda }>) => void = () => undefined
    buscar.mockImplementation(
      () =>
        new Promise((resolver) => {
          terminar = resolver
        }),
    )
    render(<BuscadorDeIdeas opciones={OPCIONES} />)
    await buscarFrase("soledad")
    expect(screen.getByText("Buscando en tu biblioteca…").closest("[aria-live='polite']")).not.toBeNull()
    expect(screen.getByRole("button", { name: "Buscar" })).toHaveAttribute("aria-disabled", "true")

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Buscar" }))
      const formulario = screen.getByLabelText("¿Qué buscas?").closest("form")
      if (!formulario) throw new Error("expected the search form")
      fireEvent.submit(formulario)
    })
    expect(buscar).toHaveBeenCalledTimes(1)

    await act(async () => {
      terminar({ ok: true, busqueda: busqueda() })
    })
    expect(screen.queryByText("Buscando en tu biblioteca…")).not.toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Buscar" })).not.toHaveAttribute("aria-disabled")
  })

  it("announces the notices in the live region", async () => {
    responde(busqueda({ modo: "solo_palabras", motivo: "sin_llave" }))
    render(<BuscadorDeIdeas opciones={OPCIONES} />)
    await buscarFrase("soledad")
    expect(
      screen
        .getByText("Hoy busco solo por palabras: el buscador por significado no responde.")
        .closest("[aria-live='polite']"),
    ).not.toBeNull()
  })

  it("keeps the filters folded under Filtros until she opens them", () => {
    render(<BuscadorDeIdeas opciones={OPCIONES} />)
    const filtros = screen.getByText("Filtros").closest("details")
    expect(filtros).not.toBeNull()
    expect(filtros).not.toHaveAttribute("open")
    expect(screen.getByRole("switch", { name: "Ver ocultas" })).toHaveAttribute("aria-checked", "false")
  })
})
