import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"

const IDEA = "11111111-2222-4333-8444-555555555555"
const PUENTE = "22222222-3333-4444-8555-666666666666"
const BUSQUEDA = "33333333-4444-4555-8666-777777777777"
const UNA = { id: "44444444-5555-4666-8777-888888888888", nombre: "Para el lunes" }

type Respuesta =
  | { ok: true; coleccion: { id: string; nombre: string }; yaEstaba: boolean }
  | { ok: false; error: string }

const { agregarAColeccionAccion } = vi.hoisted(() => ({
  agregarAColeccionAccion: vi.fn(
    async (..._: unknown[]): Promise<Respuesta> => ({
      ok: true,
      coleccion: { id: "n", nombre: "Para el lunes" },
      yaEstaba: false,
    }),
  ),
}))
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }) }))
vi.mock("@/app/(app)/biblioteca/colecciones/acciones", () => ({ agregarAColeccionAccion }))

import { GuardarEnColeccion } from "@/app/(app)/biblioteca/colecciones/guardar-en-coleccion"

const base = {
  afirmacionId: IDEA,
  autorConfirmado: true,
  guardadaEn: [],
  colecciones: [UNA],
  temaPuenteId: PUENTE,
  busquedaId: BUSQUEDA,
}

beforeEach(() => vi.clearAllMocks())

