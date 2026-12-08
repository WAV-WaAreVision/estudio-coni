import { render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"
import { IndicadorDeGasto, IndicadorFueraDeInicio } from "@/components/indicador-de-gasto"

describe("IndicadorDeGasto", () => {
  it("links to the budget panel and names the month for a screen reader", () => {
    render(<IndicadorDeGasto indicador={{ texto: "US$ 12 de 40", tono: "tinta", fueraDeInicio: false }} />)
    const enlace = screen.getByRole("link", { name: "Gasto del mes: US$ 12 de 40" })
    expect(enlace).toHaveAttribute("href", "/ajustes/presupuesto")
    expect(enlace).toHaveClass("text-apagado")
    expect(enlace.querySelector("svg")).toBeNull()
  })

  it("says a warning with an icon and words, never color alone", () => {
    render(
      <IndicadorDeGasto indicador={{ texto: "Va en el 85% · US$ 34 de 40", tono: "aviso", fueraDeInicio: true }} />,
    )
    const enlace = screen.getByRole("link", { name: /Va en el 85%/ })
    expect(enlace).toHaveClass("text-tinta")
    expect(enlace.querySelector("svg")).toHaveAttribute("aria-hidden", "true")
  })

  it("draws past the cap in the error token", () => {
    render(
      <IndicadorDeGasto indicador={{ texto: "Pasaste el tope · US$ 41 de 40", tono: "pasado", fueraDeInicio: true }} />,
    )
    expect(screen.getByRole("link", { name: /Pasaste el tope/ })).toHaveClass("text-error")
  })

  it("marks Inicio's own copy so the layout's copy hides", () => {
    render(<IndicadorDeGasto propio indicador={{ texto: "US$ 1 de 40", tono: "tinta", fueraDeInicio: false }} />)
    expect(screen.getByRole("link")).toHaveAttribute("data-sin-indicador", "")
  })
})

describe("IndicadorFueraDeInicio", () => {
  it("shows nothing under 80% or without a reading", () => {
    const { container, rerender } = render(<IndicadorFueraDeInicio indicador={null} />)
    expect(container).toBeEmptyDOMElement()
    rerender(<IndicadorFueraDeInicio indicador={{ texto: "US$ 1 de 40", tono: "tinta", fueraDeInicio: false }} />)
    expect(container).toBeEmptyDOMElement()
  })

  it("from 80% shows the line, hiding itself where the page already says it", () => {
    render(
      <IndicadorFueraDeInicio
        indicador={{ texto: "Va en el 85% · US$ 34 de 40", tono: "aviso", fueraDeInicio: true }}
      />,
    )
    const enlace = screen.getByRole("link", { name: /Va en el 85%/ })
    expect(enlace).not.toHaveAttribute("data-sin-indicador")
    expect(enlace.parentElement).toHaveClass("group-has-[[data-sin-indicador]]/main:hidden")
  })
})
