import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }) }))
vi.mock("@/app/(app)/biblioteca/colecciones/acciones", () => ({
  renombrarColeccionAccion: vi.fn(),
  borrarColeccionAccion: vi.fn(),
  quitarDeColeccionAccion: vi.fn(async () => ({ ok: true })),
}))

import { ColeccionAbierta } from "@/app/(app)/biblioteca/colecciones/detalle-de-coleccion"
import { ListaDeColecciones } from "@/app/(app)/biblioteca/colecciones/lista-de-colecciones"
import { hrefDeAfirmacion } from "@/lib/dominio/biblioteca/etiquetas-de-afirmacion"
import { hrefDeIdeaEnMaterial } from "@/lib/dominio/buscador"
import type { DetalleDeColeccion, IdeaGuardada, ResumenDeColeccion } from "@/lib/dominio/colecciones"

const UNA = "11111111-2222-4333-8444-555555555555"
const OTRA = "22222222-3333-4444-8555-666666666666"
const IDEA = "33333333-4444-4555-8666-777777777777"
const MATERIAL = "44444444-5555-4666-8777-888888888888"
const TEMA = "55555555-6666-4777-8888-999999999999"
const PUENTE = "66666666-7777-4888-8999-aaaaaaaaaaaa"
const AHORA = Date.parse("2026-12-22T15:00:00Z")

const resumenes: ResumenDeColeccion[] = [
  { id: UNA, nombre: "Para el lunes", ideas: 1, actualizadaEn: "2026-12-22T12:00:00Z" },
  { id: OTRA, nombre: "Ética", ideas: 3, actualizadaEn: "2026-12-20T12:00:00Z" },
]

function idea(cambios: Partial<IdeaGuardada> = {}): IdeaGuardada {
  return {
    afirmacionId: IDEA,
    texto: "La soledad pesa más que el tabaco.",
    materialId: MATERIAL,
    materialTitulo: "Informe OMS",
    autorNombre: "Julianne Holt-Lunstad",
    temaId: TEMA,
    temaNombre: "Soledad",
    temaPuente: null,
    oculta: false,
    agregadaEn: "2026-12-22T12:00:00Z",
    ...cambios,
  }
}

function coleccion(ideas: IdeaGuardada[]): DetalleDeColeccion {
  return { id: UNA, nombre: "Para el lunes", actualizadaEn: "2026-12-22T12:00:00Z", ideas }
}

describe("ListaDeColecciones", () => {
  it("links each collection with its name, its ideas and its last change", () => {
    render(<ListaDeColecciones colecciones={resumenes} actual={null} ahora={AHORA} disposicion="grilla" />)
    // Alone on its page the tab already names it: a plain list, not a second «Colecciones» navigation.
    expect(screen.queryByRole("navigation")).toBeNull()
    const enlaces = within(screen.getByRole("list")).getAllByRole("link")
    expect(enlaces.map((e) => e.getAttribute("href"))).toEqual([
      `/biblioteca/colecciones/${UNA}`,
      `/biblioteca/colecciones/${OTRA}`,
    ])
    expect(enlaces[0]).toHaveTextContent("Para el lunes")
    expect(enlaces[0]).toHaveTextContent("1 idea · Hoy")
    expect(enlaces[1]).toHaveTextContent("3 ideas")
    expect(enlaces[0]).not.toHaveAttribute("aria-current")
  })

  it("marks the open collection beside its detail, inside a «Colecciones» navigation", () => {
    render(<ListaDeColecciones colecciones={resumenes} actual={OTRA} ahora={AHORA} disposicion="columna" />)
    expect(screen.getByRole("navigation", { name: "Colecciones" })).toBeVisible()
    // The Biblioteca's tab is already the "page"; the row is the current item of this list.
    expect(screen.getByRole("link", { name: /Ética/ })).toHaveAttribute("aria-current", "true")
    expect(screen.getByRole("link", { name: /Para el lunes/ })).not.toHaveAttribute("aria-current")
  })

  it("sends her to Buscar when she has no collections", () => {
    render(<ListaDeColecciones colecciones={[]} actual={null} ahora={AHORA} disposicion="grilla" />)
    expect(screen.getByRole("link", { name: "Guarda ideas desde Buscar" })).toHaveAttribute(
      "href",
      "/biblioteca/buscar",
    )
    expect(screen.queryByRole("list")).toBeNull()
  })
})

