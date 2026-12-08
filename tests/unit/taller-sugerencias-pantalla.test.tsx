import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"
import { IslaDeSugerencias, SIN_SUGERENCIAS } from "@/app/(app)/biblioteca/taller/sin-sugerencias"
import { SIN_MAS_SUGERENCIAS, SugerenciasDelTaller } from "@/app/(app)/biblioteca/taller/sugerencias"
import type { PanelDelTaller } from "@/lib/taller/panel"

const { descartar } = vi.hoisted(() => ({
  descartar: vi.fn(async (_entrada: unknown) => ({ ok: true as const })),
}))
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }))
vi.mock("@/app/(app)/biblioteca/taller/acciones", () => ({
  descartarSugerenciaAccion: (entrada: unknown) => descartar(entrada),
}))

const A = { id: "11111111-1111-4111-8111-111111111111", nombre: "Liderazgo femenino" }
const B = { id: "22222222-2222-4222-8222-222222222222", nombre: "Síndrome del impostor" }
const C = { id: "33333333-3333-4333-8333-333333333333", nombre: "Autocuidado" }

const LISTAS: PanelDelTaller = {
  sugerencias: {
    tipo: "listas",
    lista: [
      {
        id: "s1",
        temas: [A, B],
        razon:
          "Combinas seguido Síndrome del impostor con TDAH en adultas. ¿Probaste Síndrome del impostor con Liderazgo femenino?",
        exploracion: false,
      },
      {
        id: "s2",
        temas: [C, A],
        razon: "Algo distinto a lo habitual: Autocuidado con Liderazgo femenino.",
        exploracion: true,
      },
    ],
  },
  balance: ["Este mes no combinaste nada para LinkedIn."],
}

describe("SugerenciasDelTaller", () => {
  it("says how many combinations she has before 10, with no section", () => {
    render(
      <SugerenciasDelTaller
        panel={{
          sugerencias: { tipo: "umbral", texto: "Cuando lleves 10 combinaciones te sugiero pares. Llevas 3." },
          balance: [],
        }}
      />,
    )
    expect(screen.getByText("Cuando lleves 10 combinaciones te sugiero pares. Llevas 3.")).toBeInTheDocument()
    expect(screen.queryByRole("heading", { name: "Combinaciones que podrían interesarte" })).toBeNull()
  })

  it("shows each suggestion with its reason, one «Algo distinto» mark and a free «Combinar»", () => {
    render(<SugerenciasDelTaller panel={LISTAS} />)
    expect(screen.getByRole("heading", { name: "Combinaciones que podrían interesarte" })).toBeInTheDocument()
    expect(screen.getAllByRole("article")).toHaveLength(2)
    expect(screen.getByRole("heading", { name: "Liderazgo femenino + Síndrome del impostor" })).toBeInTheDocument()
    expect(screen.getAllByText("Algo distinto", { exact: true })).toHaveLength(1)
    const combinar = screen.getByRole("link", { name: "Combinar Liderazgo femenino con Síndrome del impostor" })
    expect(combinar).toHaveAttribute("href", `/biblioteca/taller?temas=${A.id},${B.id}&sugerencia=s1`)
    expect(screen.getByRole("list", { name: "Balance del mes" })).toHaveTextContent(
      "Este mes no combinaste nada para LinkedIn.",
    )
  })

  it("removes a card when she says «No me interesa»", async () => {
    render(<SugerenciasDelTaller panel={LISTAS} />)
    fireEvent.click(screen.getByRole("button", { name: "No me interesa Autocuidado con Liderazgo femenino" }))
    await waitFor(() => expect(screen.getAllByRole("article")).toHaveLength(1))
    expect(descartar).toHaveBeenCalledWith({ sugerenciaId: "s2" })
  })

  it("gives the focus to the section's heading when the card she dismissed goes away", async () => {
    render(<SugerenciasDelTaller panel={LISTAS} />)
    const boton = screen.getByRole("button", { name: "No me interesa Autocuidado con Liderazgo femenino" })
    boton.focus()
    fireEvent.click(boton)
    await waitFor(() => expect(screen.getAllByRole("article")).toHaveLength(1))
    expect(screen.getByRole("heading", { name: "Combinaciones que podrían interesarte" })).toHaveFocus()
  })

  it("says there is nothing more this week when no suggestion is open", () => {
    render(<SugerenciasDelTaller panel={{ sugerencias: { tipo: "listas", lista: [] }, balance: [] }} />)
    expect(screen.getByText(SIN_MAS_SUGERENCIAS)).toBeInTheDocument()
    expect(screen.queryByRole("list", { name: "Balance del mes" })).toBeNull()
  })
})

describe("IslaDeSugerencias", () => {
  it("shows one calm line and logs the error when the panel fails", () => {
    const falla = new Error("No pude leer los pares de temas")
    const registro = vi.spyOn(console, "error").mockImplementation(() => {})
    function PanelQueFalla(): never {
      throw falla
    }
    render(
      <IslaDeSugerencias>
        <PanelQueFalla />
      </IslaDeSugerencias>,
    )
    expect(screen.getByText(SIN_SUGERENCIAS)).toBeInTheDocument()
    expect(registro).toHaveBeenCalledWith("Las sugerencias del Taller no pudieron cargar", falla)
    registro.mockRestore()
  })
})
