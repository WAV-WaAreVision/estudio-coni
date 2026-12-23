import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"

const ID = "11111111-2222-4333-8444-555555555555"
const IDEA = "22222222-3333-4444-8555-666666666666"

type Respuesta = { ok: true } | { ok: false; error: string }

const { acciones, replace } = vi.hoisted(() => ({
  replace: vi.fn(),
  acciones: {
    renombrarColeccionAccion: vi.fn(async (..._: unknown[]): Promise<Respuesta> => ({ ok: true })),
    borrarColeccionAccion: vi.fn(async (..._: unknown[]): Promise<Respuesta> => ({ ok: true })),
    quitarDeColeccionAccion: vi.fn(async (..._: unknown[]): Promise<Respuesta> => ({ ok: true })),
  },
}))
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace }) }))
vi.mock("@/app/(app)/biblioteca/colecciones/acciones", () => acciones)

import { AccionesDeColeccion, QuitarDeColeccion } from "@/app/(app)/biblioteca/colecciones/gestion-de-coleccion"

beforeEach(() => vi.clearAllMocks())

describe("RenombrarColeccion", () => {
  it("renames inline with the trimmed name and shows a refusal", async () => {
    acciones.renombrarColeccionAccion.mockResolvedValueOnce({
      ok: false,
      error: "Ya tienes una colección con ese nombre.",
    })
    render(<AccionesDeColeccion coleccionId={ID} nombre="Una" />)
    fireEvent.click(screen.getByRole("button", { name: "Renombrar" }))
    const campo = screen.getByLabelText("Nombre de la colección")
    expect(campo).toHaveValue("Una")
    expect(campo).not.toHaveAttribute("maxlength")
    expect(campo).toHaveAccessibleDescription("Hasta 120 caracteres.")
    fireEvent.change(campo, { target: { value: "  Otra " } })
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }))
    await waitFor(() =>
      expect(acciones.renombrarColeccionAccion).toHaveBeenCalledWith({ coleccionId: ID, nombre: "Otra" }),
    )
    expect(await screen.findByRole("alert")).toHaveTextContent("Ya tienes una colección con ese nombre.")
  })

  it("will not save an empty name or one over 120 characters, counted as characters", () => {
    render(<AccionesDeColeccion coleccionId={ID} nombre="Una" />)
    fireEvent.click(screen.getByRole("button", { name: "Renombrar" }))
    const campo = screen.getByLabelText("Nombre de la colección")
    const guardar = screen.getByRole("button", { name: "Guardar" })

    fireEvent.change(campo, { target: { value: "   " } })
    expect(guardar).toHaveAttribute("aria-disabled", "true")
    fireEvent.click(guardar)

    fireEvent.change(campo, { target: { value: "😀".repeat(121) } })
    expect(guardar).toHaveAttribute("aria-disabled", "true")
    fireEvent.submit(campo)

    fireEvent.change(campo, { target: { value: "😀".repeat(120) } })
    expect(guardar).not.toHaveAttribute("aria-disabled", "true")
    expect(acciones.renombrarColeccionAccion).not.toHaveBeenCalled()
  })

  it("closes after saving or on Cancelar and gives the focus back to Renombrar", async () => {
    render(<AccionesDeColeccion coleccionId={ID} nombre="Una" />)
    fireEvent.click(screen.getByRole("button", { name: "Renombrar" }))
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }))
    expect(screen.queryByLabelText("Nombre de la colección")).toBeNull()
    expect(screen.getByRole("button", { name: "Renombrar" })).toHaveFocus()

    fireEvent.click(screen.getByRole("button", { name: "Renombrar" }))
    fireEvent.change(screen.getByLabelText("Nombre de la colección"), { target: { value: "Otra" } })
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }))
    await waitFor(() => expect(screen.getByRole("button", { name: "Renombrar" })).toHaveFocus())
  })

  it("closes without asking the server when the name did not change", () => {
    render(<AccionesDeColeccion coleccionId={ID} nombre="Una" />)
    fireEvent.click(screen.getByRole("button", { name: "Renombrar" }))
    fireEvent.change(screen.getByLabelText("Nombre de la colección"), { target: { value: " Una  " } })
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }))
    expect(screen.queryByLabelText("Nombre de la colección")).toBeNull()
    expect(screen.getByRole("button", { name: "Renombrar" })).toHaveFocus()
    expect(acciones.renombrarColeccionAccion).not.toHaveBeenCalled()
  })
})

