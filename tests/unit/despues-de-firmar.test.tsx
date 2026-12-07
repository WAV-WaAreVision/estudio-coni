import { render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"
import { DespuesDeFirmar } from "@/components/despues-de-firmar"

const SIGUIENTE = { href: "/guion/c2", etiqueta: "Siguiente: carrusel de LinkedIn · jueves 8" }

describe("DespuesDeFirmar", () => {
  it("puts the confirmation first and gives it the focus", () => {
    render(
      <DespuesDeFirmar siguiente={SIGUIENTE}>
        <p>Programado para el jueves 8 de octubre · 19:00</p>
      </DespuesDeFirmar>,
    )
    const confirmacion = screen.getByText("Programado para el jueves 8 de octubre · 19:00").parentElement
    expect(confirmacion).toHaveFocus()
    const enlaces = screen.getAllByRole("link")
    expect(enlaces.map((enlace) => enlace.textContent)).toEqual([SIGUIENTE.etiqueta, "Listo por ahora"])
  })

  it("goes to the next piece, or quietly to Inicio", () => {
    render(
      <DespuesDeFirmar siguiente={SIGUIENTE}>
        <p>Firmaste</p>
      </DespuesDeFirmar>,
    )
    expect(screen.getByRole("link", { name: SIGUIENTE.etiqueta })).toHaveAttribute("href", "/guion/c2")
    expect(screen.getByRole("link", { name: "Listo por ahora" })).toHaveAttribute("href", "/")
  })

  it("says nothing is left and only offers Inicio", () => {
    render(
      <DespuesDeFirmar siguiente={null}>
        <p>Firmaste</p>
      </DespuesDeFirmar>,
    )
    expect(screen.getByText("No queda nada por firmar.")).toBeInTheDocument()
    expect(screen.getAllByRole("link").map((enlace) => enlace.textContent)).toEqual(["Ir a Inicio"])
  })

  it("leaves the focus where the confirmation puts it when it already takes it", () => {
    render(
      <DespuesDeFirmar siguiente={SIGUIENTE} tomarFoco={false}>
        <button type="button">Deshacer</button>
      </DespuesDeFirmar>,
    )
    expect(screen.getByText("Deshacer").parentElement).not.toHaveFocus()
  })
})