describe("GuardarEnColeccion", () => {
  it("asks to confirm the author instead of offering to save", () => {
    render(<GuardarEnColeccion {...base} autorConfirmado={false} />)
    expect(screen.getByText("Confirma el autor para guardarla")).toBeVisible()
    expect(screen.queryByRole("button", { name: "Guardar en colección" })).toBeNull()
  })

  it("draws nothing when whether the author is confirmed could not be read", () => {
    const { container } = render(<GuardarEnColeccion {...base} autorConfirmado={null} />)
    expect(container).toBeEmptyDOMElement()
  })

  it("saves into a chosen collection with the bridge and the search, and says where", async () => {
    render(<GuardarEnColeccion {...base} />)
    const abrir = screen.getByRole("button", { name: "Guardar en colección" })
    expect(abrir).toHaveAttribute("aria-expanded", "false")
    fireEvent.click(abrir)
    expect(abrir).toHaveAttribute("aria-expanded", "true")
    fireEvent.click(
      within(screen.getByRole("list", { name: "Colecciones" })).getByRole("button", { name: "Para el lunes" }),
    )
    await waitFor(() =>
      expect(agregarAColeccionAccion).toHaveBeenCalledWith({
        coleccionId: UNA.id,
        afirmacionId: IDEA,
        temaPuenteId: PUENTE,
        busquedaId: BUSQUEDA,
      }),
    )
    expect(await screen.findByRole("status")).toHaveTextContent("Guardada en Para el lunes")
    expect(abrir).toHaveAttribute("aria-expanded", "false")
  })

  it("creates a new collection from its trimmed name", async () => {
    render(<GuardarEnColeccion {...base} colecciones={[]} />)
    fireEvent.click(screen.getByRole("button", { name: "Guardar en colección" }))
    expect(screen.getByText("Nueva colección")).toBeVisible()
    fireEvent.change(screen.getByLabelText("Nombre de la colección"), { target: { value: "  Para el lunes " } })
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }))
    await waitFor(() =>
      expect(agregarAColeccionAccion).toHaveBeenCalledWith(expect.objectContaining({ nombreNuevo: "Para el lunes" })),
    )
  })

  it("keeps «Guardar» off while the name is only spaces", () => {
    render(<GuardarEnColeccion {...base} colecciones={[]} />)
    fireEvent.click(screen.getByRole("button", { name: "Guardar en colección" }))
    fireEvent.change(screen.getByLabelText("Nombre de la colección"), { target: { value: "   " } })
    const guardar = screen.getByRole("button", { name: "Guardar" })
    expect(guardar).toHaveAttribute("aria-disabled", "true")
    fireEvent.click(guardar)
    expect(agregarAColeccionAccion).not.toHaveBeenCalled()
  })

  it("counts the name in characters, so 120 emoji fit and 121 do not", () => {
    render(<GuardarEnColeccion {...base} colecciones={[]} />)
    fireEvent.click(screen.getByRole("button", { name: "Guardar en colección" }))
    const campo = screen.getByLabelText("Nombre de la colección")
    expect(campo).not.toHaveAttribute("maxlength")

    fireEvent.change(campo, { target: { value: "🌱".repeat(120) } })
    expect(screen.getByRole("button", { name: "Guardar" })).not.toHaveAttribute("aria-disabled")

    fireEvent.change(campo, { target: { value: "🌱".repeat(121) } })
    const guardar = screen.getByRole("button", { name: "Guardar" })
    expect(guardar).toHaveAttribute("aria-disabled", "true")
    fireEvent.submit(campo)
    expect(agregarAColeccionAccion).not.toHaveBeenCalled()
  })

  it("says it was already there", async () => {
    agregarAColeccionAccion.mockResolvedValueOnce({ ok: true, coleccion: UNA, yaEstaba: true })
    render(<GuardarEnColeccion {...base} />)
    fireEvent.click(screen.getByRole("button", { name: "Guardar en colección" }))
    fireEvent.click(screen.getByRole("button", { name: "Para el lunes" }))
    expect(await screen.findByRole("status")).toHaveTextContent("Ya estaba en esta colección")
  })

  it("shows a refusal in her words", async () => {
    agregarAColeccionAccion.mockResolvedValueOnce({ ok: false, error: "Ya tienes una colección con ese nombre." })
    render(<GuardarEnColeccion {...base} />)
    fireEvent.click(screen.getByRole("button", { name: "Guardar en colección" }))
    fireEvent.click(screen.getByRole("button", { name: "Para el lunes" }))
    expect(await screen.findByRole("alert")).toHaveTextContent("Ya tienes una colección con ese nombre.")
  })

  it("closes with Escape and gives the focus back", () => {
    render(<GuardarEnColeccion {...base} />)
    const abrir = screen.getByRole("button", { name: "Guardar en colección" })
    fireEvent.click(abrir)
    fireEvent.keyDown(screen.getByRole("button", { name: "Para el lunes" }), { key: "Escape" })
    expect(screen.queryByRole("list", { name: "Colecciones" })).toBeNull()
    expect(abrir).toHaveAttribute("aria-expanded", "false")
    expect(abrir).toHaveFocus()
  })

  it("starts saying where it already is", () => {
    render(<GuardarEnColeccion {...base} guardadaEn={[UNA]} />)
    expect(screen.getByRole("status")).toHaveTextContent("Guardada en Para el lunes")
  })

  it("keeps the status mounted and changes only its words, so a screen reader hears the save", async () => {
    render(<GuardarEnColeccion {...base} />)
    const estado = screen.getByRole("status")
    expect(estado).toHaveTextContent("")
    fireEvent.click(screen.getByRole("button", { name: "Guardar en colección" }))
    fireEvent.click(screen.getByRole("button", { name: "Para el lunes" }))
    await waitFor(() => expect(estado).toHaveTextContent("Guardada en Para el lunes"))
    expect(screen.getByRole("status")).toBe(estado)
  })

  it("follows the collections the page brings after a refresh", () => {
    const { rerender } = render(<GuardarEnColeccion {...base} guardadaEn={[UNA]} />)
    expect(screen.getByRole("status")).toHaveTextContent("Guardada en Para el lunes")
    rerender(<GuardarEnColeccion {...base} guardadaEn={[{ id: UNA.id, nombre: "Para el martes" }]} />)
    expect(screen.getByRole("status")).toHaveTextContent("Guardada en Para el martes")
  })

  it("gives the focus back to the button after a save", async () => {
    render(<GuardarEnColeccion {...base} />)
    const abrir = screen.getByRole("button", { name: "Guardar en colección" })
    fireEvent.click(abrir)
    fireEvent.click(screen.getByRole("button", { name: "Para el lunes" }))
    await waitFor(() => expect(abrir).toHaveAttribute("aria-expanded", "false"))
    expect(abrir).toHaveFocus()
  })

  it("does not save twice while the first save is on its way", async () => {
    let terminar: (r: Respuesta) => void = () => {}
    agregarAColeccionAccion.mockImplementationOnce(
      () =>
        new Promise<Respuesta>((resolver) => {
          terminar = resolver
        }),
    )
    render(<GuardarEnColeccion {...base} />)
    fireEvent.click(screen.getByRole("button", { name: "Guardar en colección" }))
    const opcion = screen.getByRole("button", { name: "Para el lunes" })
    fireEvent.click(opcion)
    await waitFor(() => expect(opcion).toHaveAttribute("aria-disabled", "true"))
    fireEvent.click(opcion)
    expect(agregarAColeccionAccion).toHaveBeenCalledTimes(1)
    await act(async () => terminar({ ok: true, coleccion: UNA, yaEstaba: false }))
  })

  it("keeps the picker open after a refusal", async () => {
    agregarAColeccionAccion.mockResolvedValueOnce({ ok: false, error: "Ya tienes una colección con ese nombre." })
    render(<GuardarEnColeccion {...base} />)
    const abrir = screen.getByRole("button", { name: "Guardar en colección" })
    fireEvent.click(abrir)
    fireEvent.click(screen.getByRole("button", { name: "Para el lunes" }))
    await screen.findByRole("alert")
    expect(screen.getByRole("list", { name: "Colecciones" })).toBeVisible()
    expect(abrir).toHaveAttribute("aria-expanded", "true")
  })

  it("groups the new name with its limit, and points the button at the picker only while open", () => {
    render(<GuardarEnColeccion {...base} />)
    const abrir = screen.getByRole("button", { name: "Guardar en colección" })
    expect(abrir).not.toHaveAttribute("aria-controls")
    fireEvent.click(abrir)
    const controlado = abrir.getAttribute("aria-controls")
    expect(controlado).not.toBeNull()
    expect(document.getElementById(controlado ?? "")).not.toBeNull()
    const grupo = screen.getByRole("group", { name: "Nueva colección" })
    expect(within(grupo).getByLabelText("Nombre de la colección")).toHaveAccessibleDescription("Hasta 120 caracteres.")
    expect(within(grupo).getByRole("button", { name: "Guardar" })).toBeVisible()
  })

  it("closes with Escape even when the focus is on the page, as after a Safari tap", () => {
    render(<GuardarEnColeccion {...base} />)
    const abrir = screen.getByRole("button", { name: "Guardar en colección" })
    fireEvent.click(abrir)
    fireEvent.keyDown(document.body, { key: "Escape" })
    expect(screen.queryByRole("list", { name: "Colecciones" })).toBeNull()
    expect(abrir).toHaveFocus()
  })
})
