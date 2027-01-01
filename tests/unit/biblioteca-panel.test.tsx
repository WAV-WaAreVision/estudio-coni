import { render, screen, within } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

vi.mock("@/app/(app)/biblioteca/acciones", () => ({
  reintentarMaterialAccion: vi.fn(),
  borrarMaterialAccion: vi.fn(),
}))
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }) }))
vi.mock("@/app/(app)/acciones-avisar", () => ({ avisarAFedericoAccion: vi.fn() }))

import { PanelDeMaterial, PistaDelPanel } from "@/app/(app)/biblioteca/panel-de-material"
import type { PanelDelMaterial } from "@/lib/datos/biblioteca"

const AHORA = Date.parse("2026-11-02T15:00:00Z")
const ID = "11111111-2222-4333-8444-555555555555"
const panel: PanelDelMaterial = {
  material: {
    id: ID,
    titulo: "Burnout y teletrabajo: revisión 2024",
    autor_id: "a-1",
    autor: "Daniela Ruiz",
    credencial: "investigadora de confianza",
    rol: "referente",
    tipo: "documento",
    estado: "listo",
    motivo_fallo: null,
    costo_estimado_usd: null,
    lote_id: null,
    creado_en: "2026-10-31T12:00:00Z",
    idioma_original: "es",
    origen_url: null,
    minutos_faltantes: null,
    origen_del_audio: null,
    leer_pantalla: false,
  },
  ideas: { total: 12, primeras: ["El aislamiento pesa más que las horas extra.", "Las pausas acordadas protegen."] },
  evidencia: { estudio: 9, opinion: 3 },
  fichaIlegible: false,
  ocurrenciaDeFicha: null,
  fuente: null,
  vocesPorConfirmar: 0,
}

