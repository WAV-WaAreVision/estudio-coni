import { render, screen } from "@testing-library/react"
import { renderToStaticMarkup } from "react-dom/server"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { IndicadorFueraDeInicio } from "@/components/indicador-fuera-de-inicio"
import type { Indicador } from "@/lib/presupuesto/indicador"

const navegacion = vi.hoisted(() => ({ ruta: "/ideas" }))
vi.mock("next/navigation", () => ({ usePathname: () => navegacion.ruta }))

const AL_85: Indicador = { texto: "Va en el 85% · US$ 34 de 40", tono: "aviso", fueraDeInicio: true }
const BAJO: Indicador = { texto: "US$ 1 de 40", tono: "tinta", fueraDeInicio: false }

beforeEach(() => {
  navegacion.ruta = "/ideas"
})

describe("IndicadorFueraDeInicio", () => {
  it("shows nothing under 80% or without a reading", () => {
    const { container, rerender } = render(<IndicadorFueraDeInicio inicial={null} />)
    expect(container).toBeEmptyDOMElement()
    rerender(<IndicadorFueraDeInicio inicial={BAJO} />)
    expect(container).toBeEmptyDOMElement()
  })

  it("from 80% shows the line on any other screen, hiding itself where the page shows the limit text", () => {
    render(<IndicadorFueraDeInicio inicial={AL_85} />)
    const enlace = screen.getByRole("link", { name: /Va en el 85%/ })
    expect(enlace.parentElement).toHaveClass("group-has-[[data-sin-indicador]]/main:hidden")
  })

  it.each(["/", "/ajustes/presupuesto"])(
    "renders nothing on %s, which says the month itself, not even on the server",
    (ruta) => {
      navegacion.ruta = ruta
      expect(renderToStaticMarkup(<IndicadorFueraDeInicio inicial={AL_85} />)).toBe("")
      const { container } = render(<IndicadorFueraDeInicio inicial={AL_85} />)
      expect(container).toBeEmptyDOMElement()
    },
  )
})
