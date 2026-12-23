import { act, fireEvent, render, screen, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, type MockInstance, vi } from "vitest"
import type { Resultado } from "@/lib/acciones/resultado"
import type { Busqueda, ConexionDeBusqueda, ResultadoDeBusqueda } from "@/lib/buscador/buscar"
import { hrefDeTema } from "@/lib/dominio/biblioteca/filtros-de-temas"
import {
  CLAVES_DE_FILTRO,
  caminoEnPalabras,
  ETIQUETAS_DE_FILTRO,
  type OpcionesDeFiltros,
  TEXTOS_DEL_BUSCADOR,
} from "@/lib/dominio/buscador"

const { buscar, abrir, cambiar, parametros } = vi.hoisted(() => ({
  buscar: vi.fn(
    async (_: unknown): Promise<Resultado<{ busqueda: Busqueda }>> => ({ ok: false, error: "sin preparar" }),
  ),
  abrir: vi.fn(async (_: unknown): Promise<Resultado> => ({ ok: true })),
  cambiar: vi.fn(async (_: unknown): Promise<Resultado> => ({ ok: true })),
  parametros: { actual: new URLSearchParams() },
}))
vi.mock("@/app/(app)/biblioteca/buscar/acciones", () => ({
  buscarAccion: buscar,
  abrirResultadoAccion: abrir,
  cambiarPerillaAccion: cambiar,
}))
vi.mock("next/navigation", () => ({
  useSearchParams: () => parametros.actual,
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
}))
vi.mock("@/app/(app)/biblioteca/colecciones/acciones", () => ({ agregarAColeccionAccion: vi.fn() }))

import { BuscadorDeIdeas } from "@/app/(app)/biblioteca/buscar/buscador-de-ideas"
import { agregarAColeccionAccion } from "@/app/(app)/biblioteca/colecciones/acciones"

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
  autorConfirmado: true,
  guardadaEn: [],
}

const TEMA_PUENTE = "00000000-0000-4000-8000-000000000006"
const CONEXION_ID = "00000000-0000-4000-8000-000000000007"

const CONEXION: ConexionDeBusqueda = {
  afirmacionId: CONEXION_ID,
  texto: "Una idea vecina.",
  materialId: MATERIAL,
  materialTitulo: "Otro informe",
  autorNombre: null,
  temaId: null,
  temaNombre: null,
  oculta: false,
  insignias: null,
  autorConfirmado: true,
  guardadaEn: [],
  temaPuente: { id: TEMA_PUENTE, nombre: "Tema puente" },
}

