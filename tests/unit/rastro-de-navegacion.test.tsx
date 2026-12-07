import { render } from "@testing-library/react"
import { act } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { beforeEach, describe, expect, it, vi } from "vitest"

const navegacion = vi.hoisted(() => ({ ruta: "/calendario" }))
vi.mock("next/navigation", () => ({ usePathname: () => navegacion.ruta, redirect: vi.fn() }))
vi.mock("@/lib/sesion/coni", () => ({ leerSesion: async () => ({ estado: "coni" }) }))
vi.mock("@/components/nav-inferior", () => ({ NavInferior: () => null }))
vi.mock("@/components/barra-sin-conexion", () => ({ BarraSinConexion: () => null }))

import DisenoDeLaApp from "@/app/(app)/layout"
import { RastroDeNavegacion } from "@/components/rastro-de-navegacion"

const rastro = () => JSON.parse(sessionStorage.getItem("conidolly:rastro") ?? "null")

beforeEach(() => {
  sessionStorage.clear()
  window.history.replaceState({}, "", "/calendario")
  navegacion.ruta = "/calendario"
})

describe("RastroDeNavegacion (change 28a)", () => {
  it("writes, per tab, the screen she came from inside the app", () => {
    const { rerender } = render(<RastroDeNavegacion />)
    expect(rastro()).toEqual({ ruta: "/calendario", anterior: null })

    navegacion.ruta = "/guion/p1"
    window.history.pushState({}, "", "/guion/p1")
    rerender(<RastroDeNavegacion />)
    expect(rastro()).toEqual({ ruta: "/guion/p1", anterior: "/calendario" })
  })

  it("tells «Volver» the trail changed", () => {
    const avisado = vi.fn()
    window.addEventListener("conidolly:rastro", avisado)
    render(<RastroDeNavegacion />)
    expect(avisado).toHaveBeenCalled()
    window.removeEventListener("conidolly:rastro", avisado)
  })

  it("forgets what is behind a screen the browser's back button brought her to", () => {
    navegacion.ruta = "/guion/p1"
    window.history.replaceState({}, "", "/guion/p1")
    const { rerender } = render(<RastroDeNavegacion />)

    navegacion.ruta = "/calendario"
    act(() => {
      window.history.pushState({}, "", "/calendario")
      window.dispatchEvent(new PopStateEvent("popstate"))
    })
    rerender(<RastroDeNavegacion />)
    expect(rastro()).toEqual({ ruta: "/calendario", anterior: null })
  })

  it("runs on every screen of the app, from its layout", async () => {
    const html = renderToStaticMarkup(await DisenoDeLaApp({ children: <p>hola</p> }))
    expect(html).toContain("hola")
    const fuente = (await import("node:fs")).readFileSync("app/(app)/layout.tsx", "utf-8")
    expect(fuente).toContain("<RastroDeNavegacion />")
  })
})
