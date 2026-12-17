import { act, fireEvent, render, screen, within } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

const { calificar } = vi.hoisted(() => ({
  calificar: vi.fn(async (_: unknown): Promise<Resultado> => ({ ok: true })),
}))
vi.mock("@/app/(app)/biblioteca/acciones", () => ({ calificarTemaAccion: calificar }))
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }) }))

import { InteresDelTema } from "@/app/(app)/biblioteca/temas/[id]/interes-del-tema"
import { AvisosDeInteres } from "@/app/(app)/biblioteca/temas/avisos-de-interes"
import { PanelDeTema } from "@/app/(app)/biblioteca/temas/panel-de-tema"
import { TablaDeTemas } from "@/app/(app)/biblioteca/temas/tabla-de-temas"
import { TarjetaDeTema } from "@/app/(app)/biblioteca/temas/tarjeta-de-tema"
import type { Resultado } from "@/lib/acciones/resultado"
import type { TemaResumido } from "@/lib/dominio/biblioteca/temas"
import type { Calificacion } from "@/lib/dominio/interes"
import type { Adivinanza } from "@/lib/dominio/interes-adivinado"

const CARGA = "11111111-2222-4333-8444-555555555555"
const PAUSAS = "22222222-2222-4333-8444-555555555555"
const PILAR = "33333333-2222-4333-8444-555555555555"
const carga: TemaResumido = {
  id: CARGA,
  nombre: "Carga mental",
  descripcion: "El peso de lo que nadie ve.",
  pilarId: PILAR,
  ideas: 12,
  autores: 3,
  tratado: true,
}
const pausas: TemaResumido = {
  id: PAUSAS,
  nombre: "Pausas activas",
  descripcion: null,
  pilarId: null,
  ideas: 1,
  autores: 1,
  tratado: false,
}

const ALTO: Calificacion = { nivel: "alto", creadaEn: "2026-12-16T15:00:00Z" }
const ADIVINADO_ALTO: Adivinanza = {
  nivel: "alto",
  territorioNuevo: false,
  seguridad: 0.8,
  vecinos: ["Duelo", "Pareja"],
  motivo: "adivinado",
}
const NUEVO: Adivinanza = {
  nivel: null,
  territorioNuevo: true,
  seguridad: null,
  vecinos: [],
  motivo: "territorio_nuevo",
}
const SIN_ADIVINAR: Adivinanza = {
  nivel: null,
  territorioNuevo: false,
  seguridad: null,
  vecinos: [],
  motivo: "sin_adivinar",
}

const enLista = (tema: TemaResumido, calificacion: Calificacion | null = null) =>
  render(
    <ul>
      <TarjetaDeTema tema={tema} red="instagram" calificacion={calificacion} />
    </ul>,
  )

