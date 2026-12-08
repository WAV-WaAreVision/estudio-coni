import { render, screen } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"
import { BotonCombinar } from "@/app/(app)/biblioteca/taller/boton-combinar"
import { QueComparten } from "@/app/(app)/biblioteca/taller/que-comparten"
import { presentarComun } from "@/lib/dominio/taller/comun"

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }))
vi.mock("@/app/(app)/biblioteca/taller/acciones", () => ({ combinarAccion: vi.fn() }))

const COMUN = presentarComun({
  temas: [
    { id: "a", nombre: "Síndrome del impostor" },
    { id: "b", nombre: "TDAH en adultas" },
  ],
  pilares: [
    { temaId: "a", slug: "game-over-impostora", nombre: "Game over impostora", red: "instagram", fuerza: "alta" },
    { temaId: "b", slug: "mi-nueva-partida", nombre: "Mi nueva partida", red: "instagram", fuerza: "alta" },
  ],
  autoresEnComun: [{ nombre: "Ana Pérez" }],
  afirmaciones: { total: 4, fuertes: 0, autores: 1 },
})

describe("QueComparten", () => {
  it("shows the suggested network, the authors and every notice", () => {
    render(<QueComparten comun={COMUN} />)
    expect(screen.getByText("Rinde mejor en Instagram")).toBeInTheDocument()
    expect(screen.getByText("Ana Pérez")).toBeInTheDocument()
    expect(screen.getByText(/4 afirmaciones, ninguna con evidencia fuerte/)).toBeInTheDocument()
    expect(screen.getByText(/una sola voz/)).toBeInTheDocument()
  })

  it("says the networks tie when no network is stronger", () => {
    const parejo = presentarComun({
      temas: COMUN.temas,
      pilares: [],
      autoresEnComun: [],
      afirmaciones: { total: 3, fuertes: 2, autores: 2 },
    })
    render(<QueComparten comun={parejo} />)
    expect(screen.getByText("Rinde parecido en las dos redes")).toBeInTheDocument()
    expect(screen.getByText("3 afirmaciones, 2 con evidencia fuerte")).toBeInTheDocument()
    expect(screen.queryByRole("list", { name: "Avisos sobre el respaldo" })).toBeNull()
  })
})

describe("BotonCombinar", () => {
  it("shows the price when she can combine", () => {
    render(<BotonCombinar temas={["a", "b"]} entrada="taller" ideaOrigen={null} bloqueo={null} />)
    const boton = screen.getByRole("button", { name: /Combinar, cuesta cerca de US\$ 0,30/ })
    expect(boton).not.toHaveAttribute("aria-disabled")
  })
  it("is paused with its reason when the month or Claude stops it", () => {
    render(
      <BotonCombinar
        temas={["a", "b"]}
        entrada="taller"
        ideaOrigen={null}
        bloqueo="Llegaste a tu límite de este mes. Reactívalo en Ajustes."
      />,
    )
    expect(screen.getByRole("button", { name: /Combinar/ })).toHaveAttribute("aria-disabled", "true")
    expect(screen.getByText(/Llegaste a tu límite/)).toBeInTheDocument()
  })
})
