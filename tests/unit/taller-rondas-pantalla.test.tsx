import { render, screen } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"
import { BotonPedirMas } from "@/app/(app)/biblioteca/taller/[id]/botones-de-ronda"
import { BloqueDeRonda } from "@/app/(app)/biblioteca/taller/[id]/rondas"
import type { RondaDelTaller } from "@/lib/datos/taller"

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/biblioteca/taller/c1",
  useSearchParams: () => new URLSearchParams(),
}))
vi.mock("@/app/(app)/biblioteca/taller/acciones", () => ({
  reintentarAccion: vi.fn(),
  pedirMasAccion: vi.fn(),
  reaccionarAccion: vi.fn(),
  deshacerAccion: vi.fn(),
}))

const BASE: RondaDelTaller = {
  id: "r1",
  numero: 1,
  estado: "generando",
  motivoFallo: null,
  reintentable: false,
  opciones: [],
  lineaDeRechazadas: null,
}

describe("BloqueDeRonda", () => {
  it("says it is writing while the round runs", () => {
    render(<BloqueDeRonda ronda={BASE} bloqueo={null} />)
    expect(screen.getByText("Escribiendo opciones…")).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: /Intentar de nuevo/ })).toBeNull()
  })
  it("offers «Intentar de nuevo» on a round stuck writing", () => {
    render(<BloqueDeRonda ronda={{ ...BASE, reintentable: true }} bloqueo={null} />)
    expect(screen.getByRole("button", { name: /Intentar de nuevo, cuesta cerca de US\$ 0,30/ })).toBeInTheDocument()
  })
  it("shows the reason and «Intentar de nuevo» with its price when the round failed", () => {
    render(
      <BloqueDeRonda
        ronda={{ ...BASE, estado: "fallida", motivoFallo: "No pude escribir las opciones.", reintentable: true }}
        bloqueo={null}
      />,
    )
    expect(screen.getByText("No pude escribir las opciones.")).toBeInTheDocument()
    const boton = screen.getByRole("button", { name: /Intentar de nuevo, cuesta cerca de US\$ 0,30/ })
    expect(boton).not.toHaveAttribute("aria-disabled")
  })
  it("says how many options were dropped when the round is ready", () => {
    render(
      <BloqueDeRonda
        ronda={{ ...BASE, estado: "lista", lineaDeRechazadas: "Dejé fuera 1 opción porque hablaba de pacientes." }}
        bloqueo={null}
      />,
    )
    expect(screen.getByText("Dejé fuera 1 opción porque hablaba de pacientes.")).toBeInTheDocument()
  })
  it("lays a ready round's options in one column on the phone, two from md and three on a wide desktop", () => {
    render(
      <BloqueDeRonda
        ronda={{
          ...BASE,
          estado: "lista",
          opciones: [
            {
              id: "o1",
              enfoque: "escena",
              red: "instagram",
              formato: "reel",
              pilar: "game-over-impostora",
              gancho: "Gancho",
              desarrollo: "D",
              nivelEvidencia: "medio",
              advertencias: [],
              reaccion: null,
              motivoDescarte: null,
              ideaId: null,
              respaldo: [],
            },
          ],
        }}
        bloqueo={null}
      />,
    )
    // The first list is the round's; each card has its own list of supports.
    const [lista] = screen.getAllByRole("list")
    expect(lista).toHaveClass("grid", "md:grid-cols-2", "xl:grid-cols-3")
  })

  it("names a later round apart from the first", () => {
    render(<BloqueDeRonda ronda={{ ...BASE, numero: 2, estado: "lista" }} bloqueo={null} />)
    expect(screen.getByRole("heading", { name: "Más opciones (2)" })).toBeInTheDocument()
  })
})

describe("BotonPedirMas", () => {
  it("is paused with its reason when spend is stopped", () => {
    render(<BotonPedirMas combinacionId="c1" bloqueo="Claude está en pausa." />)
    expect(screen.getByRole("button", { name: /Pedir más opciones/ })).toHaveAttribute("aria-disabled", "true")
    expect(screen.getByText("Claude está en pausa.")).toBeInTheDocument()
  })
})