describe("TarjetaDeTema", () => {
  it("shows the name and the counts without zeros, and opens the topic", () => {
    enLista(carga)
    const tarjeta = screen.getByRole("listitem")
    expect(tarjeta).toHaveTextContent("12 ideas sacadas · 3 autores")
    expect(within(tarjeta).getByRole("link")).toHaveAttribute("href", `/biblioteca/temas/${CARGA}`)
  })

  it("says «Ya lo traté» and «Un solo autor» only when they apply", () => {
    const { unmount } = enLista(carga)
    expect(screen.getByText("Ya lo traté")).toBeInTheDocument()
    expect(screen.queryByText("Un solo autor")).toBeNull()
    unmount()
    enLista(pausas)
    expect(screen.getByRole("listitem")).toHaveTextContent("1 idea sacada · 1 autor")
    expect(screen.getByText("Un solo autor")).toBeInTheDocument()
    expect(screen.queryByText("Ya lo traté")).toBeNull()
  })

  it("rates her interest in the chosen network below the link (change 3a)", () => {
    enLista(carga, ALTO)
    const tarjeta = screen.getByRole("listitem")
    const grupo = within(tarjeta).getByRole("group", { name: "Interés en Instagram" })
    expect(within(grupo).getByRole("button", { name: "Alto" })).toHaveAttribute("aria-pressed", "true")
    expect(within(tarjeta).getAllByRole("link")).toHaveLength(1)
  })

  it("shows the guess under the buttons, never «Sin adivinar» (3b)", () => {
    const { unmount } = render(
      <ul>
        <TarjetaDeTema tema={pausas} red="linkedin" calificacion={null} adivinanza={ADIVINADO_ALTO} />
      </ul>,
    )
    expect(screen.getByRole("listitem")).toHaveTextContent("Probablemente alto · se parece a Duelo y Pareja")
    unmount()
    render(
      <ul>
        <TarjetaDeTema tema={pausas} red="linkedin" calificacion={null} adivinanza={SIN_ADIVINAR} />
      </ul>,
    )
    expect(screen.queryByText(/Sin adivinar/)).toBeNull()
  })

  it("starts over when the network changes, so a late refusal never lands on the other network", async () => {
    let responder: (r: Resultado) => void = () => undefined
    calificar.mockImplementationOnce(
      () =>
        new Promise((r) => {
          responder = r
        }),
    )
    const tarjeta = (red: "linkedin" | "instagram", calificacion: Calificacion) => (
      <AvisosDeInteres>
        <ul>
          <TarjetaDeTema tema={carga} red={red} calificacion={calificacion} />
        </ul>
      </AvisosDeInteres>
    )
    const { rerender } = render(tarjeta("linkedin", ALTO))
    await act(async () => {
      fireEvent.click(
        within(screen.getByRole("group", { name: "Interés en LinkedIn" })).getByRole("button", { name: "Bajo" }),
      )
    })
    rerender(tarjeta("instagram", { nivel: "medio", creadaEn: "2026-12-16T15:00:00Z" }))
    await act(async () => responder({ ok: false, error: "No pude." }))
    const grupo = screen.getByRole("group", { name: "Interés en Instagram" })
    expect(within(grupo).getByRole("button", { name: "Medio" })).toHaveAttribute("aria-pressed", "true")
    expect(within(grupo).getByRole("button", { name: "Alto" })).toHaveAttribute("aria-pressed", "false")
  })
})

describe("TablaDeTemas", () => {
  it("has its columns, rows that open the side panel with ?t keeping the filters, and badges under the name", () => {
    render(
      <TablaDeTemas
        temas={[carga, pausas]}
        filtros={{ red: "linkedin", tratados: true, pilar: PILAR }}
        seleccion={CARGA}
        calificaciones={new Map()}
      />,
    )
    const tabla = screen.getByRole("table", { name: "Temas" })
    expect(
      within(tabla)
        .getAllByRole("columnheader")
        .map((celda) => celda.textContent),
    ).toEqual(["Tema", "Ideas sacadas", "Autores", "Interés"])
    const fila = within(tabla).getByRole("link", { name: "Carga mental" })
    expect(fila).toHaveAttribute("href", `/biblioteca/temas?red=linkedin&pilar=${PILAR}&tratados=1&t=${CARGA}`)
    expect(fila).toHaveAttribute("data-abre-panel", CARGA)
    expect(fila).toHaveAttribute("aria-current", "true")
    expect(within(tabla).getByRole("row", { name: /Carga mental/ })).toHaveTextContent("Ya lo traté")
  })

  it("rates from its own column only from xl, and says the level read-only below it (change 3a)", () => {
    render(
      <TablaDeTemas
        temas={[carga, pausas]}
        filtros={{ red: "linkedin" }}
        seleccion={null}
        calificaciones={new Map([[CARGA, ALTO]])}
      />,
    )
    const tabla = screen.getByRole("table", { name: "Temas" })
    expect(within(tabla).getByRole("columnheader", { name: "Interés" })).toHaveClass("hidden", "xl:table-cell")
    const conNivel = within(tabla).getByRole("row", { name: /Carga mental/ })
    const sinNivel = within(tabla).getByRole("row", { name: /Pausas activas/ })
    expect(within(conNivel).getByText("Interés: Alto")).toHaveClass("xl:hidden")
    expect(sinNivel).not.toHaveTextContent("Interés:")
    // Each row's group says its topic: a list of identical «Interés en LinkedIn» groups would not tell them apart.
    const grupo = within(conNivel).getByRole("group", { name: "Interés en LinkedIn: Carga mental" })
    expect(within(sinNivel).getByRole("group", { name: "Interés en LinkedIn: Pausas activas" })).toBeInTheDocument()
    expect(grupo.closest("td")).toHaveClass("hidden", "xl:table-cell")
    expect(within(grupo).getByRole("button", { name: "Alto" })).toHaveAttribute("aria-pressed", "true")
  })
  it("shows an unrated topic's guess in muted text and marks new territory (3b)", () => {
    render(
      <TablaDeTemas
        temas={[carga, pausas]}
        filtros={{ red: "linkedin" }}
        seleccion={null}
        calificaciones={new Map()}
        adivinanzas={
          new Map([
            [CARGA, ADIVINADO_ALTO],
            [PAUSAS, NUEVO],
          ])
        }
      />,
    )
    const tabla = screen.getByRole("table", { name: "Temas" })
    const adivinada = within(tabla).getByRole("row", { name: /Carga mental/ })
    const nueva = within(tabla).getByRole("row", { name: /Pausas activas/ })
    // Read-only under the name at 768 and 1024; above the buttons from xl.
    const lineas = within(adivinada).getAllByText("Probablemente Alto")
    expect(lineas).toHaveLength(2)
    for (const linea of lineas) expect(linea).toHaveClass("text-apagado")
    expect(lineas[0]).toHaveClass("xl:hidden")
    expect(lineas[1]?.closest("td")).toHaveClass("hidden", "xl:table-cell")
    expect(within(nueva).getByText("Territorio nuevo")).toBeInTheDocument()
    expect(nueva).not.toHaveTextContent("Probablemente")
  })

  it("shows no guess for a topic she rated (3b)", () => {
    render(
      <TablaDeTemas
        temas={[carga]}
        filtros={{ red: "linkedin" }}
        seleccion={null}
        calificaciones={new Map([[CARGA, ALTO]])}
        adivinanzas={new Map([[CARGA, ADIVINADO_ALTO]])}
      />,
    )
    expect(screen.queryByText("Probablemente Alto")).toBeNull()
  })
})

