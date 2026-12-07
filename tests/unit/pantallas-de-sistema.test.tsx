import { readFileSync } from "node:fs"
import { render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"
import NoEncontradaEnLaApp from "@/app/(app)/not-found"
import NoEncontrada from "@/app/not-found"
import { TEXTOS_DE_SISTEMA } from "@/lib/dominio/pantallas-de-sistema"

// Built from its code point: a literal or escaped em dash would itself break the repo's no-em-dash rule.
const RAYA = String.fromCharCode(0x2014)

describe("the words of the system pages (change 28a)", () => {
  it("says it plainly, in Chilean Spanish, with no em dash", () => {
    expect(TEXTOS_DE_SISTEMA).toEqual({
      noEncontrada: "No encontré esta página.",
      quizasDescartada: "Puede que la pieza se haya descartado.",
      pantallaFallida: "No pude cargar esta pantalla.",
      nadaPerdido: "No se perdió nada de lo que ya firmaste.",
      appFallida: "No pude cargar Conidolly.",
      puedeSerLaConexion: "Puede ser la conexión.",
      intentarDeNuevo: "Intentar de nuevo",
      irAInicio: "Ir a Inicio",
    })
    for (const texto of Object.values(TEXTOS_DE_SISTEMA)) expect(texto).not.toContain(RAYA)
  })
})

describe("the not-found pages (change 28a)", () => {
  it("inside the app: says it did not find it, why it may be, and the way to Inicio as the main button", () => {
    render(<NoEncontradaEnLaApp />)
    expect(screen.getByRole("heading", { level: 1, name: "No encontré esta página." })).toBeInTheDocument()
    expect(screen.getByText("Puede que la pieza se haya descartado.")).toBeInTheDocument()
    const inicio = screen.getByRole("link", { name: "Ir a Inicio" })
    expect(inicio).toHaveAttribute("href", "/")
    expect(inicio).toHaveClass("bg-tinta", "md:w-fit")
  })

  it("outside the app's routes: the same words under the wordmark, in a column of its own", () => {
    const { container } = render(<NoEncontrada />)
    expect(screen.getByRole("img", { name: "Conidolly" })).toBeInTheDocument()
    expect(screen.getByRole("heading", { level: 1, name: "No encontré esta página." })).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "Ir a Inicio" })).toHaveAttribute("href", "/")
    expect(container.querySelector("main")).toHaveClass("max-w-[560px]")
  })

  it("never inlines its words", () => {
    const fuente = readFileSync("components/pagina-no-encontrada.tsx", "utf-8")
    for (const texto of ["No encontré esta página.", "Puede que la pieza", "Ir a Inicio"]) {
      expect(fuente).not.toContain(texto)
    }
  })
})
