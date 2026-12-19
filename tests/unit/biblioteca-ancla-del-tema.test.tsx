import { act, fireEvent, render, screen } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"
import type { Resultado } from "@/lib/acciones/resultado"

const { anclar, soltar } = vi.hoisted(() => ({
  anclar: vi.fn(async (_: unknown): Promise<Resultado> => ({ ok: true })),
  soltar: vi.fn(async (_: unknown): Promise<Resultado> => ({ ok: true })),
}))
vi.mock("@/app/(app)/biblioteca/acciones", () => ({ anclarTemaAccion: anclar, soltarTemaAccion: soltar }))
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }) }))

import { AnclaDelTema } from "@/app/(app)/biblioteca/temas/ancla-del-tema"
import { MarcaDePeso } from "@/app/(app)/biblioteca/temas/marca-de-peso"
import type { Peso } from "@/lib/dominio/interes-con-peso"

const ID = "00000000-0000-4000-8000-000000000001"
const AHORA = Date.parse("2026-12-19T12:00:00Z")
const peso = (p: Partial<Peso> = {}): Peso => ({
  nivel: "alto",
  peso: 1,
  valor: 1,
  anclado: false,
  renovadoEn: new Date(AHORA - 125 * 86_400_000).toISOString(),
  seApaga: false,
  ...p,
})
const props = { temaId: ID, red: "linkedin" as const, anclasEnRed: 0, ahora: AHORA }

beforeEach(() => vi.clearAllMocks())

describe("AnclaDelTema", () => {
  it("draws nothing for a topic not rated in that network", () => {
    const { container } = render(<AnclaDelTema {...props} peso={null} />)
    expect(container).toBeEmptyDOMElement()
  })

  it("anchors a rated topic", async () => {
    render(<AnclaDelTema {...props} peso={peso()} />)
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Anclar en LinkedIn" }))
    })
    expect(anclar).toHaveBeenCalledWith({ temaId: ID, red: "linkedin" })
  })

  it("shows «Anclado» and releases", async () => {
    render(<AnclaDelTema {...props} peso={peso({ anclado: true })} />)
    expect(screen.getByText("Anclado")).toBeInTheDocument()
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Soltar en LinkedIn" }))
    })
    expect(soltar).toHaveBeenCalledWith({ temaId: ID, red: "linkedin" })
  })

  it("says the limit instead of «Anclar» at 10 anchors", () => {
    render(<AnclaDelTema {...props} anclasEnRed={10} peso={peso()} />)
    expect(
      screen.getByText("Ya tienes 10 temas anclados en LinkedIn. Suelta uno para anclar otro."),
    ).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: /Anclar/ })).toBeNull()
  })

  it("says a fading «alto» is fading, with the months", () => {
    render(<AnclaDelTema {...props} peso={peso({ seApaga: true, peso: 0.38 })} />)
    expect(screen.getByText("Se está apagando: lo calificaste hace 4 meses")).toBeInTheDocument()
  })

  it("says a refusal in her words", async () => {
    anclar.mockResolvedValueOnce({ ok: false, error: "Califica el tema antes de anclarlo." })
    render(<AnclaDelTema {...props} peso={peso()} />)
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Anclar en LinkedIn" }))
    })
    expect(await screen.findByText("Califica el tema antes de anclarlo.")).toBeInTheDocument()
  })

  it("keeps her focus on the same button when anchoring turns «Anclar» into «Soltar»", () => {
    const { rerender } = render(<AnclaDelTema {...props} peso={peso()} />)
    screen.getByRole("button", { name: "Anclar en LinkedIn" }).focus()
    rerender(<AnclaDelTema {...props} anclasEnRed={1} peso={peso({ anclado: true })} />)
    expect(screen.getByRole("button", { name: "Soltar en LinkedIn" })).toHaveFocus()
    expect(screen.getByText("Anclado")).toBeInTheDocument()
  })

  it("keeps «Soltar» for an anchored topic at the limit", () => {
    render(<AnclaDelTema {...props} anclasEnRed={12} peso={peso({ anclado: true })} />)
    expect(screen.getByRole("button", { name: "Soltar en LinkedIn" })).toBeInTheDocument()
    expect(screen.queryByText(/Ya tienes 10 temas anclados/)).toBeNull()
  })

  it("ignores a second tap while the first is on its way", async () => {
    let soltar: (r: Resultado) => void = () => undefined
    anclar.mockImplementationOnce(
      () =>
        new Promise<Resultado>((r) => {
          soltar = r
        }),
    )
    render(<AnclaDelTema {...props} peso={peso()} />)
    const boton = screen.getByRole("button", { name: "Anclar en LinkedIn" })
    await act(async () => {
      fireEvent.click(boton)
    })
    await act(async () => {
      fireEvent.click(boton)
    })
    expect(anclar).toHaveBeenCalledTimes(1)
    await act(async () => soltar({ ok: true }))
  })
})

describe("AnclaDelTema's toast", () => {
  it("closes 8 s after it shows even when the page draws again meanwhile", async () => {
    vi.useFakeTimers()
    try {
      anclar.mockResolvedValueOnce({ ok: false, error: "Califica el tema antes de anclarlo." })
      const { rerender } = render(<AnclaDelTema {...props} peso={peso()} />)
      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: "Anclar en LinkedIn" }))
      })
      expect(screen.getByText("Califica el tema antes de anclarlo.")).toBeInTheDocument()
      await act(async () => {
        vi.advanceTimersByTime(5_000)
      })
      rerender(<AnclaDelTema {...props} ahora={AHORA + 1} peso={peso()} />)
      await act(async () => {
        vi.advanceTimersByTime(4_000)
      })
      expect(screen.queryByText("Califica el tema antes de anclarlo.")).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })
})

describe("MarcaDePeso", () => {
  it("shows «Anclado», «Se apaga» or nothing", () => {
    const { rerender, container } = render(<MarcaDePeso peso={peso({ anclado: true })} />)
    expect(screen.getByText("Anclado")).toBeInTheDocument()
    rerender(<MarcaDePeso peso={peso({ seApaga: true })} />)
    expect(screen.getByText("Se apaga")).toBeInTheDocument()
    rerender(<MarcaDePeso peso={null} />)
    expect(container).toBeEmptyDOMElement()
  })
})
