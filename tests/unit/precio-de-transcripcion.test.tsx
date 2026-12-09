import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"
import { PrecioDeTranscripcion } from "@/app/(app)/ajustes/presupuesto/precio-de-transcripcion"
import type { CambioDeAjuste } from "@/lib/acciones/ajustes"

const ETIQUETA = "Transcribir audio, US$ por hora"
const RECHAZO = "El precio tiene que estar entre US$ 0,01 y US$ 5 por hora."
const ANTERIOR: CambioDeAjuste = { campo: "transcripcion", valor: 0.22 }

function escribir(valor: string) {
  const campo = screen.getByLabelText(ETIQUETA)
  fireEvent.change(campo, { target: { value: valor } })
  fireEvent.blur(campo)
  return campo
}

describe("PrecioDeTranscripcion", () => {
  it("shows the price with a decimal comma and the help line", () => {
    render(<PrecioDeTranscripcion inicial={0.22} guardar={vi.fn()} />)
    expect(screen.getByLabelText(ETIQUETA)).toHaveValue("0,22")
    expect(screen.getByText("Es el precio de ElevenLabs. Cámbialo solo si ellos lo cambian.")).toBeVisible()
  })

  it("saves a new transcription price written with a comma and offers to undo it", async () => {
    const guardar = vi.fn(async (_cambio: CambioDeAjuste) => ({ ok: true as const, anterior: ANTERIOR }))
    render(<PrecioDeTranscripcion inicial={0.22} guardar={guardar} />)

    const campo = escribir("0,25")

    expect(guardar).toHaveBeenCalledWith({ campo: "transcripcion", valor: 0.25 })
    fireEvent.click(await screen.findByRole("button", { name: "Deshacer" }))
    await waitFor(() => expect(guardar).toHaveBeenLastCalledWith(ANTERIOR))
    await waitFor(() => expect(campo).toHaveValue("0,22"))
  })

  it("saves on Enter", () => {
    const guardar = vi.fn(async (_cambio: CambioDeAjuste) => ({ ok: true as const, anterior: ANTERIOR }))
    render(<PrecioDeTranscripcion inicial={0.22} guardar={guardar} />)
    const campo = screen.getByLabelText(ETIQUETA)
    fireEvent.change(campo, { target: { value: "0.3" } })
    fireEvent.keyDown(campo, { key: "Enter" })
    expect(guardar).toHaveBeenCalledWith({ campo: "transcripcion", valor: 0.3 })
  })

  it("does not save when the price did not change", () => {
    const guardar = vi.fn()
    render(<PrecioDeTranscripcion inicial={0.22} guardar={guardar} />)
    escribir("0,22")
    expect(guardar).not.toHaveBeenCalled()
  })

  it("shows the server's message when the price is refused and puts the saved one back", async () => {
    const guardar = vi.fn(async (_cambio: CambioDeAjuste) => ({ ok: false as const, error: RECHAZO }))
    render(<PrecioDeTranscripcion inicial={0.22} guardar={guardar} />)

    const campo = escribir("9")

    expect(await screen.findByText(RECHAZO)).toBeVisible()
    expect(campo).toHaveValue("0,22")
    expect(campo).toHaveAttribute("aria-describedby")
  })

  it("explains a price that is not a number without calling the server", async () => {
    const guardar = vi.fn()
    render(<PrecioDeTranscripcion inicial={0.22} guardar={guardar} />)
    const campo = escribir("mucho")
    expect(await screen.findByText(RECHAZO)).toBeVisible()
    expect(guardar).not.toHaveBeenCalled()
    expect(campo).toHaveValue("0,22")
  })
})
