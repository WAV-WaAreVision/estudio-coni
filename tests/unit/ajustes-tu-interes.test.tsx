import { act, fireEvent, render, screen } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"
import { TuInteres } from "@/app/(app)/ajustes/tu-interes"
import type { Resultado } from "@/lib/acciones/resultado"

describe("TuInteres", () => {
  it("shows one select per network with the four rhythms and the help text", () => {
    render(<TuInteres inicial={{ instagram: 3, linkedin: 6 }} cambiar={vi.fn()} />)
    expect(screen.getByRole("heading", { name: "Tu interés" })).toBeInTheDocument()
    const instagram = screen.getByRole("combobox", { name: "Ritmo de Instagram" })
    expect(instagram).toHaveValue("3")
    expect(screen.getByRole("combobox", { name: "Ritmo de LinkedIn" })).toHaveValue("6")
    expect([...instagram.querySelectorAll("option")].map((o) => o.textContent)).toEqual([
      "1 mes",
      "3 meses",
      "6 meses",
      "12 meses",
    ])
    expect(
      screen.getByText(
        "En ese tiempo una calificación pierde la mitad de su fuerza si no la usas. Combinar el tema en el Taller la renueva. Los temas anclados no se apagan.",
      ),
    ).toBeInTheDocument()
  })

  it("saves a change and can undo it", async () => {
    const cambiar = vi.fn(async (_: unknown): Promise<Resultado> => ({ ok: true }))
    render(<TuInteres inicial={{ instagram: 3, linkedin: 3 }} cambiar={cambiar} />)
    await act(async () => {
      fireEvent.change(screen.getByRole("combobox", { name: "Ritmo de LinkedIn" }), { target: { value: "12" } })
    })
    expect(cambiar).toHaveBeenCalledWith({ red: "linkedin", meses: 12 })
    await act(async () => {
      fireEvent.click(await screen.findByRole("button", { name: "Deshacer" }))
    })
    expect(cambiar).toHaveBeenLastCalledWith({ red: "linkedin", meses: 3 })
    expect(screen.getByRole("combobox", { name: "Ritmo de LinkedIn" })).toHaveValue("3")
  })

  it("goes back and says so when it cannot save", async () => {
    const cambiar = vi.fn(async (_: unknown): Promise<Resultado> => ({ ok: false, error: "No pude guardar." }))
    render(<TuInteres inicial={{ instagram: 3, linkedin: 3 }} cambiar={cambiar} />)
    await act(async () => {
      fireEvent.change(screen.getByRole("combobox", { name: "Ritmo de Instagram" }), { target: { value: "1" } })
    })
    expect(screen.getByRole("combobox", { name: "Ritmo de Instagram" })).toHaveValue("3")
    expect(await screen.findByText("No pude guardar.")).toBeInTheDocument()
  })

  it("closes the toast 8 s after saving even when the page draws again meanwhile", async () => {
    vi.useFakeTimers()
    try {
      const cambiar = vi.fn(async (_: unknown): Promise<Resultado> => ({ ok: true }))
      const { rerender } = render(<TuInteres inicial={{ instagram: 3, linkedin: 3 }} cambiar={cambiar} />)
      await act(async () => {
        fireEvent.change(screen.getByRole("combobox", { name: "Ritmo de LinkedIn" }), { target: { value: "6" } })
      })
      expect(screen.getByText("Guardado")).toBeInTheDocument()
      await act(async () => {
        vi.advanceTimersByTime(5_000)
      })
      rerender(<TuInteres inicial={{ instagram: 3, linkedin: 6 }} cambiar={cambiar} />)
      await act(async () => {
        vi.advanceTimersByTime(4_000)
      })
      expect(screen.queryByText("Guardado")).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })
})
