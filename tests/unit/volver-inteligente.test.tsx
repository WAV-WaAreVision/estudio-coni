import { act, fireEvent, render, screen } from "@testing-library/react"
import { renderToStaticMarkup } from "react-dom/server"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { VolverInteligente } from "@/components/ui/volver-inteligente"

const desde = (anterior: string | null, ruta = "/guion/p1") =>
  sessionStorage.setItem("conidolly:rastro", JSON.stringify({ ruta, anterior }))

beforeEach(() => {
  sessionStorage.clear()
  window.history.replaceState({}, "", "/guion/p1")
})
afterEach(() => vi.restoreAllMocks())

describe("VolverInteligente (change 28a)", () => {
  it("goes to Inicio when the screen was opened directly", () => {
    render(<VolverInteligente />)
    expect(screen.getByRole("link", { name: "Inicio" })).toHaveAttribute("href", "/")
  })

  it("goes back with the browser's history, labelled Volver, when she came from another screen of the app", () => {
    desde("/calendario")
    const atras = vi.spyOn(window.history, "back").mockImplementation(() => undefined)
    render(<VolverInteligente />)
    const volver = screen.getByRole("link", { name: "Volver" })
    expect(volver).toHaveAttribute("href", "/calendario")
    expect(volver).toHaveClass("shadow-relieve", "rounded-control")
    fireEvent.click(volver)
    expect(atras).toHaveBeenCalledTimes(1)
  })

  it("leaves a click with a modifier key to the browser (a new tab)", () => {
    desde("/calendario")
    const atras = vi.spyOn(window.history, "back").mockImplementation(() => undefined)
    render(<VolverInteligente />)
    fireEvent.click(screen.getByRole("link", { name: "Volver" }), { metaKey: true })
    expect(atras).not.toHaveBeenCalled()
  })

  it("goes to Inicio from a notice, even after navigating inside the app", () => {
    window.history.replaceState({}, "", "/guion/p1?desde=aviso")
    desde("/calendario")
    render(<VolverInteligente />)
    expect(screen.getByRole("link", { name: "Inicio" })).toHaveAttribute("href", "/")
  })

  it("switches to Volver once the tracker writes the trail after it mounted", () => {
    desde("/", "/calendario")
    render(<VolverInteligente />)
    expect(screen.getByRole("link", { name: "Inicio" })).toBeInTheDocument()
    act(() => {
      desde("/calendario")
      window.dispatchEvent(new Event("conidolly:rastro"))
    })
    expect(screen.getByRole("link", { name: "Volver" })).toHaveAttribute("href", "/calendario")
  })

  it("draws Inicio on the server, so hydration never mismatches", () => {
    const html = renderToStaticMarkup(<VolverInteligente />)
    expect(html).toContain('href="/"')
    expect(html).toContain("Inicio")
    expect(html).not.toContain("Volver")
  })
})
