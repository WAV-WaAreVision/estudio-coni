import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

type R = { ok: true } | { ok: false; error: string }
const { reprocesarMaterialAccion } = vi.hoisted(() => ({
  reprocesarMaterialAccion: vi.fn(async (..._: unknown[]): Promise<R> => ({ ok: true })),
}))
vi.mock("@/app/(app)/biblioteca/acciones", () => ({ reprocesarMaterialAccion }))
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }) }))

import {
  BotonReprocesar,
  PREGUNTA_REPROCESAR,
  PREGUNTA_REPROCESAR_ESTRATEGIA,
} from "@/app/(app)/biblioteca/materiales/[id]/boton-reprocesar"
import { MapaDelMaterial } from "@/app/(app)/biblioteca/materiales/[id]/mapa-del-material"

const MAPA = {
  total: 5,
  temas: [{ id: "t1", nombre: "Carga mental", afirmaciones: 3 }],
  sinTema: 2,
  tipos: { dato: 4, mito: 1 },
  evidencia: { estudio: 5 },
}

describe("MapaDelMaterial (4h)", () => {
  it("says the ideas taken in her words: topics and what kind of idea, no evidence on the main text", () => {
    render(<MapaDelMaterial mapa={MAPA} estado="listo" />)
    expect(screen.getByRole("heading", { name: "Ideas sacadas" })).toBeInTheDocument()
    expect(screen.getByText("5 ideas sacadas")).toBeInTheDocument()
    const temas = screen.getByRole("list", { name: "Temas" })
    expect(
      within(temas)
        .getAllByRole("listitem")
        .map((fila) => fila.textContent),
    ).toEqual(["Carga mental3", "Sin tema todavía2"])
    expect(screen.getByRole("list", { name: "Qué tipo de idea es" })).toHaveTextContent("Dato4")
    expect(screen.queryByText(/Evidencia|Tipos de afirmación|afirmaciones/)).toBeNull()
  })

  it("says why there is nothing yet", () => {
    render(<MapaDelMaterial mapa={{ ...MAPA, total: 0, temas: [], sinTema: 0 }} estado="procesando" />)
    expect(screen.getByText("Las ideas aparecen cuando termina de procesarse.")).toBeInTheDocument()
  })

  it("links each topic row to its page by the topic alone, and not «Sin tema todavía» (D9)", () => {
    render(<MapaDelMaterial mapa={MAPA} estado="listo" />)
    const temas = screen.getByRole("list", { name: "Temas" })
    const enlace = within(temas).getByRole("link")
    expect(enlace).toHaveAccessibleName("Carga mental")
    expect(enlace).toHaveAttribute("href", "/biblioteca/temas/t1")
    expect(within(temas).getAllByRole("link")).toHaveLength(1)
    expect(within(screen.getByRole("list", { name: "Qué tipo de idea es" })).queryByRole("link")).toBeNull()
  })

  it("marks a topic row as one that opens, with a chevron the screen reader skips", () => {
    render(<MapaDelMaterial mapa={MAPA} estado="listo" />)
    const [conEnlace, sinEnlace] = within(screen.getByRole("list", { name: "Temas" })).getAllByRole("listitem")
    expect(conEnlace?.querySelector("svg[aria-hidden='true']")).not.toBeNull()
    expect(sinEnlace?.querySelector("svg")).toBeNull()
    expect(screen.getByRole("list", { name: "Qué tipo de idea es" }).querySelector("svg")).toBeNull()
  })

  it("folds each idea with its badges under «Cada idea (n)», coming back to the material (6c-1)", () => {
    const idea = { id: "i-1", texto: "Una idea", tipo: "dato", evidencia: "estudio" }
    render(
      <MapaDelMaterial
        mapa={MAPA}
        estado="listo"
        cadaIdea={{
          materialId: "m-1",
          ideas: [idea],
          insignias: new Map([["i-1", { tipo: "Dato", evidencia: "Estudio", emociones: [] }]]),
        }}
      />,
    )
    expect(screen.getByText("Cada idea (1)")).toBeVisible()
    const lista = screen.getByRole("list", { name: "Cada idea", hidden: true })
    expect(within(lista).getByRole("link", { name: /Ver y corregir las etiquetas/, hidden: true })).toHaveAttribute(
      "href",
      "/biblioteca/afirmaciones/i-1?desde=%2Fbiblioteca%2Fmateriales%2Fm-1",
    )
  })

  it("offers no «Cada idea» without ideas", () => {
    render(<MapaDelMaterial mapa={MAPA} estado="listo" />)
    expect(screen.queryByText(/Cada idea/)).toBeNull()
  })
})

describe("BotonReprocesar", () => {
  it("asks first, saying what it costs and what it replaces, and reprocesses on yes", async () => {
    render(<BotonReprocesar materialId="m-1" rol="referente" />)
    fireEvent.click(screen.getByRole("button", { name: "Reprocesar" }))
    expect(screen.getByText(PREGUNTA_REPROCESAR)).toBeInTheDocument()
    expect(PREGUNTA_REPROCESAR).toMatch(/lo que corregiste en sus etiquetas/)
    fireEvent.click(screen.getByRole("button", { name: "Sí, reprocesar" }))
    await waitFor(() => expect(reprocesarMaterialAccion).toHaveBeenCalledWith("m-1"))
  })

  it("for a strategy material, says the card is replaced, including what she edited", () => {
    render(<BotonReprocesar materialId="m-1" rol="estrategia" />)
    fireEvent.click(screen.getByRole("button", { name: "Reprocesar" }))
    expect(screen.getByText(PREGUNTA_REPROCESAR_ESTRATEGIA)).toBeInTheDocument()
    expect(PREGUNTA_REPROCESAR_ESTRATEGIA).toMatch(/ficha/)
    expect(PREGUNTA_REPROCESAR_ESTRATEGIA).toMatch(/editaste/)
    expect(screen.queryByText(PREGUNTA_REPROCESAR)).toBeNull()
  })

  it("with an estimate, prices the button and says the figure instead of «más o menos lo mismo»", () => {
    render(<BotonReprocesar materialId="m-1" rol="referente" costoUsd={0.84} />)
    fireEvent.click(screen.getByRole("button", { name: "Reprocesar, cuesta cerca de US$ 0,84" }))
    expect(
      screen.getByText(
        "Reprocesar cuesta cerca de US$ 0,84. Se borran las ideas sacadas de este material y se vuelven a sacar, y se pierde lo que corregiste en sus etiquetas.",
      ),
    ).toBeInTheDocument()
  })
})
