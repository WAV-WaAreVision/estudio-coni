import { fireEvent, render, screen, within } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { TarjetaDeOpcion } from "@/app/(app)/biblioteca/taller/[id]/tarjeta-de-opcion"
import { deshacerAccion, reaccionarAccion } from "@/app/(app)/biblioteca/taller/acciones"
import type { OpcionDelTaller } from "@/lib/datos/taller"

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
  respaldo: [{ autor: "Ana Pérez", texto: "El 70% siente impostura" }],
}

beforeEach(() => {
  localStorage.clear()
  vi.clearAllMocks()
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
})
