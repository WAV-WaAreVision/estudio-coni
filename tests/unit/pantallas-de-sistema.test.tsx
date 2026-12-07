import { readFileSync } from "node:fs"
import { fireEvent, render, screen } from "@testing-library/react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it, vi } from "vitest"

// next/font only runs under Next's compiler: the class it hands out stands in for it.
vi.mock("geist/font/sans", () => ({ GeistSans: { variable: "clase-de-geist" } }))

import NoEncontradaEnLaApp from "@/app/(app)/not-found"
import ErrorGeneral from "@/app/global-error"
import NoEncontrada from "@/app/not-found"
import { FalloDeLaApp } from "@/components/fallo-de-la-app"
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

describe("global-error (change 28a)", () => {
  it("brings its own light document in Chilean Spanish, since it replaces the root layout", () => {
    const html = renderToStaticMarkup(<ErrorGeneral error={new Error("boom")} reset={vi.fn()} retry={vi.fn()} />)
    expect(html).toMatch(/^<html lang="es-CL" class="clase-de-geist">/)
    expect(html).toContain("<body")
    expect(html).toContain("<title>Conidolly</title>")
    expect(html).toContain("No pude cargar Conidolly.")
  })

  it("tries again with retry and goes to Inicio with a full load", () => {
    const retry = vi.fn()
    render(<FalloDeLaApp reintentar={retry} />)
    expect(screen.getByRole("heading", { level: 1, name: "No pude cargar Conidolly." })).toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: "Intentar de nuevo" }))
    expect(retry).toHaveBeenCalledTimes(1)
    expect(screen.getByRole("link", { name: "Ir a Inicio" })).toHaveAttribute("href", "/")
  })

  it("keeps the app's sans letter where the root layout's class is missing", () => {
    const estilos = readFileSync("app/globals.css", "utf-8")
    const usos = estilos.match(/var\(--font-geist-sans[^)]*\)/g) ?? []
    expect(usos.length).toBeGreaterThan(0)
    for (const uso of usos) expect(uso).toBe("var(--font-geist-sans, ui-sans-serif)")
  })

  it("uses plain markup only: no Link, no LineaDeEstado, no inline words", () => {
    const pagina = readFileSync("app/global-error.tsx", "utf-8")
    const contenido = readFileSync("components/fallo-de-la-app.tsx", "utf-8")
    expect(pagina).toContain('import "./globals.css"')
    expect(contenido).not.toContain("next/link")
    expect(contenido).not.toContain("LineaDeEstado")
    expect(contenido).not.toContain("No pude cargar")
  })
})
