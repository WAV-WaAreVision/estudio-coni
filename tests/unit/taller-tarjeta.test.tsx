import { act, fireEvent, render, screen, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { TarjetaDeOpcion } from "@/app/(app)/biblioteca/taller/[id]/tarjeta-de-opcion"
import { deshacerAccion, reaccionarAccion } from "@/app/(app)/biblioteca/taller/acciones"
import type { OpcionDelTaller } from "@/lib/datos/taller"
import { claveDeBorrador } from "@/lib/dominio/borrador"

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }))
vi.mock("@/app/(app)/biblioteca/taller/acciones", () => ({
  reaccionarAccion: vi.fn(async () => ({ ok: true, ideaId: "i1" })),
  deshacerAccion: vi.fn(async () => ({ ok: true })),
}))

const OPCION: OpcionDelTaller = {
  id: "o1",
  enfoque: "mito_y_evidencia",
  red: "instagram",
  formato: "reel",
  pilar: "game-over-impostora",
  gancho: "No eres un fraude",
  desarrollo: "Lo que sientes tiene nombre.",
  nivelEvidencia: "medio",
  advertencias: [],
  reaccion: null,
  motivoDescarte: null,
  ideaId: null,
  respaldo: [{ afirmacionId: "a1", autor: "Ana Pérez", texto: "El 70% siente impostura" }],
}

const CLAVE_DEL_BORRADOR = claveDeBorrador("taller-gancho", "o1")
const dejarBorrador = (texto: string) =>
  localStorage.setItem(CLAVE_DEL_BORRADOR, JSON.stringify({ texto, en: Date.now(), base: OPCION.gancho }))