describe("PanelDeMaterial", () => {
  it("says a ready strategy card cannot be read and offers «Avisar a Federico», not «no dejó ideas»", () => {
    const ilegible: PanelDelMaterial = {
      ...panel,
      material: { ...panel.material, rol: "estrategia" },
      ideas: { total: 0, primeras: [] },
      fichaIlegible: true,
      ocurrenciaDeFicha: "f0123456789abcdef",
    }
    render(<PanelDeMaterial panel={ilegible} filtros={{}} ahora={AHORA} avisoAFederico={{ avisado: false }} />)
    expect(screen.getByText("No pude leer la ficha de este material.")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Avisar a Federico" })).toBeInTheDocument()
    expect(screen.queryByText("Este material no dejó ideas.")).toBeNull()
  })

  it("says Federico was told once the email for that card went out", () => {
    const ilegible: PanelDelMaterial = {
      ...panel,
      material: { ...panel.material, rol: "estrategia" },
      ideas: { total: 0, primeras: [] },
      fichaIlegible: true,
      ocurrenciaDeFicha: "f0123456789abcdef",
    }
    render(<PanelDeMaterial panel={ilegible} filtros={{}} ahora={AHORA} avisoAFederico={{ avisado: true }} />)
    expect(screen.getByText("Le avisé a Federico.")).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Avisar a Federico" })).toBeNull()
  })

  it("is a region named by its title, with type, upload day and state on top", () => {
    render(<PanelDeMaterial panel={panel} filtros={{ estado: "listo" }} ahora={AHORA} />)
    const region = screen.getByRole("region", { name: "Burnout y teletrabajo: revisión 2024" })
    expect(region).toHaveTextContent("Documento · subido hace 2 días")
    expect(within(region).getByText("Listo")).toBeInTheDocument()
  })

  it("shows the ideas taken with their count and the first two, and «Ver las 12» opens the detail", () => {
    render(<PanelDeMaterial panel={panel} filtros={{}} ahora={AHORA} />)
    expect(screen.getByRole("heading", { name: "Ideas sacadas", level: 3 })).toBeInTheDocument()
    expect(screen.getByText("12")).toBeInTheDocument()
    expect(screen.getByText("«El aislamiento pesa más que las horas extra.»")).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "Ver las 12" })).toHaveAttribute("href", `/biblioteca/materiales/${ID}`)
  })

  it("says who she is for you with the credential, and folds the technical detail for WAV", () => {
    const { container } = render(<PanelDeMaterial panel={panel} filtros={{}} ahora={AHORA} />)
    expect(screen.getByRole("heading", { name: "¿Quién es para ti?", level: 3 })).toBeInTheDocument()
    const quien = screen.getByRole("heading", { name: "¿Quién es para ti?", level: 3 }).closest("section")
    expect(quien).toHaveTextContent("Daniela Ruiz · investigadora de confianza")
    expect(screen.getByText("Referente")).toBeInTheDocument()
    const detalle = container.querySelector("details")
    expect(detalle).not.toHaveAttribute("open")
    expect(detalle).toHaveTextContent("Detalle para WAV")
    expect(detalle).toHaveTextContent("Evidencia: Estudio 9 · Opinión 3")
    expect(detalle).toHaveTextContent(`Material: ${ID}`)
  })

  it("says the event the material comes from under who it is for her, and nothing when it has none", () => {
    const fuente = {
      id: "f-1",
      nombre: "Simposio de Salud Digital",
      anio: 2025,
      organizador: null,
      enlace: null,
      materiales: 6,
    }
    const { unmount } = render(<PanelDeMaterial panel={{ ...panel, fuente }} filtros={{}} ahora={AHORA} />)
    const quien = screen.getByRole("region", { name: "¿Quién es para ti?" })
    expect(within(quien).getByText("Evento: Simposio de Salud Digital (2025)")).toBeInTheDocument()
    unmount()
    render(<PanelDeMaterial panel={panel} filtros={{}} ahora={AHORA} />)
    expect(screen.queryByText(/^Evento:/)).toBeNull()
  })

  it("says how many voices wait for her, in singular for one, and nothing when none do", () => {
    const { unmount } = render(
      <PanelDeMaterial panel={{ ...panel, vocesPorConfirmar: 1 }} filtros={{}} ahora={AHORA} />,
    )
    expect(screen.getByText("1 voz por confirmar")).toBeInTheDocument()
    unmount()
    const otro = render(<PanelDeMaterial panel={{ ...panel, vocesPorConfirmar: 3 }} filtros={{}} ahora={AHORA} />)
    expect(screen.getByText("3 voces por confirmar")).toBeInTheDocument()
    otro.unmount()
    render(<PanelDeMaterial panel={panel} filtros={{}} ahora={AHORA} />)
    expect(screen.queryByText(/por confirmar/)).toBeNull()
  })

  it("links the author to its page; the reader already gives its id (deviation 6)", () => {
    render(<PanelDeMaterial panel={panel} filtros={{}} ahora={AHORA} />)
    expect(screen.getByRole("link", { name: "Daniela Ruiz" })).toHaveAttribute("href", "/biblioteca/autores/a-1")
  })

  it("has its own close control that keeps the filters", () => {
    render(<PanelDeMaterial panel={panel} filtros={{ estado: "listo" }} ahora={AHORA} />)
    expect(screen.getByRole("link", { name: "Cerrar el panel" })).toHaveAttribute("href", "/biblioteca?estado=listo")
    expect(screen.getByRole("link", { name: "Cerrar el panel" })).toHaveAttribute("data-cierra-panel", ID)
    expect(screen.getByRole("heading", { level: 2 })).toHaveAttribute("id", "panel-titulo")
    expect(screen.getByRole("heading", { level: 2 })).toHaveAttribute("tabindex", "-1")
  })

  it("carries Reintentar for a failed material, and says when there are no ideas yet", () => {
    render(
      <PanelDeMaterial
        panel={{ ...panel, material: { ...panel.material, estado: "fallido" }, ideas: { total: 0, primeras: [] } }}
        filtros={{}}
        ahora={AHORA}
      />,
    )
    expect(screen.getByRole("button", { name: "Reintentar" })).toBeInTheDocument()
    expect(screen.getByText("Las ideas aparecen cuando termina de procesarse.")).toBeInTheDocument()
    expect(screen.queryByRole("link", { name: /^Ver / })).toBeNull()
  })
})

