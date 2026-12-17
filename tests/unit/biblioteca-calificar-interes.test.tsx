import { act, fireEvent, render, screen, within } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"
import type { Resultado } from "@/lib/acciones/resultado"

const { calificar, push } = vi.hoisted(() => ({
  calificar: vi.fn(async (_: unknown): Promise<Resultado> => ({ ok: true })),
  push: vi.fn(),
}))
vi.mock("@/app/(app)/biblioteca/acciones", () => ({ calificarTemaAccion: calificar }))
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh: vi.fn(), replace: vi.fn() }) }))

import { CalificarInteres } from "@/app/(app)/biblioteca/temas/calificar-interes"
import { ERROR_GENERICO, ERROR_SESION_VENCIDA } from "@/lib/acciones/resultado"
import { NO_PUDE_GUARDAR_LA_CALIFICACION, QUITASTE_TU_CALIFICACION, TEMA_NO_DISPONIBLE } from "@/lib/dominio/interes"
import type { Adivinanza } from "@/lib/dominio/interes-adivinado"

const TEMA = "22222222-2222-4333-8444-555555555555"
const grupo = () => screen.getByRole("group", { name: "Interés en LinkedIn" })
const boton = (nombre: string) => within(grupo()).getByRole("button", { name: nombre })
const tocar = async (nombre: string) => {
  await act(async () => {
    fireEvent.click(boton(nombre))
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  calificar.mockResolvedValue({ ok: true })
})

describe("CalificarInteres", () => {
  it("shows three buttons in a labelled group with the current level pressed and its date", () => {
    render(
      <CalificarInteres
        temaId={TEMA}
        red="linkedin"
        calificacion={{ nivel: "medio", creadaEn: "2026-12-16T15:00:00Z" }}
        conFecha
      />,
    )
    expect(
      within(grupo())
        .getAllByRole("button")
        .map((b) => b.textContent),
    ).toEqual(["Alto", "Medio", "Bajo"])
    expect(boton("Medio")).toHaveAttribute("aria-pressed", "true")
    expect(boton("Alto")).toHaveAttribute("aria-pressed", "false")
    expect(screen.getByText("Lo calificaste el 16-12")).toBeInTheDocument()
  })

  it("marks the level at once, before the server answers, and announces it", async () => {
    let responder: (r: Resultado) => void = () => undefined
    calificar.mockImplementationOnce(
      () =>
        new Promise((r) => {
          responder = r
        }),
    )
    render(<CalificarInteres temaId={TEMA} red="linkedin" calificacion={null} conFecha />)
    expect(screen.getByText("Sin calificar")).toBeInTheDocument()
    await tocar("Alto")
    expect(boton("Alto")).toHaveAttribute("aria-pressed", "true")
    expect(screen.getByText("Interés en LinkedIn: alto")).toBeInTheDocument()
    expect(calificar).toHaveBeenCalledWith({ temaId: TEMA, red: "linkedin", nivel: "alto" })
    await act(async () => responder({ ok: true }))
    expect(boton("Alto")).toHaveAttribute("aria-pressed", "true")
  })

  it("goes back and says it could not save when the server refuses", async () => {
    calificar.mockResolvedValueOnce({ ok: false, error: ERROR_GENERICO })
    render(
      <CalificarInteres
        temaId={TEMA}
        red="linkedin"
        calificacion={{ nivel: "bajo", creadaEn: "2026-12-16T15:00:00Z" }}
      />,
    )
    await tocar("Alto")
    expect(boton("Bajo")).toHaveAttribute("aria-pressed", "true")
    expect(boton("Alto")).toHaveAttribute("aria-pressed", "false")
    expect(await screen.findByText(NO_PUDE_GUARDAR_LA_CALIFICACION)).toBeInTheDocument()
  })

  it("shows its own message, never the server's text, for any other refusal", async () => {
    const DEL_SERVIDOR = "Elige alto, medio, bajo o sin."
    calificar.mockResolvedValueOnce({ ok: false, error: DEL_SERVIDOR })
    render(<CalificarInteres temaId={TEMA} red="linkedin" calificacion={null} />)
    await tocar("Medio")
    expect(await screen.findByText(NO_PUDE_GUARDAR_LA_CALIFICACION)).toBeInTheDocument()
    expect(screen.queryByText(DEL_SERVIDOR)).not.toBeInTheDocument()
    expect(boton("Medio")).toHaveAttribute("aria-pressed", "false")
  })

  it("goes back and says it could not save when the action itself fails, logging the failure", async () => {
    const consola = vi.spyOn(console, "error").mockImplementation(() => undefined)
    const fallo = new Error("sin red")
    calificar.mockRejectedValueOnce(fallo)
    render(
      <CalificarInteres
        temaId={TEMA}
        red="linkedin"
        calificacion={{ nivel: "bajo", creadaEn: "2026-12-16T15:00:00Z" }}
      />,
    )
    await tocar("Alto")
    expect(await screen.findByText(NO_PUDE_GUARDAR_LA_CALIFICACION)).toBeInTheDocument()
    expect(boton("Bajo")).toHaveAttribute("aria-pressed", "true")
    expect(boton("Alto")).toHaveAttribute("aria-pressed", "false")
    expect(consola).toHaveBeenCalledWith("No pude guardar la calificación", fallo)
    expect(screen.queryByRole("button", { name: "Deshacer" })).not.toBeInTheDocument()
    expect(document.activeElement).toBe(document.body)
    consola.mockRestore()
  })

  it("says the topic is gone when it was merged meanwhile", async () => {
    calificar.mockResolvedValueOnce({ ok: false, error: TEMA_NO_DISPONIBLE })
    render(<CalificarInteres temaId={TEMA} red="linkedin" calificacion={null} />)
    await tocar("Medio")
    expect(await screen.findByText(TEMA_NO_DISPONIBLE)).toBeInTheDocument()
    expect(boton("Medio")).toHaveAttribute("aria-pressed", "false")
  })

  it("removes the rating with the marked button, and «Deshacer» writes the level back", async () => {
    render(
      <CalificarInteres
        temaId={TEMA}
        red="linkedin"
        calificacion={{ nivel: "alto", creadaEn: "2026-12-16T15:00:00Z" }}
      />,
    )
    await tocar("Alto")
    expect(calificar).toHaveBeenLastCalledWith({ temaId: TEMA, red: "linkedin", nivel: "sin" })
    expect(boton("Alto")).toHaveAttribute("aria-pressed", "false")
    expect(await screen.findByText(QUITASTE_TU_CALIFICACION)).toBeInTheDocument()
    await vi.waitFor(() => expect(screen.getByRole("button", { name: "Deshacer" })).toHaveFocus())
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Deshacer" }))
    })
    expect(calificar).toHaveBeenLastCalledWith({ temaId: TEMA, red: "linkedin", nivel: "alto" })
    expect(boton("Alto")).toHaveAttribute("aria-pressed", "true")
  })

  it("takes her to sign in when the session ended, with the level back as it was", async () => {
    calificar.mockResolvedValueOnce({ ok: false, error: ERROR_SESION_VENCIDA })
    render(<CalificarInteres temaId={TEMA} red="linkedin" calificacion={null} />)
    await tocar("Bajo")
    expect(push).toHaveBeenCalledWith("/ingreso")
    expect(boton("Bajo")).toHaveAttribute("aria-pressed", "false")
  })
  it("shows the guess under the buttons while she has not rated (3b)", () => {
    render(
      <CalificarInteres
        temaId={TEMA}
        red="linkedin"
        calificacion={null}
        adivinanza={{
          nivel: "alto",
          territorioNuevo: false,
          seguridad: 0.8,
          vecinos: ["Duelo", "Pareja"],
          motivo: "adivinado",
        }}
      />,
    )
    expect(screen.getByText("Probablemente alto · se parece a Duelo y Pareja")).toHaveClass("text-apagado")
    // The group says the guess, so a screen reader hears it next to the three buttons.
    expect(grupo()).toHaveAccessibleDescription("Probablemente alto · se parece a Duelo y Pareja")
    expect(screen.queryByText("Territorio nuevo")).toBeNull()
  })

  it("marks new territory and hides it, with its line, once she rates (3b)", async () => {
    const adivinanza: Adivinanza = {
      nivel: null,
      territorioNuevo: true,
      seguridad: null,
      vecinos: [],
      motivo: "territorio_nuevo",
    }
    render(<CalificarInteres temaId={TEMA} red="linkedin" calificacion={null} adivinanza={adivinanza} />)
    expect(screen.getByText("Territorio nuevo")).toBeInTheDocument()
    expect(screen.getByText("No se parece a nada que hayas calificado en LinkedIn")).toBeInTheDocument()
    expect(grupo()).toHaveAccessibleDescription("No se parece a nada que hayas calificado en LinkedIn")
    await tocar("Alto")
    expect(grupo()).not.toHaveAttribute("aria-describedby")
    expect(screen.queryByText("Territorio nuevo")).toBeNull()
    expect(screen.queryByText("No se parece a nada que hayas calificado en LinkedIn")).toBeNull()
  })

  it("says «Sin adivinar» only where the guess is shown complete (3b)", () => {
    const adivinanza: Adivinanza = {
      nivel: null,
      territorioNuevo: false,
      seguridad: null,
      vecinos: [],
      motivo: "sin_adivinar",
    }
    const { unmount } = render(
      <CalificarInteres temaId={TEMA} red="linkedin" calificacion={null} adivinanza={adivinanza} />,
    )
    expect(screen.queryByText(/Sin adivinar/)).toBeNull()
    expect(grupo()).not.toHaveAttribute("aria-describedby")
    unmount()
    render(
      <CalificarInteres temaId={TEMA} red="linkedin" calificacion={null} adivinanza={adivinanza} adivinanzaCompleta />,
    )
    expect(screen.getByText("Sin adivinar: tus temas parecidos no coinciden")).toBeInTheDocument()
  })

  it("sends the origin it is given, also when the toast's «Deshacer» writes the level back (3b)", async () => {
    render(<CalificarInteres temaId={TEMA} red="linkedin" calificacion={null} origen="preguntas" />)
    await tocar("Bajo")
    expect(calificar).toHaveBeenLastCalledWith({ temaId: TEMA, red: "linkedin", nivel: "bajo", origen: "preguntas" })
    await tocar("Bajo")
    expect(calificar).toHaveBeenLastCalledWith({ temaId: TEMA, red: "linkedin", nivel: "sin", origen: "preguntas" })
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Deshacer" }))
    })
    expect(calificar).toHaveBeenLastCalledWith({ temaId: TEMA, red: "linkedin", nivel: "bajo", origen: "preguntas" })
  })
})
