import { act, fireEvent, render, screen } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"
import type { Resultado } from "@/lib/acciones/resultado"

const { calificar } = vi.hoisted(() => ({
  calificar: vi.fn(async (_: unknown): Promise<Resultado> => ({ ok: true })),
}))
vi.mock("@/app/(app)/biblioteca/acciones", () => ({ calificarTemaAccion: calificar }))
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }) }))

import { TarjetaDePregunta } from "@/app/(app)/biblioteca/temas/preguntas/tarjeta-de-pregunta"
import type { PreguntaDeInteres } from "@/lib/dominio/biblioteca/preguntas-de-interes"

const pregunta: PreguntaDeInteres = {
  posicion: 1,
  temaId: "00000000-0000-4000-8000-000000000001",
  red: "linkedin",
  tipo: "adivinanza",
  estado: "pendiente",
  nombre: "Duelo",
  adivinanza: { nivel: "alto", territorioNuevo: false, seguridad: 0.7, vecinos: ["Pareja"], motivo: "adivinado" },
  renovadoEn: null,
}

beforeEach(() => {
  vi.clearAllMocks()
  calificar.mockResolvedValue({ ok: true })
})

describe("TarjetaDePregunta", () => {
  it("asks, shows the guess and answers with origen preguntas", async () => {
    render(<TarjetaDePregunta pregunta={pregunta} />)
    expect(screen.getByRole("heading", { name: "¿Te interesa Duelo en LinkedIn?" })).toBeInTheDocument()
    expect(screen.getByText("Probablemente alto · se parece a Pareja")).toBeInTheDocument()
    expect(screen.getByRole("group", { name: "Interés en LinkedIn: Duelo" })).toBeInTheDocument()
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Medio" }))
    })
    expect(calificar).toHaveBeenCalledWith({
      temaId: pregunta.temaId,
      red: "linkedin",
      nivel: "medio",
      origen: "preguntas",
    })
  })

  it("asks a new-territory topic with its mark and line", () => {
    render(
      <TarjetaDePregunta
        pregunta={{
          ...pregunta,
          adivinanza: { nivel: null, territorioNuevo: true, seguridad: null, vecinos: [], motivo: "territorio_nuevo" },
        }}
      />,
    )
    expect(screen.getByText("Territorio nuevo")).toBeInTheDocument()
    expect(screen.getByText("No se parece a nada que hayas calificado en LinkedIn")).toBeInTheDocument()
  })

  it("gives a sin_adivinar question its reason in full", () => {
    render(
      <TarjetaDePregunta
        pregunta={{
          ...pregunta,
          adivinanza: { nivel: null, territorioNuevo: false, seguridad: 0.3, vecinos: [], motivo: "sin_adivinar" },
        }}
      />,
    )
    expect(screen.getByText("Sin adivinar: tus temas parecidos no coinciden")).toBeInTheDocument()
  })

  it("forgets the answer after 10 seconds, so a later visit never takes the focus", async () => {
    vi.useFakeTimers({ toFake: ["Date"] })
    try {
      const { rerender } = render(<TarjetaDePregunta key="1-pendiente" pregunta={pregunta} />)
      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: "Alto" }))
      })
      vi.setSystemTime(Date.now() + 9_000)
      rerender(<TarjetaDePregunta key="1-respondida" pregunta={{ ...pregunta, estado: "respondida" }} />)
      expect(screen.getByText("Respondida")).toHaveFocus()
    } finally {
      vi.useRealTimers()
    }
  })

  it.each([
    ["respondida", "Respondida"],
    ["calificada", "Ya la calificaste"],
    ["no_esta", "Ya no está"],
  ] as const)("shows a %s card's state without buttons or guess", (estado, texto) => {
    render(<TarjetaDePregunta pregunta={{ ...pregunta, estado }} />)
    expect(screen.getByRole("heading", { name: "¿Te interesa Duelo en LinkedIn?" })).toBeInTheDocument()
    expect(screen.getByText(texto)).toBeInTheDocument()
    expect(screen.queryByRole("button")).not.toBeInTheDocument()
    expect(screen.queryByText("Probablemente alto · se parece a Pareja")).not.toBeInTheDocument()
  })

  it("gives the focus to the state line of the card she just answered when it comes back done", async () => {
    const { rerender } = render(<TarjetaDePregunta key="1-pendiente" pregunta={pregunta} />)
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Alto" }))
    })
    rerender(<TarjetaDePregunta key="1-respondida" pregunta={{ ...pregunta, estado: "respondida" }} />)
    expect(screen.getByText("Respondida")).toHaveFocus()
  })

  it("leaves the focus alone on a card that was already done", () => {
    render(<TarjetaDePregunta pregunta={{ ...pregunta, estado: "respondida" }} />)
    expect(screen.getByText("Respondida")).not.toHaveFocus()
  })
})