describe("PanelDeTema", () => {
  it("is a region named by the topic, with its description, counts, badges and the way to its ideas", () => {
    render(<PanelDeTema tema={carga} filtros={{ red: "linkedin", tratados: true }} calificacion={null} />)
    const region = screen.getByRole("region", { name: "Carga mental" })
    expect(region).toHaveTextContent("El peso de lo que nadie ve.")
    expect(region).toHaveTextContent("12 ideas sacadas · 3 autores")
    expect(region).toHaveTextContent("Ya lo traté")
    expect(within(region).getByRole("link", { name: "Ver sus ideas" })).toHaveAttribute(
      "href",
      `/biblioteca/temas/${CARGA}`,
    )
    const cerrar = within(region).getByRole("link", { name: "Cerrar el panel" })
    expect(cerrar).toHaveAttribute("href", "/biblioteca/temas?red=linkedin&tratados=1")
    expect(cerrar).toHaveAttribute("data-cierra-panel", CARGA)
    expect(screen.getByRole("heading", { level: 2 })).toHaveAttribute("id", "panel-titulo")
    expect(screen.getByRole("heading", { level: 2 })).toHaveAttribute("tabindex", "-1")
  })

  it("rates her interest in the chosen network with its date line (change 3a)", () => {
    render(<PanelDeTema tema={carga} filtros={{ red: "instagram" }} calificacion={ALTO} />)
    const region = screen.getByRole("region", { name: "Carga mental" })
    const grupo = within(region).getByRole("group", { name: "Interés en Instagram" })
    expect(within(grupo).getByRole("button", { name: "Alto" })).toHaveAttribute("aria-pressed", "true")
    expect(region).toHaveTextContent("Lo calificaste el 16-12")
  })
  it("shows the complete guess under the buttons, «Sin adivinar» included (3b)", () => {
    render(<PanelDeTema tema={carga} filtros={{ red: "linkedin" }} calificacion={null} adivinanza={SIN_ADIVINAR} />)
    expect(screen.getByRole("region", { name: "Carga mental" })).toHaveTextContent(
      "Sin adivinar: tus temas parecidos no coinciden",
    )
  })
})

describe("InteresDelTema", () => {
  it("shows each network's complete guess under its buttons (3b)", () => {
    render(<InteresDelTema temaId={CARGA} interes={{ linkedin: ALTO }} adivinanzas={{ instagram: SIN_ADIVINAR }} />)
    expect(screen.getByText("Sin adivinar: tus temas parecidos no coinciden")).toBeInTheDocument()
    expect(screen.getAllByText(/Sin adivinar/)).toHaveLength(1)
  })
})
