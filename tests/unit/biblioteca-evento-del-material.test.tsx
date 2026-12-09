import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"

type R = { ok: true } | { ok: false; error: string }
const { asignarFuenteAccion, editarFuenteAccion, crearFuenteAccion } = vi.hoisted(() => ({
  asignarFuenteAccion: vi.fn(async (..._: unknown[]): Promise<R> => ({ ok: true })),
  editarFuenteAccion: vi.fn(async (..._: unknown[]): Promise<R> => ({ ok: true })),
  crearFuenteAccion: vi.fn(),
}))
vi.mock("@/app/(app)/biblioteca/acciones", () => ({ asignarFuenteAccion, editarFuenteAccion, crearFuenteAccion }))
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }) }))

import {
  AVISO_DE_EVENTO_COMPARTIDO,
  EventoDelMaterial,
} from "@/app/(app)/biblioteca/materiales/[id]/evento-del-material"

const ID = "11111111-2222-4333-8444-555555555555"
const SIMPOSIO = { id: "f-1", nombre: "Simposio de Salud Digital", anio: 2025, organizador: "UC", enlace: null }
const CONGRESO = { id: "f-2", nombre: "Congreso de Sexología", anio: null, organizador: null, enlace: null }
const FUENTES = [SIMPOSIO, CONGRESO]
const conMateriales = (materiales: number) => ({ ...SIMPOSIO, materiales })

const region = () => screen.getByRole("region", { name: "Evento" })

beforeEach(() => vi.clearAllMocks())

