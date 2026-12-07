// @vitest-environment node
import { describe, expect, it } from "vitest"
import { destinoDeVolver, leerRastro, type Rastro, rastroAlLlegar, TEXTOS_DE_VOLVER } from "@/lib/dominio/volver"

const DESDE_EL_CALENDARIO = { ruta: "/guion/p1", anterior: "/calendario" }

describe("the trail of a tab", () => {
  const llegar = (ruta: string, previo: { rastro: Rastro; direccion: string } | null, porHistorial = false) =>
    rastroAlLlegar({ ruta, previo, porHistorial })

  it("remembers the screen she came from inside the app, with its query (the calendar's view)", () => {
    const calendario = { rastro: { ruta: "/calendario", anterior: null }, direccion: "/calendario?vista=agenda" }
    expect(llegar("/guion/p1", calendario)).toEqual({ ruta: "/guion/p1", anterior: "/calendario?vista=agenda" })
  })

  it("has nothing behind the first screen of the tab (opened directly, a new tab, a reload)", () => {
    expect(llegar("/guion/p1", null)).toEqual({ ruta: "/guion/p1", anterior: null })
  })

  it("forgets what is behind when the browser's back or forward button brought her", () => {
    expect(llegar("/calendario", { rastro: DESDE_EL_CALENDARIO, direccion: "/guion/p1" }, true).anterior).toBeNull()
  })

  it("does not count the same screen twice (React runs a mount effect twice in development)", () => {
    expect(llegar("/guion/p1", { rastro: { ruta: "/guion/p1", anterior: null }, direccion: "/guion/p1" })).toEqual({
      ruta: "/guion/p1",
      anterior: null,
    })
    expect(llegar("/guion/p1", { rastro: DESDE_EL_CALENDARIO, direccion: "/guion/p1" }).anterior).toBe("/calendario")
  })

  it("keeps Inicio when a piece opened directly sends her to its other screen (a redirect replaces the entry)", () => {
    expect(llegar("/video/A", { rastro: { ruta: "/guion/A", anterior: null }, direccion: "/guion/A" })).toEqual({
      ruta: "/video/A",
      anterior: null,
    })
    expect(
      llegar("/guion/A", { rastro: { ruta: "/video/A", anterior: null }, direccion: "/video/A?v=1" }).anterior,
    ).toBeNull()
  })

  it("keeps the screen before the piece when the piece moves to its other screen", () => {
    expect(llegar("/video/A", { rastro: { ruta: "/guion/A", anterior: "/" }, direccion: "/guion/A" }).anterior).toBe(
      "/",
    )
  })

  it("counts another piece's screen as a screen before, like any other", () => {
    expect(llegar("/video/B", { rastro: { ruta: "/guion/A", anterior: "/" }, direccion: "/guion/A" }).anterior).toBe(
      "/guion/A",
    )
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
