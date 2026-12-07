// @vitest-environment node
import { describe, expect, it } from "vitest"
import { destinoDeVolver, leerRastro, rastroAlLlegar, TEXTOS_DE_VOLVER } from "@/lib/dominio/volver"

const DESDE_EL_CALENDARIO = { ruta: "/guion/p1", anterior: "/calendario" }

describe("the trail of a tab", () => {
  it("remembers the screen she came from inside the app", () => {
    expect(rastroAlLlegar({ ruta: "/guion/p1", previa: "/calendario", porHistorial: false })).toEqual(
      DESDE_EL_CALENDARIO,
    )
  })

  it("has nothing behind the first screen of the tab (opened directly, a new tab, a reload)", () => {
    expect(rastroAlLlegar({ ruta: "/guion/p1", previa: null, porHistorial: false })).toEqual({
      ruta: "/guion/p1",
      anterior: null,
    })
  })

  it("forgets what is behind when the browser's back or forward button brought her", () => {
    expect(rastroAlLlegar({ ruta: "/calendario", previa: "/guion/p1", porHistorial: true }).anterior).toBeNull()
  })

  it("does not count the same screen twice (React runs a mount effect twice in development)", () => {
    expect(rastroAlLlegar({ ruta: "/guion/p1", previa: "/guion/p1", porHistorial: false }).anterior).toBeNull()
  })

  it("reads back what it wrote, and nothing it did not", () => {
    expect(leerRastro(JSON.stringify(DESDE_EL_CALENDARIO))).toEqual(DESDE_EL_CALENDARIO)
    expect(leerRastro(null)).toBeNull()
    expect(leerRastro("no es json")).toBeNull()
    expect(leerRastro(JSON.stringify({ ruta: 3 }))).toBeNull()
  })
})

describe("where «Volver» goes (change 28a)", () => {
  it("goes back, labelled Volver, when she reached this screen inside the app", () => {
    expect(destinoDeVolver({ ruta: "/guion/p1", busqueda: "", rastro: DESDE_EL_CALENDARIO })).toBe("/calendario")
    expect(TEXTOS_DE_VOLVER.volver).toBe("Volver")
  })

  it("goes to Inicio from a notice, even after navigating inside the app", () => {
    expect(destinoDeVolver({ ruta: "/guion/p1", busqueda: "?desde=aviso", rastro: DESDE_EL_CALENDARIO })).toBeNull()
    expect(TEXTOS_DE_VOLVER.inicio).toBe("Inicio")
  })

  it("goes to Inicio when the screen was opened directly", () => {
    expect(destinoDeVolver({ ruta: "/guion/p1", busqueda: "", rastro: null })).toBeNull()
    expect(
      destinoDeVolver({ ruta: "/guion/p1", busqueda: "", rastro: { ruta: "/guion/p1", anterior: null } }),
    ).toBeNull()
  })

  it("goes to Inicio when the trail is another screen's (not written yet for this one)", () => {
    expect(destinoDeVolver({ ruta: "/video/p2", busqueda: "", rastro: DESDE_EL_CALENDARIO })).toBeNull()
  })
})