describe("ColeccionAbierta", () => {
  it("names the collection and offers to rename and delete it", () => {
    render(<ColeccionAbierta coleccion={coleccion([idea()])} />)
    expect(screen.getByRole("heading", { level: 2, name: "Para el lunes" })).toBeVisible()
    expect(screen.getByRole("button", { name: "Renombrar" })).toBeVisible()
    expect(screen.getByRole("button", { name: "Borrar" })).toBeVisible()
  })

  it("draws each idea like a search card: its text, origin, the material and Quitar", () => {
    render(<ColeccionAbierta coleccion={coleccion([idea()])} />)
    const tarjeta = screen.getByRole("article")
    expect(within(tarjeta).getByRole("link", { name: "La soledad pesa más que el tabaco." })).toHaveAttribute(
      "href",
      hrefDeAfirmacion(IDEA),
    )
    expect(within(tarjeta).getByText("Informe OMS · Julianne Holt-Lunstad · Soledad")).toBeVisible()
    expect(within(tarjeta).getByRole("link", { name: "Ver en el material" })).toHaveAttribute(
      "href",
      hrefDeIdeaEnMaterial(MATERIAL, IDEA),
    )
    expect(within(tarjeta).getByRole("button", { name: "Quitar" })).toBeVisible()
    expect(within(tarjeta).queryByText("Oculta")).toBeNull()
    expect(within(tarjeta).queryByRole("link", { name: "Combinar en el Taller" })).toBeNull()
  })

  it("says what is missing in the search's own words and marks a hidden idea", () => {
    render(
      <ColeccionAbierta
        coleccion={coleccion([
          idea({ materialTitulo: null, autorNombre: null, temaId: null, temaNombre: null, oculta: true }),
        ])}
      />,
    )
    const tarjeta = screen.getByRole("article")
    expect(within(tarjeta).getByText("Material sin título · autor por confirmar · sin tema aún")).toBeVisible()
    expect(within(tarjeta).getByText("Oculta")).toBeVisible()
  })

  it("offers «Combinar en el Taller» for an idea saved from a connection whose topics both exist", () => {
    render(
      <ColeccionAbierta
        coleccion={coleccion([
          idea({ temaPuente: { id: PUENTE, nombre: "Vínculos" } }),
          idea({
            afirmacionId: OTRA,
            temaId: null,
            temaNombre: null,
            temaPuente: { id: PUENTE, nombre: "Vínculos" },
          }),
        ])}
      />,
    )
    const [conTema, sinTema] = screen.getAllByRole("article")
    if (!conTema || !sinTema) throw new Error("Faltan tarjetas")
    expect(within(conTema).getByRole("link", { name: "Combinar en el Taller" })).toHaveAttribute(
      "href",
      `/biblioteca/taller?temas=${PUENTE},${TEMA}&desde=buscador`,
    )
    expect(within(sinTema).queryByRole("link", { name: "Combinar en el Taller" })).toBeNull()
  })

  it("leaves the focus on the collection's title once an idea is taken out", async () => {
    render(<ColeccionAbierta coleccion={coleccion([idea()])} />)
    fireEvent.click(screen.getByRole("button", { name: "Quitar" }))
    await waitFor(() => expect(screen.getByRole("heading", { level: 2, name: "Para el lunes" })).toHaveFocus())
  })

  it("sends her to Buscar when the collection is empty", () => {
    render(<ColeccionAbierta coleccion={coleccion([])} />)
    expect(screen.getByRole("link", { name: "Guarda ideas desde Buscar" })).toHaveAttribute(
      "href",
      "/biblioteca/buscar",
    )
    expect(screen.queryByRole("article")).toBeNull()
  })
})
