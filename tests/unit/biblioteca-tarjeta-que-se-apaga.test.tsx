import { act, fireEvent, render, screen } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"
import type { Resultado } from "@/lib/acciones/resultado"

const { calificar, confirmar, anclar } = vi.hoisted(() => ({
  calificar: vi.fn(async (_: unknown): Promise<Resultado> => ({ ok: true })),
  confirmar: vi.fn(async (_: unknown): Promise<Resultado> => ({ ok: true })),
  anclar: vi.fn(async (_: unknown): Promise<Resultado> => ({ ok: true })),
}))
vi.mock("@/app/(app)/biblioteca/acciones", () => ({
  calificarTemaAccion: calificar,
  confirmarInteresAccion: confirmar,
  anclarTemaAccion: anclar,
}))
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }) }))

import { TarjetaQueSeApaga } from "@/app/(app)/biblioteca/temas/preguntas/tarjeta-que-se-apaga"
import type { PreguntaDeInteres } from "@/lib/dominio/biblioteca/preguntas-de-interes"

const AHORA = Date.parse("2026-12-19T12:00:00Z")
const pregunta: PreguntaDeInteres = {
  posicion: 1,
  temaId: "00000000-0000-4000-8000-000000000001",
  red: "linkedin",
  tipo: "se_apaga",
  estado: "pendiente",
  nombre: "Duelo",
  adivinanza: null,
  renovadoEn: new Date(AHORA - 125 * 86_400_000).toISOString(),
}
const tema = { temaId: pregunta.temaId, red: "linkedin" }

beforeEach(() => vi.clearAllMocks())

describe("TarjetaQueSeApaga", () => {
  it("asks, says how long ago, and confirms", async () => {
    render(<TarjetaQueSeApaga pregunta={pregunta} ahora={AHORA} />)
    expect(screen.getByRole("heading", { name: "¿Te sigue interesando Duelo en LinkedIn?" })).toBeInTheDocument()
    expect(screen.getByText("Lo calificaste alto hace 4 meses.")).toBeInTheDocument()
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Sí, me sigue interesando" }))
    })
    expect(confirmar).toHaveBeenCalledWith(tema)
  })

  it.each([
    ["Ya no tanto", "medio"],
    ["Ya no", "bajo"],
  ])("«%s» rates %s with origen preguntas", async (boton, nivel) => {
    render(<TarjetaQueSeApaga pregunta={pregunta} ahora={AHORA} />)
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: boton }))
    })
    expect(calificar).toHaveBeenCalledWith({ ...tema, nivel, origen: "preguntas" })
  })

  it("anchors from the card", async () => {
    render(<TarjetaQueSeApaga pregunta={pregunta} ahora={AHORA} />)
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Anclar en LinkedIn" }))
    })
    expect(anclar).toHaveBeenCalledWith(tema)
  })

  it.each([
    ["respondida", "Respondida"],
    ["anclada", "Anclado"],
    ["calificada", "Ya la calificaste"],
    ["no_esta", "Ya no está"],
  ] as const)("a %s card says «%s» and has no buttons", (estado, texto) => {
    render(<TarjetaQueSeApaga pregunta={{ ...pregunta, estado }} ahora={AHORA} />)
    expect(screen.getByText(texto)).toBeInTheDocument()
    expect(screen.queryByRole("button")).toBeNull()
  })

  it("says a refusal in her words and keeps the buttons", async () => {
    confirmar.mockResolvedValueOnce({ ok: false, error: "Ese tema ya no está en alto. Recarga la página." })
    render(<TarjetaQueSeApaga pregunta={pregunta} ahora={AHORA} />)
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Sí, me sigue interesando" }))
    })
    expect(await screen.findByText("Ese tema ya no está en alto. Recarga la página.")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Ya no" })).toBeInTheDocument()
  })

  it.each([
    ["Sí, me sigue interesando", "respondida", "Respondida"],
    ["Anclar en LinkedIn", "anclada", "Anclado"],
  ] as const)("after «%s» the card that comes back %s takes the focus on «%s»", async (boton, estado, texto) => {
    const { rerender } = render(<TarjetaQueSeApaga key="1-pendiente" pregunta={pregunta} ahora={AHORA} />)
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: boton }))
    })
    rerender(<TarjetaQueSeApaga key={`1-${estado}`} pregunta={{ ...pregunta, estado }} ahora={AHORA} />)
    expect(screen.getByText(texto)).toHaveFocus()
  })

  it("never says how long ago on an answered card", () => {
    render(<TarjetaQueSeApaga pregunta={{ ...pregunta, estado: "respondida" }} ahora={AHORA} />)
    expect(screen.queryByText(/hace \d+ mes/)).toBeNull()
    expect(screen.getByText("Respondida")).not.toHaveFocus()
  })

  it("closes a refusal's toast 8 s after it shows even when the page draws again meanwhile", async () => {
    vi.useFakeTimers()
    try {
      confirmar.mockResolvedValueOnce({ ok: false, error: "Ese tema ya no está en alto. Recarga la página." })
      const { rerender } = render(<TarjetaQueSeApaga pregunta={pregunta} ahora={AHORA} />)
      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: "Sí, me sigue interesando" }))
      })
      expect(screen.getByText("Ese tema ya no está en alto. Recarga la página.")).toBeInTheDocument()
      await act(async () => {
        vi.advanceTimersByTime(5_000)
      })
      rerender(<TarjetaQueSeApaga pregunta={pregunta} ahora={AHORA + 1} />)
      await act(async () => {
        vi.advanceTimersByTime(4_000)
      })
      expect(screen.queryByText("Ese tema ya no está en alto. Recarga la página.")).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })

  it("says the limit instead of «Anclar» when the network has 10 anchors or more, and still asks", () => {
    render(<TarjetaQueSeApaga pregunta={pregunta} ahora={AHORA} anclasEnRed={10} />)
    expect(
      screen.getByText("Ya tienes 10 temas anclados en LinkedIn. Suelta uno para anclar otro."),
    ).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: /Anclar/ })).toBeNull()
    expect(screen.getByRole("button", { name: "Sí, me sigue interesando" })).toBeInTheDocument()
  })

  it("ignores a second tap while the first answer is on its way", async () => {
    let terminar: (r: Resultado) => void = () => undefined
    confirmar.mockImplementationOnce(
      () =>
        new Promise<Resultado>((r) => {
          terminar = r
        }),
    )
    render(<TarjetaQueSeApaga pregunta={pregunta} ahora={AHORA} />)
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Sí, me sigue interesando" }))
    })
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Ya no" }))
    })
    expect(confirmar).toHaveBeenCalledTimes(1)
    expect(calificar).not.toHaveBeenCalled()
    await act(async () => terminar({ ok: true }))
  })
})
