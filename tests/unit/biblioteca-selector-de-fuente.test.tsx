import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"

const { push } = vi.hoisted(() => ({ push: vi.fn() }))
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh: vi.fn(), replace: vi.fn() }) }))

import { SelectorDeFuente } from "@/app/(app)/biblioteca/selector-de-fuente"
import { ERROR_SESION_VENCIDA } from "@/lib/acciones/resultado"
import {
  type FuenteDeLista,
  LARGO_DE_ENLACE,
  LARGO_DE_NOMBRE_DE_FUENTE,
  LARGO_DE_ORGANIZADOR,
} from "@/lib/dominio/biblioteca/fuentes"

const fuente = (id: string, nombre: string, anio: number | null = null): FuenteDeLista => ({
  id,
  nombre,
  anio,
  organizador: null,
  enlace: null,
})
const FUENTES = [fuente("1", "Simposio de Salud Digital", 2025), fuente("2", "Congreso de Sexología")]

beforeEach(() => vi.clearAllMocks())

function abrirNuevo() {
  fireEvent.click(screen.getByRole("button", { name: "Elegir evento" }))
  fireEvent.click(screen.getByRole("button", { name: "Evento nuevo" }))
}

describe("SelectorDeFuente", () => {
  it("says there is no event until she picks one", () => {
    render(<SelectorDeFuente fuentes={FUENTES} valor={null} alCambiar={vi.fn()} alCrear={vi.fn()} />)
    expect(screen.getByText("Sin evento")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Elegir evento" })).toBeInTheDocument()
  })

  it("shows the picked event with its year and lets her change it, searching without case or accents", () => {
    const alCambiar = vi.fn()
    render(<SelectorDeFuente fuentes={FUENTES} valor="1" alCambiar={alCambiar} alCrear={vi.fn()} />)
    expect(screen.getByText("Simposio de Salud Digital (2025)")).toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: "Cambiar evento" }))
    fireEvent.change(screen.getByLabelText("Evento"), { target: { value: "SEXOLOGIA" } })
    expect(screen.queryByRole("button", { name: "Simposio de Salud Digital (2025)" })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: "Congreso de Sexología" }))
    expect(alCambiar).toHaveBeenCalledWith("2")
  })

  it("takes the material out of its event with Quitar evento", () => {
    const alCambiar = vi.fn()
    render(<SelectorDeFuente fuentes={FUENTES} valor="1" alCambiar={alCambiar} alCrear={vi.fn()} />)
    fireEvent.click(screen.getByRole("button", { name: "Cambiar evento" }))
    fireEvent.click(screen.getByRole("button", { name: "Quitar evento" }))
    expect(alCambiar).toHaveBeenCalledWith(null)
  })

  it("leaves it without event from the search when there was none", () => {
    const alCambiar = vi.fn()
    render(<SelectorDeFuente fuentes={FUENTES} valor={null} alCambiar={alCambiar} alCrear={vi.fn()} />)
    fireEvent.click(screen.getByRole("button", { name: "Elegir evento" }))
    fireEvent.click(screen.getByRole("button", { name: "Sin evento" }))
    expect(alCambiar).toHaveBeenCalledWith(null)
    expect(screen.getByRole("button", { name: "Elegir evento" })).toBeInTheDocument()
  })

  it("creates a new event with what she typed and picks it", async () => {
    const alCambiar = vi.fn()
    const alCrear = vi.fn(async () => ({ ok: true as const, fuente: fuente("3", "Charla UC", 2024) }))
    render(<SelectorDeFuente fuentes={FUENTES} valor={null} alCambiar={alCambiar} alCrear={alCrear} />)
    fireEvent.click(screen.getByRole("button", { name: "Elegir evento" }))
    fireEvent.change(screen.getByLabelText("Evento"), { target: { value: "Charla UC" } })
    fireEvent.click(screen.getByRole("button", { name: "Evento nuevo" }))
    expect(screen.getByLabelText("Nombre del evento")).toHaveValue("Charla UC")
    fireEvent.change(screen.getByLabelText(/Año/), { target: { value: " 2024 " } })
    fireEvent.change(screen.getByLabelText(/Organizador/), { target: { value: "UC" } })
    fireEvent.change(screen.getByLabelText(/Enlace/), { target: { value: "https://uc.cl" } })
    fireEvent.click(screen.getByRole("button", { name: "Crear evento" }))
    await waitFor(() =>
      expect(alCrear).toHaveBeenCalledWith({
        nombre: "Charla UC",
        anio: 2024,
        organizador: "UC",
        enlace: "https://uc.cl",
      }),
    )
    expect(alCambiar).toHaveBeenCalledWith("3")
  })

  it.each([
    ["an empty name", { nombre: " " }, "Escribe el nombre del evento."],
    ["a year that is not a number", { anio: "dos mil" }, "El año tiene que estar entre 1900 y 2100."],
    ["a year out of range", { anio: "1800" }, "El año tiene que estar entre 1900 y 2100."],
    ["a link without http", { enlace: "uc.cl" }, "El enlace tiene que empezar con http:// o https://."],
  ])("refuses %s before asking the server", (_, campos, mensaje) => {
    const alCrear = vi.fn()
    render(<SelectorDeFuente fuentes={FUENTES} valor={null} alCambiar={vi.fn()} alCrear={alCrear} />)
    abrirNuevo()
    const valores = { nombre: "Charla", anio: "", enlace: "", ...campos }
    fireEvent.change(screen.getByLabelText("Nombre del evento"), { target: { value: valores.nombre } })
    fireEvent.change(screen.getByLabelText(/Año/), { target: { value: valores.anio } })
    fireEvent.change(screen.getByLabelText(/Enlace/), { target: { value: valores.enlace } })
    fireEvent.click(screen.getByRole("button", { name: "Crear evento" }))
    expect(screen.getByRole("alert")).toHaveTextContent(mensaje)
    expect(alCrear).not.toHaveBeenCalled()
  })

  it("shows the server's refusal under the form", async () => {
    const alCrear = vi.fn(async () => ({ ok: false as const, error: "Ya existe otro evento con ese nombre." }))
    render(<SelectorDeFuente fuentes={FUENTES} valor={null} alCambiar={vi.fn()} alCrear={alCrear} />)
    abrirNuevo()
    fireEvent.change(screen.getByLabelText("Nombre del evento"), { target: { value: "Charla" } })
    fireEvent.click(screen.getByRole("button", { name: "Crear evento" }))
    expect(await screen.findByRole("alert")).toHaveTextContent("Ya existe otro evento con ese nombre.")
  })

  it("does not stay saving when the action is rejected, and says it", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined)
    const alCrear = vi.fn(async () => {
      throw new Error("red caída")
    })
    render(<SelectorDeFuente fuentes={FUENTES} valor={null} alCambiar={vi.fn()} alCrear={alCrear} />)
    abrirNuevo()
    fireEvent.change(screen.getByLabelText("Nombre del evento"), { target: { value: "Charla" } })
    fireEvent.click(screen.getByRole("button", { name: "Crear evento" }))
    expect(await screen.findByRole("alert")).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole("button", { name: "Crear evento" })).not.toHaveAttribute("aria-busy"))
  })

  it("sends her to sign in again when the session ended", async () => {
    const alCrear = vi.fn(async () => ({ ok: false as const, error: ERROR_SESION_VENCIDA }))
    render(<SelectorDeFuente fuentes={FUENTES} valor={null} alCambiar={vi.fn()} alCrear={alCrear} />)
    abrirNuevo()
    fireEvent.change(screen.getByLabelText("Nombre del evento"), { target: { value: "Charla" } })
    fireEvent.click(screen.getByRole("button", { name: "Crear evento" }))
    await waitFor(() => expect(push).toHaveBeenCalledWith("/ingreso"))
  })

  it("says so when the new name was an event she already had, and picks that one", async () => {
    const alCambiar = vi.fn()
    const alCrear = vi.fn(async () => ({ ok: true as const, fuente: FUENTES[1] as FuenteDeLista }))
    const { rerender } = render(
      <SelectorDeFuente fuentes={FUENTES} valor={null} alCambiar={alCambiar} alCrear={alCrear} />,
    )
    abrirNuevo()
    fireEvent.change(screen.getByLabelText("Nombre del evento"), { target: { value: "congreso de sexologia" } })
    fireEvent.click(screen.getByRole("button", { name: "Crear evento" }))
    await waitFor(() => expect(alCambiar).toHaveBeenCalledWith("2"))
    rerender(<SelectorDeFuente fuentes={FUENTES} valor="2" alCambiar={alCambiar} alCrear={alCrear} />)
    expect(screen.getByText("Ya existía como Congreso de Sexología; lo elegí.")).toBeInTheDocument()
  })

  it("caps every field of a new event at what the action takes", () => {
    render(<SelectorDeFuente fuentes={FUENTES} valor={null} alCambiar={vi.fn()} alCrear={vi.fn()} />)
    abrirNuevo()
    expect(screen.getByLabelText("Nombre del evento")).toHaveAttribute("maxLength", String(LARGO_DE_NOMBRE_DE_FUENTE))
    expect(screen.getByLabelText(/Año/)).toHaveAttribute("maxLength", "4")
    expect(screen.getByLabelText(/Año/)).toHaveAttribute("inputMode", "numeric")
    expect(screen.getByLabelText(/Organizador/)).toHaveAttribute("maxLength", String(LARGO_DE_ORGANIZADOR))
    expect(screen.getByLabelText(/Enlace/)).toHaveAttribute("maxLength", String(LARGO_DE_ENLACE))
  })

  it("announces how many events the search finds, or that none is called that", () => {
    render(<SelectorDeFuente fuentes={FUENTES} valor={null} alCambiar={vi.fn()} alCrear={vi.fn()} />)
    fireEvent.click(screen.getByRole("button", { name: "Elegir evento" }))
    const estado = screen.getByRole("status")
    expect(estado).toHaveTextContent("2 eventos")
    fireEvent.change(screen.getByLabelText("Evento"), { target: { value: "simposio" } })
    expect(estado).toHaveTextContent("1 evento")
    fireEvent.change(screen.getByLabelText("Evento"), { target: { value: "zzz" } })
    expect(estado).toHaveTextContent("Ningún evento se llama así todavía.")
  })

  it("focuses the search when it opens, and the button again after choosing", () => {
    const { rerender } = render(<SelectorDeFuente fuentes={FUENTES} valor="1" alCambiar={vi.fn()} alCrear={vi.fn()} />)
    fireEvent.click(screen.getByRole("button", { name: "Cambiar evento" }))
    expect(screen.getByLabelText("Evento")).toHaveFocus()
    fireEvent.click(screen.getByRole("button", { name: "Congreso de Sexología" }))
    rerender(<SelectorDeFuente fuentes={FUENTES} valor="2" alCambiar={vi.fn()} alCrear={vi.fn()} />)
    expect(screen.getByRole("button", { name: "Cambiar evento" })).toHaveFocus()
  })

  it("shows the refreshed data of an event when the page brings it, keeping one she created here", async () => {
    const alCrear = vi.fn(async () => ({ ok: true as const, fuente: fuente("3", "Charla UC") }))
    const { rerender } = render(<SelectorDeFuente fuentes={FUENTES} valor="1" alCambiar={vi.fn()} alCrear={alCrear} />)
    fireEvent.click(screen.getByRole("button", { name: "Cambiar evento" }))
    fireEvent.click(screen.getByRole("button", { name: "Evento nuevo" }))
    fireEvent.change(screen.getByLabelText("Nombre del evento"), { target: { value: "Charla UC" } })
    fireEvent.click(screen.getByRole("button", { name: "Crear evento" }))
    await waitFor(() => expect(alCrear).toHaveBeenCalled())
    const renombradas = [fuente("1", "Simposio renombrado", 2025), fuente("2", "Congreso de Sexología")]
    rerender(<SelectorDeFuente fuentes={renombradas} valor="1" alCambiar={vi.fn()} alCrear={alCrear} />)
    expect(screen.getByText("Simposio renombrado (2025)")).toBeInTheDocument()
    rerender(<SelectorDeFuente fuentes={renombradas} valor="3" alCambiar={vi.fn()} alCrear={alCrear} />)
    expect(screen.getByText("Charla UC")).toBeInTheDocument()
  })

  it("keeps the chosen event with Dejar, and with Escape, without changing it", () => {
    const alCambiar = vi.fn()
    render(<SelectorDeFuente fuentes={FUENTES} valor="1" alCambiar={alCambiar} alCrear={vi.fn()} />)
    fireEvent.click(screen.getByRole("button", { name: "Cambiar evento" }))
    fireEvent.click(screen.getByRole("button", { name: "Dejar Simposio de Salud Digital" }))
    expect(screen.getByRole("button", { name: "Cambiar evento" })).toHaveFocus()
    fireEvent.click(screen.getByRole("button", { name: "Cambiar evento" }))
    fireEvent.keyDown(screen.getByLabelText("Evento"), { key: "Escape" })
    expect(screen.getByRole("button", { name: "Cambiar evento" })).toBeInTheDocument()
    expect(alCambiar).not.toHaveBeenCalled()
  })

  it("offers no Dejar when there is no event yet", () => {
    render(<SelectorDeFuente fuentes={FUENTES} valor={null} alCambiar={vi.fn()} alCrear={vi.fn()} />)
    fireEvent.click(screen.getByRole("button", { name: "Elegir evento" }))
    expect(screen.queryByRole("button", { name: /^Dejar/ })).toBeNull()
  })

  it("moves the focus to the name on Evento nuevo and back to the search on Volver a buscar", () => {
    render(<SelectorDeFuente fuentes={FUENTES} valor={null} alCambiar={vi.fn()} alCrear={vi.fn()} />)
    abrirNuevo()
    expect(screen.getByLabelText("Nombre del evento")).toHaveFocus()
    fireEvent.click(screen.getByRole("button", { name: "Volver a buscar" }))
    expect(screen.getByLabelText("Evento")).toHaveFocus()
  })

  it("says the other fields were not applied when the new name already existed and she typed them", async () => {
    const alCambiar = vi.fn()
    const alCrear = vi.fn(async () => ({ ok: true as const, fuente: FUENTES[1] as FuenteDeLista }))
    const { rerender } = render(
      <SelectorDeFuente fuentes={FUENTES} valor={null} alCambiar={alCambiar} alCrear={alCrear} />,
    )
    abrirNuevo()
    fireEvent.change(screen.getByLabelText("Nombre del evento"), { target: { value: "congreso de sexologia" } })
    fireEvent.change(screen.getByLabelText(/^Año/), { target: { value: "2024" } })
    fireEvent.click(screen.getByRole("button", { name: "Crear evento" }))
    await waitFor(() => expect(alCambiar).toHaveBeenCalledWith("2"))
    rerender(<SelectorDeFuente fuentes={FUENTES} valor="2" alCambiar={alCambiar} alCrear={alCrear} />)
    expect(
      screen.getByText(
        "Ya existía como Congreso de Sexología; lo elegí. Si quieres cambiar su año, organizador o enlace, usa Editar evento.",
      ),
    ).toBeInTheDocument()
  })

  it("cannot be opened while disabled", () => {
    render(<SelectorDeFuente fuentes={FUENTES} valor="1" alCambiar={vi.fn()} alCrear={vi.fn()} deshabilitado />)
    const boton = screen.getByRole("button", { name: "Cambiar evento" })
    expect(boton).toHaveAttribute("aria-disabled", "true")
    fireEvent.click(boton)
    expect(screen.queryByLabelText("Evento")).toBeNull()
  })

  it("two selectors on one page share no id", () => {
    render(
      <>
        <SelectorDeFuente fuentes={FUENTES} valor={null} alCambiar={vi.fn()} alCrear={vi.fn()} />
        <SelectorDeFuente fuentes={FUENTES} valor={null} alCambiar={vi.fn()} alCrear={vi.fn()} />
      </>,
    )
    for (const boton of screen.getAllByRole("button", { name: "Elegir evento" })) fireEvent.click(boton)
    const ids = screen.getAllByLabelText("Evento").map((campo) => campo.id)
    expect(new Set(ids).size).toBe(2)
  })
})
