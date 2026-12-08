import { fireEvent, render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"
import { ModoCombinar } from "@/app/(app)/biblioteca/temas/modo-combinar"
import { CartaDeIdea } from "@/app/(app)/ideas/carta-de-idea"
import { enlaceParaCombinar } from "@/lib/dominio/taller/seleccion"
import type { IdeaDeBanco } from "@/lib/ideas/mazo"

const A = "11111111-1111-4111-8111-111111111111"
const B = "22222222-2222-4222-8222-222222222222"
const C = "33333333-3333-4333-8333-333333333333"
const D = "44444444-4444-4444-8444-444444444444"

const TEMAS = [
  { id: A, nombre: "Impostor" },
  { id: B, nombre: "TDAH" },
  { id: C, nombre: "Pareja" },
  { id: D, nombre: "Duelo" },
]

describe("ModoCombinar", () => {
  it("offers «Ver qué comparten» once two topics are marked and points to the Taller", () => {
    render(<ModoCombinar temas={TEMAS} />)
    const enlace = () => screen.queryByRole("link", { name: "Ver qué comparten" })
    expect(enlace()).toBeNull()
    fireEvent.click(screen.getByRole("checkbox", { name: "Impostor" }))
    expect(enlace()).toBeNull()
    expect(screen.getByText("Marcaste 1. Marca uno o dos más.")).toBeInTheDocument()
    fireEvent.click(screen.getByRole("checkbox", { name: "TDAH" }))
    expect(enlace()).toHaveAttribute("href", `/biblioteca/taller?temas=${A},${B}&desde=temas`)
  })

  it("stops at three topics", () => {
    render(<ModoCombinar temas={TEMAS} />)
    for (const nombre of ["Impostor", "TDAH", "Pareja"]) fireEvent.click(screen.getByRole("checkbox", { name: nombre }))
    const cuarto = screen.getByRole("checkbox", { name: "Duelo" })
    expect(cuarto).toHaveAttribute("aria-disabled", "true")
    fireEvent.click(cuarto)
    expect(cuarto).not.toBeChecked()
    expect(screen.getByRole("link", { name: "Ver qué comparten" })).toHaveAttribute(
      "href",
      `/biblioteca/taller?temas=${A},${B},${C}&desde=temas`,
    )
  })
})

describe("enlaceParaCombinar", () => {
  it("opens the Taller with the idea's topics only when there is room for one more", () => {
    expect(enlaceParaCombinar("i1", [A])).toBe(`/biblioteca/taller?temas=${A}&idea=i1`)
    expect(enlaceParaCombinar("i1", [A, B])).toBe(`/biblioteca/taller?temas=${A},${B}&idea=i1`)
    expect(enlaceParaCombinar("i1", [A, B, C])).toBeNull()
    expect(enlaceParaCombinar("i1", [])).toBeNull()
  })
})

const IDEA: IdeaDeBanco = {
  id: "i1",
  numero: 3,
  pilar: "game-over-impostora",
  nombrePilar: "Game over impostora",
  nombreCortoPilar: "Impostora",
  gancho: "No eres un fraude",
  tema: "Impostor + TDAH",
  formato: "Contraste",
  fuerza: "media",
  alertas: [],
  estado: "idea",
  fijada: true,
  nueva: false,
  porQue: null,
  origen: "taller",
  temasDeTeoria: [A, B],
}

describe("CartaDeIdea", () => {
  it("marks an idea that came from the Taller", () => {
    render(<CartaDeIdea idea={IDEA} />)
    expect(screen.getByText("Impostora · Del taller")).toBeInTheDocument()
  })
  it("says nothing more for an engine idea", () => {
    render(<CartaDeIdea idea={{ ...IDEA, origen: "motor" }} />)
    expect(screen.getByText("Impostora")).toBeInTheDocument()
    expect(screen.queryByText(/Del taller/)).toBeNull()
  })
})