describe("PanelDeMaterial's Borrar", () => {
  it("offers «Borrar material» in the side panel, before «Cerrar el panel»", () => {
    render(<PanelDeMaterial panel={panel} filtros={{}} ahora={AHORA} />)
    const borrar = screen.getByRole("button", { name: "Borrar material" })
    const cerrar = screen.getByRole("link", { name: "Cerrar el panel" })
    expect(borrar.compareDocumentPosition(cerrar) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it("carries Reintentar for a material whose run stopped because she deleted it and then undid it", () => {
    const parado = {
      ...panel,
      material: {
        ...panel.material,
        estado: "procesando",
        motivo_fallo: "Paré de procesarlo porque lo borraste. Toca Reintentar para seguir.",
      },
    }
    render(<PanelDeMaterial panel={parado} filtros={{}} ahora={AHORA} />)
    expect(screen.getByRole("button", { name: "Reintentar" })).toBeInTheDocument()
  })
})

describe("PanelDeMaterial with a single idea", () => {
  it("says «Ver la idea» instead of «Ver las 1»", () => {
    render(<PanelDeMaterial panel={{ ...panel, ideas: { total: 1, primeras: ["Una."] } }} filtros={{}} ahora={AHORA} />)
    expect(screen.getByRole("link", { name: "Ver la idea" })).toBeInTheDocument()
  })
})

describe("PanelDeMaterial spacing", () => {
  it("lets the panel's gap space its sections, with no extra top margin on them", () => {
    render(<PanelDeMaterial panel={panel} filtros={{}} ahora={AHORA} />)
    for (const nombre of ["Ideas sacadas", "¿Quién es para ti?"]) {
      expect(screen.getByRole("region", { name: nombre }).className).not.toMatch(/\bmt-/)
    }
  })
})

describe("PistaDelPanel", () => {
  it("says what the panel is for while nothing is selected", () => {
    render(<PistaDelPanel />)
    expect(
      screen.getByText("Elige un material de la tabla para ver aquí sus ideas y quién es para ti."),
    ).toBeInTheDocument()
  })
})

describe("PanelDeMaterial while it is processing (spec decision 3)", () => {
  const procesando = (extra: Partial<PanelDelMaterial["material"]>) => ({
    ...panel,
    material: { ...panel.material, estado: "procesando", ...extra },
    ideas: { total: 0, primeras: [] },
  })

  it("says under its title what it will cost, and offers no button to confirm it", () => {
    render(<PanelDeMaterial panel={procesando({ costo_estimado_usd: 0.4 })} filtros={{}} ahora={AHORA} />)
    const region = screen.getByRole("region", { name: "Burnout y teletrabajo: revisión 2024" })
    // The exact text, not toHaveTextContent: that one folds the non-breaking space that keeps "US$ 0,40" on one line.
    expect(within(region).getByRole("status").textContent).toBe("Lo estoy procesando. Costará cerca de US$\u00a00,40.")
    expect(within(region).getByText("Procesando")).toBeInTheDocument()
    expect(within(region).queryByRole("button", { name: /^Procesar por/ })).toBeNull()
  })

  it("says only «Lo estoy procesando.» before the estimate, and nothing once it is ready", () => {
    const { unmount } = render(<PanelDeMaterial panel={procesando({})} filtros={{}} ahora={AHORA} />)
    expect(screen.getByRole("status")).toHaveTextContent(/^Lo estoy procesando\.$/)
    unmount()
    render(
      <PanelDeMaterial
        panel={{ ...panel, material: { ...panel.material, costo_estimado_usd: 0.4 } }}
        filtros={{}}
        ahora={AHORA}
      />,
    )
    expect(screen.queryByText(/^Lo estoy procesando/)).toBeNull()
  })
})
