import { render, screen, waitFor } from "@testing-library/react"
import { renderToStaticMarkup } from "react-dom/server"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { IndicadorFueraDeInicio } from "@/components/indicador-fuera-de-inicio"
import type { Indicador } from "@/lib/presupuesto/indicador"

const navegacion = vi.hoisted(() => ({ ruta: "/ideas" }))
vi.mock("next/navigation", () => ({ usePathname: () => navegacion.ruta }))

const AL_85: Indicador = { texto: "Va en el 85% · US$ 34 de 40", tono: "aviso", fueraDeInicio: true }
const BAJO: Indicador = { texto: "US$ 1 de 40", tono: "tinta", fueraDeInicio: false }

const leer = vi.fn<() => Promise<Indicador | null>>()

beforeEach(() => {
  navegacion.ruta = "/ideas"
  leer.mockReset().mockResolvedValue(AL_85)
})

describe("IndicadorFueraDeInicio", () => {
  it("shows nothing under 80% or without a reading", () => {
    const { container, rerender } = render(<IndicadorFueraDeInicio leer={leer} inicial={null} />)
    expect(container).toBeEmptyDOMElement()
    rerender(<IndicadorFueraDeInicio leer={leer} inicial={BAJO} />)
    expect(container).toBeEmptyDOMElement()
  })

  it("from 80% shows the line on any other screen, hiding itself where the page shows the limit text", () => {
    render(<IndicadorFueraDeInicio leer={leer} inicial={AL_85} />)
    const enlace = screen.getByRole("link", { name: /Va en el 85%/ })
    expect(enlace.parentElement).toHaveClass("group-has-[[data-sin-indicador]]/main:hidden")
  })

  it.each(["/", "/ajustes/presupuesto"])(
    "renders nothing on %s, which says the month itself, not even on the server",
    (ruta) => {
      navegacion.ruta = ruta
      expect(renderToStaticMarkup(<IndicadorFueraDeInicio leer={leer} inicial={AL_85} />)).toBe("")
      const { container } = render(<IndicadorFueraDeInicio leer={leer} inicial={AL_85} />)
      expect(container).toBeEmptyDOMElement()
    },
  )

  it("uses the layout's reading on the first render, without asking again", () => {
    render(<IndicadorFueraDeInicio leer={leer} inicial={AL_85} />)
    expect(leer).not.toHaveBeenCalled()
  })

  it("reads the month again when she moves to another screen, since the layout does not render again", async () => {
    const { rerender } = render(<IndicadorFueraDeInicio leer={leer} inicial={BAJO} />)
    expect(screen.queryByRole("link")).toBeNull()
    navegacion.ruta = "/biblioteca"
    rerender(<IndicadorFueraDeInicio leer={leer} inicial={BAJO} />)
    expect(await screen.findByRole("link", { name: /Va en el 85%/ })).toBeVisible()
    expect(leer).toHaveBeenCalledTimes(1)
  })

  it("keeps the last line and logs it when the new reading cannot arrive", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {})
    const fallo = new Error("sin red")
    leer.mockRejectedValue(fallo)
    const { rerender } = render(<IndicadorFueraDeInicio leer={leer} inicial={AL_85} />)
    navegacion.ruta = "/biblioteca"
    rerender(<IndicadorFueraDeInicio leer={leer} inicial={AL_85} />)
    await waitFor(() => expect(error).toHaveBeenCalledWith("No pude leer el gasto del mes para el indicador", fallo))
    expect(screen.getByRole("link", { name: /Va en el 85%/ })).toBeVisible()
    error.mockRestore()
  })
})