describe("EventoDelMaterial", () => {
  it("shows the material's event with its year, or that it has none", () => {
    const { unmount } = render(<EventoDelMaterial materialId={ID} fuentes={FUENTES} fuente={conMateriales(1)} />)
    expect(within(region()).getByText("Simposio de Salud Digital (2025)")).toBeInTheDocument()
    unmount()
    render(<EventoDelMaterial materialId={ID} fuentes={FUENTES} fuente={null} />)
    expect(within(region()).getByText("Sin evento")).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Editar evento" })).toBeNull()
  })

  it("changes the event through asignarFuenteAccion", async () => {
    render(<EventoDelMaterial materialId={ID} fuentes={FUENTES} fuente={conMateriales(1)} />)
    fireEvent.click(screen.getByRole("button", { name: "Cambiar evento" }))
    fireEvent.click(screen.getByRole("button", { name: "Congreso de Sexología" }))
    await waitFor(() => expect(asignarFuenteAccion).toHaveBeenCalledWith({ materialId: ID, fuenteId: "f-2" }))
    expect(within(region()).getByText("Congreso de Sexología")).toBeInTheDocument()
  })

  it("takes the material out of its event", async () => {
    render(<EventoDelMaterial materialId={ID} fuentes={FUENTES} fuente={conMateriales(1)} />)
    fireEvent.click(screen.getByRole("button", { name: "Cambiar evento" }))
    fireEvent.click(screen.getByRole("button", { name: "Quitar evento" }))
    await waitFor(() => expect(asignarFuenteAccion).toHaveBeenCalledWith({ materialId: ID, fuenteId: null }))
    expect(within(region()).getByText("Sin evento")).toBeInTheDocument()
  })

  it("puts the previous event back and says why when the change is refused", async () => {
    asignarFuenteAccion.mockResolvedValueOnce({ ok: false, error: "Ese evento ya no existe. Elígelo de nuevo." })
    render(<EventoDelMaterial materialId={ID} fuentes={FUENTES} fuente={conMateriales(1)} />)
    fireEvent.click(screen.getByRole("button", { name: "Cambiar evento" }))
    fireEvent.click(screen.getByRole("button", { name: "Congreso de Sexología" }))
    expect(await screen.findByRole("alert")).toHaveTextContent("Ese evento ya no existe. Elígelo de nuevo.")
    expect(within(region()).getByText("Simposio de Salud Digital (2025)")).toBeInTheDocument()
  })

  it("edits the event with its data filled in and saves through editarFuenteAccion", async () => {
    render(<EventoDelMaterial materialId={ID} fuentes={FUENTES} fuente={conMateriales(1)} />)
    fireEvent.click(screen.getByRole("button", { name: "Editar evento" }))
    expect(screen.getByLabelText("Nombre del evento")).toHaveValue("Simposio de Salud Digital")
    expect(screen.getByLabelText(/Año/)).toHaveValue("2025")
    expect(screen.getByLabelText(/Organizador/)).toHaveValue("UC")
    expect(screen.queryByText(/Cambia en los/)).toBeNull()
    fireEvent.change(screen.getByLabelText("Nombre del evento"), { target: { value: "Simposio UC" } })
    fireEvent.change(screen.getByLabelText(/Enlace/), { target: { value: "https://uc.cl" } })
    fireEvent.click(screen.getByRole("button", { name: "Guardar evento" }))
    await waitFor(() =>
      expect(editarFuenteAccion).toHaveBeenCalledWith({
        fuenteId: "f-1",
        nombre: "Simposio UC",
        anio: 2025,
        organizador: "UC",
        enlace: "https://uc.cl",
      }),
    )
    expect(await screen.findByRole("button", { name: "Editar evento" })).toBeInTheDocument()
  })

  it("warns that the change reaches every material of the event when there is more than one", () => {
    render(<EventoDelMaterial materialId={ID} fuentes={FUENTES} fuente={conMateriales(6)} />)
    fireEvent.click(screen.getByRole("button", { name: "Editar evento" }))
    expect(screen.getByText(AVISO_DE_EVENTO_COMPARTIDO(6))).toBeInTheDocument()
    expect(AVISO_DE_EVENTO_COMPARTIDO(6)).toBe("Cambia en los 6 materiales de este evento.")
  })

  it("refuses what breaks a rule before saving, and says a refusal from the server", async () => {
    editarFuenteAccion.mockResolvedValueOnce({ ok: false, error: "Ya existe otro evento con ese nombre." })
    render(<EventoDelMaterial materialId={ID} fuentes={FUENTES} fuente={conMateriales(1)} />)
    fireEvent.click(screen.getByRole("button", { name: "Editar evento" }))
    fireEvent.change(screen.getByLabelText(/Año/), { target: { value: "1800" } })
    fireEvent.click(screen.getByRole("button", { name: "Guardar evento" }))
    expect(screen.getByRole("alert")).toHaveTextContent("El año tiene que estar entre 1900 y 2100.")
    expect(editarFuenteAccion).not.toHaveBeenCalled()
    fireEvent.change(screen.getByLabelText(/Año/), { target: { value: "2025" } })
    fireEvent.change(screen.getByLabelText("Nombre del evento"), { target: { value: "Congreso de Sexología" } })
    fireEvent.click(screen.getByRole("button", { name: "Guardar evento" }))
    expect(await screen.findByRole("alert")).toHaveTextContent("Ya existe otro evento con ese nombre.")
  })

  it("Cancelar puts the event's data back without saving", () => {
    render(<EventoDelMaterial materialId={ID} fuentes={FUENTES} fuente={conMateriales(1)} />)
    fireEvent.click(screen.getByRole("button", { name: "Editar evento" }))
    fireEvent.change(screen.getByLabelText("Nombre del evento"), { target: { value: "Otro" } })
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }))
    expect(editarFuenteAccion).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole("button", { name: "Editar evento" }))
    expect(screen.getByLabelText("Nombre del evento")).toHaveValue("Simposio de Salud Digital")
  })

  it("cannot change or edit the event again while a change is saving", async () => {
    let terminar: (r: R) => void = () => {}
    asignarFuenteAccion.mockImplementationOnce(
      () =>
        new Promise<R>((listo) => {
          terminar = listo
        }),
    )
    render(<EventoDelMaterial materialId={ID} fuentes={FUENTES} fuente={conMateriales(1)} />)
    fireEvent.click(screen.getByRole("button", { name: "Cambiar evento" }))
    fireEvent.click(screen.getByRole("button", { name: "Congreso de Sexología" }))
    await waitFor(() => expect(asignarFuenteAccion).toHaveBeenCalledTimes(1))
    expect(screen.getByRole("button", { name: "Cambiar evento" })).toHaveAttribute("aria-disabled", "true")
    terminar({ ok: true })
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Cambiar evento" })).not.toHaveAttribute("aria-disabled"),
    )
  })

  it("follows the event the page brings, as the other copy of the detail does after a change", () => {
    const { rerender } = render(<EventoDelMaterial materialId={ID} fuentes={FUENTES} fuente={conMateriales(1)} />)
    rerender(<EventoDelMaterial materialId={ID} fuentes={FUENTES} fuente={{ ...CONGRESO, materiales: 1 }} />)
    expect(within(region()).getByText("Congreso de Sexología")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Editar evento" })).toBeInTheDocument()
    rerender(<EventoDelMaterial materialId={ID} fuentes={FUENTES} fuente={null} />)
    expect(within(region()).getByText("Sin evento")).toBeInTheDocument()
  })

  it("moves the focus to the name when Editar evento opens the form", () => {
    render(<EventoDelMaterial materialId={ID} fuentes={FUENTES} fuente={conMateriales(1)} />)
    fireEvent.click(screen.getByRole("button", { name: "Editar evento" }))
    expect(screen.getByLabelText("Nombre del evento")).toHaveFocus()
  })
})