describe("one panel at a time", () => {
  it("closes the rename when she asks to delete, and the question when she renames", () => {
    render(<AccionesDeColeccion coleccionId={ID} nombre="Una" />)
    fireEvent.click(screen.getByRole("button", { name: "Renombrar" }))
    expect(screen.getByLabelText("Nombre de la colección")).toHaveFocus()
    fireEvent.click(screen.getByRole("button", { name: "Borrar" }))
    expect(screen.queryByLabelText("Nombre de la colección")).toBeNull()
    expect(screen.getByText(/Las ideas siguen/)).toHaveFocus()

    fireEvent.click(screen.getByRole("button", { name: "Renombrar" }))
    expect(screen.queryByText(/Las ideas siguen/)).toBeNull()
    expect(screen.getByLabelText("Nombre de la colección")).toBeVisible()
  })
})

describe("BorrarColeccion", () => {
  it("asks in line, takes the focus to the question and gives it back on Cancelar", () => {
    render(<AccionesDeColeccion coleccionId={ID} nombre="Una" />)
    fireEvent.click(screen.getByRole("button", { name: "Borrar" }))
    const pregunta = screen.getByText("¿Borrar “Una”? Las ideas siguen en tu biblioteca.")
    expect(pregunta).toBeVisible()
    expect(pregunta).toHaveFocus()
    expect(screen.queryByRole("dialog")).toBeNull()
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }))
    expect(screen.queryByText(/Las ideas siguen/)).toBeNull()
    expect(screen.getByRole("button", { name: "Borrar" })).toHaveFocus()
    expect(acciones.borrarColeccionAccion).not.toHaveBeenCalled()
  })

  it("deletes on the confirmation's Borrar and goes back to the list", async () => {
    render(<AccionesDeColeccion coleccionId={ID} nombre="Una" />)
    fireEvent.click(screen.getByRole("button", { name: "Borrar" }))
    fireEvent.click(screen.getByRole("button", { name: "Borrar" }))
    await waitFor(() => expect(acciones.borrarColeccionAccion).toHaveBeenCalledWith({ coleccionId: ID }))
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/biblioteca/colecciones"))
  })

  it("says a refusal inside the confirmation and stays", async () => {
    acciones.borrarColeccionAccion.mockResolvedValueOnce({ ok: false, error: "No se pudo guardar. Intenta de nuevo." })
    render(<AccionesDeColeccion coleccionId={ID} nombre="Una" />)
    fireEvent.click(screen.getByRole("button", { name: "Borrar" }))
    fireEvent.click(screen.getByRole("button", { name: "Borrar" }))
    expect(await screen.findByRole("alert")).toHaveTextContent("No se pudo guardar. Intenta de nuevo.")
    expect(replace).not.toHaveBeenCalled()
    expect(screen.getByText(/Las ideas siguen/)).toBeVisible()
  })
})

describe("QuitarDeColeccion", () => {
  it("takes an idea out and leaves the focus on the collection's title", async () => {
    render(
      <>
        <h2 id="titulo" tabIndex={-1}>
          Una
        </h2>
        <QuitarDeColeccion coleccionId={ID} afirmacionId={IDEA} idDelTitulo="titulo" />
      </>,
    )
    fireEvent.click(screen.getByRole("button", { name: "Quitar" }))
    await waitFor(() =>
      expect(acciones.quitarDeColeccionAccion).toHaveBeenCalledWith({ coleccionId: ID, afirmacionId: IDEA }),
    )
    await waitFor(() => expect(screen.getByRole("heading", { name: "Una" })).toHaveFocus())
  })

  it("says a refusal under the button", async () => {
    acciones.quitarDeColeccionAccion.mockResolvedValueOnce({
      ok: false,
      error: "No se pudo guardar. Intenta de nuevo.",
    })
    render(<QuitarDeColeccion coleccionId={ID} afirmacionId={IDEA} idDelTitulo="titulo" />)
    fireEvent.click(screen.getByRole("button", { name: "Quitar" }))
    expect(await screen.findByRole("alert")).toHaveTextContent("No se pudo guardar. Intenta de nuevo.")
  })
})