beforeEach(() => {
  localStorage.clear()
  vi.clearAllMocks()
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe("TarjetaDeOpcion", () => {
  it("shows the approach, network, format, hook and support", () => {
    render(<TarjetaDeOpcion opcion={OPCION} />)
    expect(screen.getByText("Mito y evidencia")).toBeInTheDocument()
    expect(screen.getByText("Instagram · Reel")).toBeInTheDocument()
    expect(screen.getByRole("heading", { name: "No eres un fraude" })).toBeInTheDocument()
    expect(screen.getByText(/Ana Pérez/)).toBeInTheDocument()
    expect(screen.getByText("Respaldo medio")).toBeInTheDocument()
  })

  it("saves with the edited hook and offers «Deshacer»", async () => {
    render(<TarjetaDeOpcion opcion={OPCION} />)
    fireEvent.click(screen.getByRole("button", { name: "Editar el gancho" }))
    const caja = screen.getByRole("textbox", { name: "Gancho" })
    fireEvent.change(caja, { target: { value: "Mi gancho" } })
    fireEvent.click(screen.getByRole("button", { name: "Guardar en el banco" }))
    expect(reaccionarAccion).toHaveBeenCalledWith({
      opcionId: "o1",
      reaccion: "guardada",
      motivo: null,
      gancho: "Mi gancho",
    })
    expect(await within(screen.getByRole("article")).findByText(/Guardada en tu banco/)).toBeInTheDocument()
    fireEvent.click(await screen.findByRole("button", { name: "Deshacer" }))
    expect(deshacerAccion).toHaveBeenCalledWith({ opcionId: "o1" })
    expect(await screen.findByRole("button", { name: "Guardar en el banco" })).toBeInTheDocument()
  })

  it("sends no hook when she did not change it", async () => {
    render(<TarjetaDeOpcion opcion={OPCION} />)
    fireEvent.click(screen.getByRole("button", { name: "Guardar en el banco" }))
    expect(reaccionarAccion).toHaveBeenCalledWith({ opcionId: "o1", reaccion: "guardada", motivo: null, gancho: null })
  })

  it("does not save an empty hook", async () => {
    render(<TarjetaDeOpcion opcion={OPCION} />)
    fireEvent.click(screen.getByRole("button", { name: "Editar el gancho" }))
    fireEvent.change(screen.getByRole("textbox", { name: "Gancho" }), { target: { value: "   " } })
    const guardar = screen.getByRole("button", { name: "Guardar en el banco" })
    expect(guardar).toHaveAttribute("aria-disabled", "true")
    fireEvent.click(guardar)
    expect(reaccionarAccion).not.toHaveBeenCalled()
  })

  it("asks for a reason before discarding", async () => {
    render(<TarjetaDeOpcion opcion={OPCION} />)
    fireEvent.click(screen.getByRole("button", { name: "Descartar" }))
    fireEvent.click(screen.getByRole("button", { name: "No es mi tono" }))
    expect(reaccionarAccion).toHaveBeenCalledWith({
      opcionId: "o1",
      reaccion: "descartada",
      motivo: "no_es_mi_tono",
      gancho: null,
    })
    expect(await screen.findByText("Descartada: No es mi tono")).toBeInTheDocument()
  })

  it("shows the reaction when the option already has one", () => {
    render(<TarjetaDeOpcion opcion={{ ...OPCION, reaccion: "descartada", motivoDescarte: "debil" }} />)
    expect(screen.getByText("Descartada: Débil")).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Guardar en el banco" })).toBeNull()
  })

  it("links a saved option to the bank", () => {
    render(<TarjetaDeOpcion opcion={{ ...OPCION, reaccion: "guardada", ideaId: "i1" }} />)
    expect(screen.getByRole("link", { name: "Ver tus ideas" })).toHaveAttribute("href", "/ideas")
  })

  it("says the bank keeps her own hook after saving an edited one, and says nothing when she kept Claude's", async () => {
    const { unmount } = render(<TarjetaDeOpcion opcion={OPCION} />)
    fireEvent.click(screen.getByRole("button", { name: "Editar el gancho" }))
    fireEvent.change(screen.getByRole("textbox", { name: "Gancho" }), { target: { value: "Mi gancho" } })
    fireEvent.click(screen.getByRole("button", { name: "Guardar en el banco" }))
    expect(await within(screen.getByRole("article")).findByText("Guardada con tu gancho.")).toBeInTheDocument()
    unmount()
    render(<TarjetaDeOpcion opcion={OPCION} />)
    fireEvent.click(screen.getByRole("button", { name: "Guardar en el banco" }))
    expect(await within(screen.getByRole("article")).findByText(/Guardada en tu banco/)).toBeInTheDocument()
    expect(screen.queryByText("Guardada con tu gancho.")).toBeNull()
  })

  it("forgets the hook draft when she discards the option, so it does not come back on the card", async () => {
    dejarBorrador("Un gancho a medias")
    render(<TarjetaDeOpcion opcion={OPCION} />)
    expect(await screen.findByText("Recuperé lo que estabas escribiendo.")).toBeInTheDocument()
    // The draft's notice has its own «Descartar» (forget the draft); the option's comes after it.
    const descartarLaOpcion = screen.getAllByRole("button", { name: "Descartar" }).at(-1)
    if (!descartarLaOpcion) throw new Error("La tarjeta no tiene «Descartar»")
    fireEvent.click(descartarLaOpcion)
    fireEvent.click(screen.getByRole("button", { name: "No es mi tono" }))
    expect(await screen.findByText("Descartada: No es mi tono")).toBeInTheDocument()
    expect(localStorage.getItem(CLAVE_DEL_BORRADOR)).toBeNull()
  })

  it("recovers a hook draft into the box with «Usarlo»", async () => {
    dejarBorrador("Un gancho a medias")
    render(<TarjetaDeOpcion opcion={OPCION} />)
    fireEvent.click(await screen.findByRole("button", { name: "Usarlo" }))
    expect(screen.getByRole("textbox", { name: "Gancho" })).toHaveValue("Un gancho a medias")
  })

  it("lists two supports with the same author and text once each, keyed by their claim", () => {
    const errores = vi.spyOn(console, "error").mockImplementation(() => {})
    const repetido = { autor: "Ana Pérez", texto: "El 70% siente impostura" }
    render(
      <TarjetaDeOpcion
        opcion={{
          ...OPCION,
          respaldo: [
            { afirmacionId: "a1", ...repetido },
            { afirmacionId: "a2", ...repetido },
          ],
        }}
      />,
    )
    expect(screen.getAllByText(/Ana Pérez: El 70%/)).toHaveLength(2)
    expect(errores.mock.calls.flat().join(" ")).not.toContain("same key")
  })

  it("closes the notice after 8 s", async () => {
    vi.useFakeTimers()
    render(<TarjetaDeOpcion opcion={OPCION} />)
    fireEvent.click(screen.getByRole("button", { name: "Guardar en el banco" }))
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0)
    })
    expect(screen.getByRole("button", { name: "Deshacer" })).toBeInTheDocument()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(7_900)
    })
    expect(screen.getByRole("button", { name: "Deshacer" })).toBeInTheDocument()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(200)
    })
    expect(screen.queryByRole("button", { name: "Deshacer" })).toBeNull()
  })

  it("leaves the card «Guardada» with the reason when the server says the undo came too late", async () => {
    vi.mocked(deshacerAccion).mockResolvedValueOnce({ ok: false, error: "Ya pasó el momento de deshacer." })
    render(<TarjetaDeOpcion opcion={OPCION} />)
    fireEvent.click(screen.getByRole("button", { name: "Guardar en el banco" }))
    fireEvent.click(await screen.findByRole("button", { name: "Deshacer" }))
    expect(await screen.findByText("Ya pasó el momento de deshacer.")).toBeInTheDocument()
    expect(within(screen.getByRole("article")).getByText(/Guardada en tu banco/)).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Guardar en el banco" })).toBeNull()
  })
})