const busqueda = (extra: Partial<Busqueda> = {}): Busqueda => ({
  busquedaId: BUSQUEDA_ID,
  resultados: [RESULTADO],
  temas: [{ id: TEMA, nombre: "Soledad" }],
  modo: "completo",
  motivo: null,
  pareceNombre: false,
  perilla: 0.5,
  conexiones: { estado: "vacias", resultados: [] },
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
    render(<BuscadorDeIdeas colecciones={[]} opciones={OPCIONES} perilla={0.5} />)
    expect(screen.getByLabelText("¿Qué buscas?")).toHaveAttribute(
      "placeholder",
      "Escribe una idea, un nombre o una sigla",
    )
    expect(screen.getByText("Prueba con:")).toBeVisible()
    for (const ejemplo of ["soledad en personas mayores", "OMS salud mental"]) {
      expect(screen.getByRole("button", { name: ejemplo })).toBeVisible()
    }
    expect(document.querySelector("[aria-live='polite']")).toBeInTheDocument()
    expect(buscar).not.toHaveBeenCalled()
  })

  it("searches the phrase with the chosen filters and puts it in the address", async () => {
    responde(busqueda())
    render(<BuscadorDeIdeas colecciones={[]} opciones={OPCIONES} perilla={0.5} />)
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
    render(<BuscadorDeIdeas colecciones={[]} opciones={OPCIONES} perilla={0.5} />)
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
      render(<BuscadorDeIdeas colecciones={[]} opciones={OPCIONES} perilla={0.5} />)
    })
    expect(buscar).toHaveBeenCalledWith({ frase: "OMS", filtros: {}, verOcultas: false })
    expect(screen.getByLabelText("¿Qué buscas?")).toHaveValue("OMS")
    expect(pushState).not.toHaveBeenCalled()
  })

  it("shows each result with where it comes from, how it arrived, its links, and records the opening", async () => {
    responde(busqueda())
    render(<BuscadorDeIdeas colecciones={[]} opciones={OPCIONES} perilla={0.5} />)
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
    const { unmount } = render(<BuscadorDeIdeas colecciones={[]} opciones={OPCIONES} perilla={0.5} />)
    await buscarFrase("Juan Pérez")
    expect(screen.getByText(/Llegaste al límite del mes: busco solo por palabras/)).toBeVisible()
    expect(screen.getByRole("link", { name: "Presupuesto" })).toHaveAttribute("href", "/ajustes/presupuesto")
    expect(
      screen.getByText("Parece el nombre de una persona: busco igual, pero no guardo lo que escribiste."),
    ).toBeVisible()
    unmount()

    responde(busqueda({ modo: "solo_palabras", motivo: "proveedor" }))
    render(<BuscadorDeIdeas colecciones={[]} opciones={OPCIONES} perilla={0.5} />)
    await buscarFrase("soledad")
    expect(screen.getByText("Hoy busco solo por palabras: el buscador por significado no responde.")).toBeVisible()
  })

  it("says when nothing is close enough", async () => {
    responde(busqueda({ resultados: [], temas: [] }))
    render(<BuscadorDeIdeas colecciones={[]} opciones={OPCIONES} perilla={0.5} />)
    await buscarFrase("zzz")
    expect(screen.getByText("No encontré nada suficientemente parecido. Prueba con otras palabras.")).toBeVisible()
  })

  it("shows the action's error", async () => {
    buscar.mockResolvedValue({ ok: false, error: "No pude buscar. Inténtalo de nuevo en un rato." })
    render(<BuscadorDeIdeas colecciones={[]} opciones={OPCIONES} perilla={0.5} />)
    await buscarFrase("soledad")
    expect(screen.getByRole("alert")).toHaveTextContent("No pude buscar. Inténtalo de nuevo en un rato.")
  })

  it("never searches an empty phrase", async () => {
    render(<BuscadorDeIdeas colecciones={[]} opciones={OPCIONES} perilla={0.5} />)
    await buscarFrase("   ")
    expect(buscar).not.toHaveBeenCalled()
  })
  it("moves the focus to the results once her search is back, and keeps it in place when she arrives with one", async () => {
    responde(busqueda())
    const { unmount } = render(<BuscadorDeIdeas colecciones={[]} opciones={OPCIONES} perilla={0.5} />)
    await buscarFrase("soledad")
    expect(screen.getByRole("heading", { level: 2, name: "Lo más cercano" })).toHaveFocus()
    unmount()

    parametros.actual = new URLSearchParams("q=OMS")
    await act(async () => {
      render(<BuscadorDeIdeas colecciones={[]} opciones={OPCIONES} perilla={0.5} />)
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
    render(<BuscadorDeIdeas colecciones={[]} opciones={OPCIONES} perilla={0.5} />)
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
    render(<BuscadorDeIdeas colecciones={[]} opciones={OPCIONES} perilla={0.5} />)
    await buscarFrase("soledad")
    expect(
      screen
        .getByText("Hoy busco solo por palabras: el buscador por significado no responde.")
        .closest("[aria-live='polite']"),
    ).not.toBeNull()
  })

  it("keeps the filters folded under Filtros until she opens them", () => {
    render(<BuscadorDeIdeas colecciones={[]} opciones={OPCIONES} perilla={0.5} />)
    const filtros = screen.getByText("Filtros").closest("details")
    expect(filtros).not.toBeNull()
    expect(filtros).not.toHaveAttribute("open")
    expect(screen.getByRole("switch", { name: "Ver ocultas" })).toHaveAttribute("aria-checked", "false")
  })
  it("searches again when «Atrás» lands on another phrase", async () => {
    parametros.actual = new URLSearchParams("q=OMS")
    responde(busqueda())
    const { rerender } = await act(async () =>
      render(<BuscadorDeIdeas colecciones={[]} opciones={OPCIONES} perilla={0.5} />),
    )
    parametros.actual = new URLSearchParams("q=soledad")
    await act(async () => {
      rerender(<BuscadorDeIdeas colecciones={[]} opciones={OPCIONES} perilla={0.5} />)
    })
    expect(buscar).toHaveBeenCalledTimes(2)
    expect(buscar).toHaveBeenLastCalledWith({ frase: "soledad", filtros: {}, verOcultas: false })
    expect(screen.getByLabelText("¿Qué buscas?")).toHaveValue("soledad")
  })

  it("keeps the newest search's results when an older answer arrives late", async () => {
    const pendientes: ((valor: Resultado<{ busqueda: Busqueda }>) => void)[] = []
    buscar.mockImplementation(
      () =>
        new Promise((resolver) => {
          pendientes.push(resolver)
        }),
    )
    const { rerender } = render(<BuscadorDeIdeas colecciones={[]} opciones={OPCIONES} perilla={0.5} />)
    await buscarFrase("vieja")
    parametros.actual = new URLSearchParams("q=nueva")
    await act(async () => {
      rerender(<BuscadorDeIdeas colecciones={[]} opciones={OPCIONES} perilla={0.5} />)
    })
    const [vieja, nueva] = pendientes
    if (!vieja || !nueva) throw new Error("expected two searches in flight")
    const conTexto = (texto: string) => busqueda({ resultados: [{ ...RESULTADO, texto }] })
    await act(async () => {
      nueva({ ok: true, busqueda: conTexto("La nueva.") })
    })
    await act(async () => {
      vieja({ ok: true, busqueda: conTexto("La vieja.") })
    })
    expect(screen.getByRole("link", { name: "La nueva." })).toBeVisible()
    expect(screen.queryByRole("link", { name: "La vieja." })).not.toBeInTheDocument()
  })

  it("offers one select per filter, nine in all", () => {
    const { container } = render(<BuscadorDeIdeas colecciones={[]} opciones={OPCIONES} perilla={0.5} />)
    expect(container.querySelectorAll("select")).toHaveLength(CLAVES_DE_FILTRO.length)
    expect(CLAVES_DE_FILTRO).toHaveLength(9)
    for (const clave of CLAVES_DE_FILTRO) {
      expect(screen.getByLabelText(ETIQUETAS_DE_FILTRO[clave]).tagName).toBe("SELECT")
    }
  })

  it("records the opening from the claim's own link and from a middle click", async () => {
    responde(busqueda())
    render(<BuscadorDeIdeas colecciones={[]} opciones={OPCIONES} perilla={0.5} />)
    await buscarFrase("soledad")
    fireEvent.click(screen.getByRole("link", { name: "Soledad en la vejez." }), { metaKey: true })
    expect(abrir).toHaveBeenCalledTimes(1)
    for (const nombre of [/^Soledad en la vejez\.$/, /Ver y corregir las etiquetas/, /^Ver en el material$/]) {
      fireEvent(
        screen.getByRole("link", { name: nombre }),
        new MouseEvent("auxclick", { bubbles: true, cancelable: true, button: 1 }),
      )
    }
    expect(abrir).toHaveBeenCalledTimes(4)
    fireEvent(
      screen.getByRole("link", { name: /^Ver en el material$/ }),
      new MouseEvent("auxclick", { bubbles: true, cancelable: true, button: 2 }),
    )
    expect(abrir).toHaveBeenCalledTimes(4)
  })

  it("never searches twice when the address carries the same phrase with spaces", async () => {
    responde(busqueda())
    const { rerender } = render(<BuscadorDeIdeas colecciones={[]} opciones={OPCIONES} perilla={0.5} />)
    await buscarFrase("foo")
    parametros.actual = new URLSearchParams("q=%20foo")
    await act(async () => {
      rerender(<BuscadorDeIdeas colecciones={[]} opciones={OPCIONES} perilla={0.5} />)
    })
    expect(buscar).toHaveBeenCalledTimes(1)
  })

  it("goes back to the examples when «Atrás» lands on the screen without a phrase", async () => {
    parametros.actual = new URLSearchParams("q=OMS")
    responde(busqueda())
    const { rerender } = await act(async () =>
      render(<BuscadorDeIdeas colecciones={[]} opciones={OPCIONES} perilla={0.5} />),
    )
    expect(screen.getByRole("heading", { level: 2, name: "Lo más cercano" })).toBeVisible()
    parametros.actual = new URLSearchParams()
    await act(async () => {
      rerender(<BuscadorDeIdeas colecciones={[]} opciones={OPCIONES} perilla={0.5} />)
    })
    expect(screen.getByText("Prueba con:")).toBeVisible()
    expect(screen.queryByRole("heading", { level: 2, name: "Lo más cercano" })).not.toBeInTheDocument()
    expect(screen.getByLabelText("¿Qué buscas?")).toHaveValue("")
  })

  it("puts the matching topics right after the heading that takes the focus", async () => {
    responde(busqueda())
    render(<BuscadorDeIdeas colecciones={[]} opciones={OPCIONES} perilla={0.5} />)
    await buscarFrase("soledad")
    const titulo = screen.getByRole("heading", { level: 2, name: "Lo más cercano" })
    const tema = screen.getByRole("link", { name: "Soledad" })
    expect(titulo.compareDocumentPosition(tema) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })
  it("takes a phrase that looks like a name out of the address, keeping its results on screen", async () => {
    const replaceState = vi.spyOn(window.history, "replaceState").mockImplementation(() => undefined)
    try {
      responde(busqueda({ pareceNombre: true }))
      const { rerender } = render(<BuscadorDeIdeas colecciones={[]} opciones={OPCIONES} perilla={0.5} />)
      await buscarFrase("Juan Pérez")
      expect(replaceState).toHaveBeenCalledWith(null, "", "/biblioteca/buscar")

      parametros.actual = new URLSearchParams()
      await act(async () => {
        rerender(<BuscadorDeIdeas colecciones={[]} opciones={OPCIONES} perilla={0.5} />)
      })
      expect(screen.getByRole("heading", { level: 2, name: "Lo más cercano" })).toBeVisible()
      expect(screen.getByLabelText("¿Qué buscas?")).toHaveValue("Juan Pérez")
      expect(buscar).toHaveBeenCalledTimes(1)

      replaceState.mockClear()
      responde(busqueda())
      await buscarFrase("soledad")
      expect(replaceState).not.toHaveBeenCalled()
    } finally {
      replaceState.mockRestore()
    }
  })

  it("shows «Conexiones nuevas» under «Lo más cercano», with the path through a topic, and records the opening", async () => {
    responde(busqueda({ conexiones: { estado: "listas", resultados: [CONEXION] } }))
    render(<BuscadorDeIdeas colecciones={[]} opciones={OPCIONES} perilla={0.5} />)
    await buscarFrase("soledad")

    const cercanos = screen.getByRole("heading", { level: 2, name: "Lo más cercano" })
    const titulo = screen.getByRole("heading", { level: 2, name: "Conexiones nuevas" })
    expect(cercanos.compareDocumentPosition(titulo) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    const bloque = within(screen.getByRole("region", { name: "Conexiones nuevas" }))
    expect(bloque.getByRole("link", { name: "Una idea vecina." })).toBeVisible()
    // It arrived by neither channel: no channel label on its card.
    expect(bloque.queryByText(/^Por /)).not.toBeInTheDocument()

    const puente = bloque.getByRole("link", { name: "Tema puente" })
    expect(puente).toHaveAttribute("href", hrefDeTema(TEMA_PUENTE))
    const leido = Array.from(puente.parentElement?.childNodes ?? [])
      .filter((nodo) => !(nodo instanceof Element && nodo.getAttribute("aria-hidden") === "true"))
      .map((nodo) => nodo.textContent)
      .join("")
    expect(leido).toBe(caminoEnPalabras("Tema puente"))
    expect(puente.parentElement?.textContent).toContain("tu frase → ")

    fireEvent.click(bloque.getByRole("link", { name: "Una idea vecina." }), { metaKey: true })
    expect(abrir).toHaveBeenCalledWith({ busquedaId: BUSQUEDA_ID, afirmacionId: CONEXION_ID })
  })

  it("says why there are no connections: words only, or nothing new enough", async () => {
    responde(
      busqueda({
        modo: "solo_palabras",
        motivo: "sin_llave",
        conexiones: { estado: "sin_significado", resultados: [] },
      }),
    )
    render(<BuscadorDeIdeas colecciones={[]} opciones={OPCIONES} perilla={0.5} />)
    await buscarFrase("soledad")
    expect(screen.getByText(TEXTOS_DEL_BUSCADOR.sinSignificado)).toBeVisible()

    for (const estado of ["vacias", "error"] as const) {
      responde(busqueda({ conexiones: { estado, resultados: [] } }))
      await buscarFrase(`soledad ${estado}`)
      expect(screen.getByText(TEXTOS_DEL_BUSCADOR.sinConexiones)).toBeVisible()
    }
  })

  it("starts the slider at the saved step, named for a screen reader", () => {
    render(<BuscadorDeIdeas colecciones={[]} opciones={OPCIONES} perilla={1} />)
    const perilla = screen.getByRole("slider", { name: "Cerca ↔ Explorar" })
    expect(perilla).toHaveAttribute("aria-valuetext", "paso 5 de 5, Explorar")
    expect(screen.getByText("Cerca")).toBeInTheDocument()
    expect(screen.getByText("Explorar")).toBeInTheDocument()
  })

  it("before any search, releasing the slider only saves it", async () => {
    render(<BuscadorDeIdeas colecciones={[]} opciones={OPCIONES} perilla={0.5} />)
    const perilla = screen.getByRole("slider", { name: "Cerca ↔ Explorar" })
    await act(async () => {
      fireEvent.change(perilla, { target: { value: "4" } })
      fireEvent.pointerUp(perilla)
    })
    expect(cambiar).toHaveBeenCalledWith(1)
    expect(buscar).not.toHaveBeenCalled()
  })

  it("saves on release and runs the same phrase again, keeping the previous results dimmed meanwhile", async () => {
    responde(busqueda())
    render(<BuscadorDeIdeas colecciones={[]} opciones={OPCIONES} perilla={0.5} />)
    await buscarFrase("soledad")
    let responder: (resultado: Resultado<{ busqueda: Busqueda }>) => void = () => undefined
    buscar.mockImplementationOnce(
      () =>
        new Promise((listo) => {
          responder = listo
        }),
    )
    const perilla = screen.getByRole("slider", { name: "Cerca ↔ Explorar" })
    expect(perilla).toHaveAttribute("aria-valuetext", "paso 3 de 5")

    await act(async () => {
      fireEvent.change(perilla, { target: { value: "3" } })
      fireEvent.pointerUp(perilla)
    })

    expect(cambiar).toHaveBeenCalledWith(0.75)
    expect(perilla).toHaveAttribute("aria-valuetext", "paso 4 de 5")
    expect(buscar).toHaveBeenCalledTimes(2)
    expect(buscar).toHaveBeenLastCalledWith(expect.objectContaining({ frase: "soledad" }))
    expect(screen.getByText("Buscando en tu biblioteca…").closest("[aria-live='polite']")).not.toBeNull()
    expect(screen.getByRole("link", { name: "Soledad en la vejez." })).toBeVisible()
    for (const nombre of ["Lo más cercano", "Conexiones nuevas"]) {
      expect(screen.getByRole("region", { name: nombre })).toHaveAttribute("aria-busy", "true")
    }

    await act(async () => responder({ ok: true, busqueda: busqueda({ perilla: 0.75 }) }))
    expect(screen.getByRole("region", { name: "Lo más cercano" })).not.toHaveAttribute("aria-busy")
    expect(screen.queryByText("Buscando en tu biblioteca…")).not.toBeInTheDocument()
  })

  it("searches again with the last sent search, marked as the slider's, not with panel changes she has not sent", async () => {
    responde(busqueda())
    render(<BuscadorDeIdeas colecciones={[]} opciones={OPCIONES} perilla={0.5} />)
    fireEvent.change(screen.getByLabelText("Red"), { target: { value: "linkedin" } })
    await buscarFrase("soledad")
    fireEvent.change(screen.getByLabelText(ETIQUETAS_DE_FILTRO.tipo), { target: { value: "dato" } })
    fireEvent.click(screen.getByRole("switch", { name: "Ver ocultas" }))

    await act(async () => {
      fireEvent.change(screen.getByRole("slider", { name: "Cerca ↔ Explorar" }), { target: { value: "4" } })
    })

    expect(buscar).toHaveBeenCalledTimes(2)
    expect(buscar).toHaveBeenLastCalledWith({
      frase: "soledad",
      filtros: { red: "linkedin" },
      verOcultas: false,
      origen: "perilla",
    })
  })

  it("a key release saves too, and releasing on the saved step saves nothing", async () => {
    render(<BuscadorDeIdeas colecciones={[]} opciones={OPCIONES} perilla={0.5} />)
    const perilla = screen.getByRole("slider", { name: "Cerca ↔ Explorar" })
    await act(async () => {
      fireEvent.keyUp(perilla, { key: "Tab" })
    })
    expect(cambiar).not.toHaveBeenCalled()
    await act(async () => {
      fireEvent.change(perilla, { target: { value: "1" } })
      fireEvent.keyUp(perilla, { key: "ArrowLeft" })
      fireEvent.keyUp(perilla, { key: "ArrowLeft" })
    })
    expect(cambiar).toHaveBeenCalledTimes(1)
    expect(cambiar).toHaveBeenCalledWith(0.25)
  })

  it("a failed save says so, puts the slider back and does not search again", async () => {
    responde(busqueda())
    render(<BuscadorDeIdeas colecciones={[]} opciones={OPCIONES} perilla={0.5} />)
    await buscarFrase("soledad")
    cambiar.mockResolvedValueOnce({ ok: false, error: TEXTOS_DEL_BUSCADOR.perillaError })
    const perilla = screen.getByRole("slider", { name: "Cerca ↔ Explorar" })

    await act(async () => {
      fireEvent.change(perilla, { target: { value: "0" } })
      fireEvent.pointerUp(perilla)
    })

    expect(screen.getByRole("alert")).toHaveTextContent(TEXTOS_DEL_BUSCADOR.perillaError)
    expect(perilla).toHaveAttribute("aria-valuetext", "paso 3 de 5")
    expect(buscar).toHaveBeenCalledTimes(1)
  })

  it("saves a change that comes without a release (screen readers, switch access), and on leaving the slider", async () => {
    render(<BuscadorDeIdeas colecciones={[]} opciones={OPCIONES} perilla={0.5} />)
    const perilla = screen.getByRole("slider", { name: "Cerca ↔ Explorar" })
    await act(async () => {
      fireEvent.change(perilla, { target: { value: "4" } })
    })
    expect(cambiar).toHaveBeenLastCalledWith(1)

    await act(async () => {
      fireEvent.input(perilla, { target: { value: "0" } })
      fireEvent.blur(perilla)
    })
    expect(cambiar).toHaveBeenLastCalledWith(0)
    expect(cambiar).toHaveBeenCalledTimes(2)
  })

  it("with two saves in flight, only the last one counts: an older failure arriving late changes nothing", async () => {
    responde(busqueda())
    render(<BuscadorDeIdeas colecciones={[]} opciones={OPCIONES} perilla={0.5} />)
    await buscarFrase("soledad")
    let fallarPrimero: (resultado: Resultado) => void = () => undefined
    cambiar
      .mockImplementationOnce(
        () =>
          new Promise((listo) => {
            fallarPrimero = listo
          }),
      )
      .mockResolvedValueOnce({ ok: true })
    const perilla = screen.getByRole("slider", { name: "Cerca ↔ Explorar" })

    await act(async () => {
      fireEvent.change(perilla, { target: { value: "3" } })
      fireEvent.pointerUp(perilla)
    })
    await act(async () => {
      fireEvent.change(perilla, { target: { value: "4" } })
      fireEvent.pointerUp(perilla)
    })
    await act(async () => fallarPrimero({ ok: false, error: TEXTOS_DEL_BUSCADOR.perillaError }))

    expect(cambiar).toHaveBeenCalledTimes(2)
    expect(perilla).toHaveAttribute("aria-valuetext", "paso 5 de 5, Explorar")
    expect(screen.queryByRole("alert")).not.toBeInTheDocument()
    expect(buscar).toHaveBeenCalledTimes(2)
  })

  it("a failed save goes back to the last step the server confirmed", async () => {
    render(<BuscadorDeIdeas colecciones={[]} opciones={OPCIONES} perilla={0.5} />)
    const perilla = screen.getByRole("slider", { name: "Cerca ↔ Explorar" })
    await act(async () => {
      fireEvent.change(perilla, { target: { value: "3" } })
    })
    cambiar.mockResolvedValueOnce({ ok: false, error: TEXTOS_DEL_BUSCADOR.perillaError })
    await act(async () => {
      fireEvent.change(perilla, { target: { value: "4" } })
    })
    expect(perilla).toHaveAttribute("aria-valuetext", "paso 4 de 5")
    expect(screen.getByRole("alert")).toHaveTextContent(TEXTOS_DEL_BUSCADOR.perillaError)
  })

  it("moving the slider during a search she started keeps the focus on the slider", async () => {
    render(<BuscadorDeIdeas colecciones={[]} opciones={OPCIONES} perilla={0.5} />)
    let responder: (resultado: Resultado<{ busqueda: Busqueda }>) => void = () => undefined
    buscar.mockImplementationOnce(
      () =>
        new Promise((listo) => {
          responder = listo
        }),
    )
    await buscarFrase("soledad")
    responde(busqueda())
    const perilla = screen.getByRole("slider", { name: "Cerca ↔ Explorar" })
    perilla.focus()

    await act(async () => {
      fireEvent.change(perilla, { target: { value: "3" } })
      fireEvent.pointerUp(perilla)
    })
    await act(async () => responder({ ok: true, busqueda: busqueda() }))

    expect(screen.getByRole("heading", { level: 2, name: "Lo más cercano" })).toBeVisible()
    expect(perilla).toHaveFocus()
  })

  it("a later search that works clears the slider's error", async () => {
    responde(busqueda())
    render(<BuscadorDeIdeas colecciones={[]} opciones={OPCIONES} perilla={0.5} />)
    cambiar.mockResolvedValueOnce({ ok: false, error: TEXTOS_DEL_BUSCADOR.perillaError })
    const perilla = screen.getByRole("slider", { name: "Cerca ↔ Explorar" })
    await act(async () => {
      fireEvent.change(perilla, { target: { value: "0" } })
    })
    expect(screen.getByRole("alert")).toHaveTextContent(TEXTOS_DEL_BUSCADOR.perillaError)

    await buscarFrase("soledad")
    expect(screen.queryByText(TEXTOS_DEL_BUSCADOR.perillaError)).not.toBeInTheDocument()
  })

  it("offers «Guardar en colección» on every card, and asks to confirm the author where it is missing", async () => {
    responde(
      busqueda({
        resultados: [{ ...RESULTADO, autorConfirmado: false }],
        conexiones: { estado: "listas", resultados: [CONEXION] },
      }),
    )
    render(<BuscadorDeIdeas colecciones={[]} opciones={OPCIONES} perilla={0.5} />)
    await buscarFrase("soledad")
    const cercano = within(screen.getByRole("region", { name: "Lo más cercano" }))
    expect(cercano.getByText("Confirma el autor para guardarla")).toBeVisible()
    expect(cercano.queryByRole("button", { name: "Guardar en colección" })).toBeNull()
    const conexiones = within(screen.getByRole("region", { name: "Conexiones nuevas" }))
    expect(conexiones.getByRole("button", { name: "Guardar en colección" })).toBeVisible()
  })

  it("saves a connection into one of her collections with its bridge topic and the search", async () => {
    const COLECCION = { id: "00000000-0000-4000-8000-000000000009", nombre: "Vejez" }
    vi.mocked(agregarAColeccionAccion).mockResolvedValue({ ok: true, coleccion: COLECCION, yaEstaba: false })
    responde(busqueda({ resultados: [], conexiones: { estado: "listas", resultados: [CONEXION] } }))
    render(<BuscadorDeIdeas colecciones={[COLECCION]} opciones={OPCIONES} perilla={0.5} />)
    await buscarFrase("soledad")
    fireEvent.click(screen.getByRole("button", { name: "Guardar en colección" }))
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Vejez" }))
    })
    expect(agregarAColeccionAccion).toHaveBeenCalledWith({
      coleccionId: COLECCION.id,
      afirmacionId: CONEXION_ID,
      temaPuenteId: TEMA_PUENTE,
      busquedaId: BUSQUEDA_ID,
    })
  })

  it("shows where a result is already saved", async () => {
    responde(busqueda({ resultados: [{ ...RESULTADO, guardadaEn: [{ id: "c-1", nombre: "Vejez" }] }] }))
    render(<BuscadorDeIdeas colecciones={[]} opciones={OPCIONES} perilla={0.5} />)
    await buscarFrase("soledad")
    expect(screen.getByText("Guardada en Vejez")).toBeVisible()
  })

  it("lets a connection go to the Taller with its bridge and its own topic", async () => {
    const TEMA_PROPIO = "00000000-0000-4000-8000-000000000008"
    responde(
      busqueda({
        conexiones: { estado: "listas", resultados: [{ ...CONEXION, temaId: TEMA_PROPIO, temaNombre: "Propio" }] },
      }),
    )
    render(<BuscadorDeIdeas colecciones={[]} opciones={OPCIONES} perilla={0.5} />)
    await buscarFrase("soledad")
    expect(screen.getByRole("link", { name: "Combinar en el Taller" })).toHaveAttribute(
      "href",
      `/biblioteca/taller?temas=${TEMA_PUENTE},${TEMA_PROPIO}&desde=buscador`,
    )
  })

  it("gives no «Combinar en el Taller» to a close result, nor to a connection without its own topic", async () => {
    responde(
      busqueda({
        resultados: [{ ...RESULTADO, temaId: TEMA, temaNombre: "Soledad" }],
        conexiones: { estado: "listas", resultados: [CONEXION] },
      }),
    )
    render(<BuscadorDeIdeas colecciones={[]} opciones={OPCIONES} perilla={0.5} />)
    await buscarFrase("soledad")
    expect(screen.queryByRole("link", { name: "Combinar en el Taller" })).toBeNull()
  })

  it("after the slider searches again, a save carries the new search, not the first one", async () => {
    const COLECCION = { id: "00000000-0000-4000-8000-000000000009", nombre: "Vejez" }
    const SEGUNDA = "00000000-0000-4000-8000-00000000000a"
    vi.mocked(agregarAColeccionAccion).mockResolvedValue({ ok: true, coleccion: COLECCION, yaEstaba: false })
    responde(busqueda())
    render(<BuscadorDeIdeas colecciones={[COLECCION]} opciones={OPCIONES} perilla={0.5} />)
    await buscarFrase("soledad")
    responde(busqueda({ busquedaId: SEGUNDA, perilla: 0.75 }))
    const perilla = screen.getByRole("slider", { name: "Cerca ↔ Explorar" })
    await act(async () => {
      fireEvent.change(perilla, { target: { value: "3" } })
      fireEvent.pointerUp(perilla)
    })
    expect(buscar).toHaveBeenCalledTimes(2)
    fireEvent.click(screen.getByRole("button", { name: "Guardar en colección" }))
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Vejez" }))
    })
    expect(agregarAColeccionAccion).toHaveBeenCalledWith(expect.objectContaining({ busquedaId: SEGUNDA }))
  })

  it("a new search with other ideas keeps nothing of what the previous one saved", async () => {
    const COLECCION = { id: "00000000-0000-4000-8000-000000000009", nombre: "Vejez" }
    const OTRA = "00000000-0000-4000-8000-00000000000b"
    vi.mocked(agregarAColeccionAccion).mockResolvedValue({ ok: true, coleccion: COLECCION, yaEstaba: false })
    responde(busqueda())
    render(<BuscadorDeIdeas colecciones={[COLECCION]} opciones={OPCIONES} perilla={0.5} />)
    await buscarFrase("soledad")
    fireEvent.click(screen.getByRole("button", { name: "Guardar en colección" }))
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Vejez" }))
    })
    expect(screen.getByText("Guardada en Vejez")).toBeVisible()

    responde(busqueda({ resultados: [{ ...RESULTADO, afirmacionId: OTRA, texto: "Otra idea." }] }))
    await buscarFrase("duelo")
    expect(screen.getByRole("link", { name: "Otra idea." })).toBeVisible()
    expect(screen.queryByText("Guardada en Vejez")).toBeNull()
  })

  it("saves a close result without a bridge topic", async () => {
    const COLECCION = { id: "00000000-0000-4000-8000-000000000009", nombre: "Vejez" }
    vi.mocked(agregarAColeccionAccion).mockResolvedValue({ ok: true, coleccion: COLECCION, yaEstaba: false })
    responde(busqueda())
    render(<BuscadorDeIdeas colecciones={[COLECCION]} opciones={OPCIONES} perilla={0.5} />)
    await buscarFrase("soledad")
    fireEvent.click(screen.getByRole("button", { name: "Guardar en colección" }))
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Vejez" }))
    })
    expect(agregarAColeccionAccion).toHaveBeenCalledWith({
      coleccionId: COLECCION.id,
      afirmacionId: IDEA,
      temaPuenteId: null,
      busquedaId: BUSQUEDA_ID,
    })
  })

  it("leaves the save out of a card whose author state could not be read", async () => {
    responde(busqueda({ resultados: [{ ...RESULTADO, autorConfirmado: null }] }))
    render(<BuscadorDeIdeas colecciones={[]} opciones={OPCIONES} perilla={0.5} />)
    await buscarFrase("soledad")
    expect(screen.queryByRole("button", { name: "Guardar en colección" })).toBeNull()
    expect(screen.queryByText("Confirma el autor para guardarla")).toBeNull()
  })
})
