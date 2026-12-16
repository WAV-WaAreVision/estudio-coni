import { act, fireEvent, render, screen, within } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"
import type { Resultado } from "@/lib/acciones/resultado"

const { calificar, push } = vi.hoisted(() => ({
  calificar: vi.fn(async (_: unknown): Promise<Resultado> => ({ ok: true })),
  push: vi.fn(),
}))
vi.mock("@/app/(app)/biblioteca/acciones", () => ({ calificarTemaAccion: calificar }))
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh: vi.fn(), replace: vi.fn() }) }))

import { AvisosDeInteres } from "@/app/(app)/biblioteca/temas/avisos-de-interes"
import { CalificarInteres } from "@/app/(app)/biblioteca/temas/calificar-interes"
import { ERROR_GENERICO, ERROR_SESION_VENCIDA } from "@/lib/acciones/resultado"
import { ID_DEL_TITULO_DE_LA_LISTA } from "@/lib/dominio/biblioteca/borrado"
import {
  type Calificacion,
  NO_PUDE_GUARDAR_LA_CALIFICACION,
  QUITASTE_TU_CALIFICACION,
  TEMA_NO_DISPONIBLE,
} from "@/lib/dominio/interes"
import type { Red } from "@/lib/dominio/pilares"

const A = "22222222-2222-4333-8444-555555555555"
const B = "33333333-2222-4333-8444-555555555555"
const ALTO: Calificacion = { nivel: "alto", creadaEn: "2026-12-16T15:00:00Z" }
const MEDIO: Calificacion = { nivel: "medio", creadaEn: "2026-12-16T15:00:00Z" }

interface Control {
  temaId: string
  red: Red
  calificacion: Calificacion | null
}
/** The Temas list: one host around its heading and the controls of the rows that are on screen. */
const Lista = ({ controles }: { controles: Control[] }) => (
  <AvisosDeInteres>
    <h1 id={ID_DEL_TITULO_DE_LA_LISTA} tabIndex={-1}>
      Biblioteca
    </h1>
    {controles.map((control) => (
      <CalificarInteres key={`${control.temaId}:${control.red}`} {...control} />
    ))}
  </AvisosDeInteres>
)
const tocarEn = async (etiqueta: string, nivel: string, indice = 0) => {
  const grupo = screen.getAllByRole("group", { name: etiqueta })[indice]
  await act(async () => {
    fireEvent.click(within(grupo).getByRole("button", { name: nivel }))
  })
}
const deshacer = async () => {
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Deshacer" }))
  })
}

const titulo = () => screen.getByRole("heading", { level: 1, name: "Biblioteca" })

beforeEach(() => {
  vi.clearAllMocks()
  vi.useRealTimers()
  calificar.mockResolvedValue({ ok: true })
})

describe("AvisosDeInteres", () => {
  it("keeps the undo toast when the row leaves the list, and «Deshacer» writes the level back", async () => {
    const { rerender } = render(<Lista controles={[{ temaId: A, red: "linkedin", calificacion: ALTO }]} />)
    await tocarEn("Interés en LinkedIn", "Alto")
    expect(calificar).toHaveBeenLastCalledWith({ temaId: A, red: "linkedin", nivel: "sin" })
    // The «Alto» filter is on: the refresh after saving drops the row.
    rerender(<Lista controles={[]} />)
    expect(await screen.findByText(QUITASTE_TU_CALIFICACION)).toBeInTheDocument()
    await vi.waitFor(() => expect(screen.getByRole("button", { name: "Deshacer" })).toHaveFocus())
    await deshacer()
    expect(calificar).toHaveBeenLastCalledWith({ temaId: A, red: "linkedin", nivel: "alto" })
    expect(screen.queryByText(QUITASTE_TU_CALIFICACION)).not.toBeInTheDocument()
    expect(screen.getByText("Interés en LinkedIn: alto")).toBeInTheDocument()
  })

  it("writes the topic and network it captured, even after she opened another topic or switched network", async () => {
    // No key here: the same control gets the other topic's props, as a soft navigation would without one.
    const { rerender } = render(
      <AvisosDeInteres>
        <CalificarInteres temaId={A} red="linkedin" calificacion={ALTO} />
      </AvisosDeInteres>,
    )
    await tocarEn("Interés en LinkedIn", "Alto")
    rerender(
      <AvisosDeInteres>
        <CalificarInteres temaId={B} red="instagram" calificacion={MEDIO} />
      </AvisosDeInteres>,
    )
    await deshacer()
    expect(calificar).toHaveBeenLastCalledWith({ temaId: A, red: "linkedin", nivel: "alto" })
    const grupo = screen.getByRole("group", { name: "Interés en Instagram" })
    expect(within(grupo).getByRole("button", { name: "Medio" })).toHaveAttribute("aria-pressed", "true")
  })

  it("shows one toast at a time: the newest removal is the one «Deshacer» brings back", async () => {
    render(
      <Lista
        controles={[
          { temaId: A, red: "linkedin", calificacion: ALTO },
          { temaId: B, red: "linkedin", calificacion: MEDIO },
        ]}
      />,
    )
    await tocarEn("Interés en LinkedIn", "Alto", 0)
    await tocarEn("Interés en LinkedIn", "Medio", 1)
    expect(await screen.findAllByText(QUITASTE_TU_CALIFICACION)).toHaveLength(1)
    expect(screen.getAllByRole("status")).toHaveLength(1)
    await deshacer()
    expect(calificar).toHaveBeenLastCalledWith({ temaId: B, red: "linkedin", nivel: "medio" })
  })

  it("closes the undo of a topic she rates again in that network", async () => {
    render(<Lista controles={[{ temaId: A, red: "linkedin", calificacion: ALTO }]} />)
    await tocarEn("Interés en LinkedIn", "Alto")
    expect(await screen.findByText(QUITASTE_TU_CALIFICACION)).toBeInTheDocument()
    await tocarEn("Interés en LinkedIn", "Bajo")
    expect(screen.queryByText(QUITASTE_TU_CALIFICACION)).not.toBeInTheDocument()
  })

  it("says it could not save when the undo fails, and keeps «Deshacer» focused to try again", async () => {
    const { rerender } = render(<Lista controles={[{ temaId: A, red: "linkedin", calificacion: ALTO }]} />)
    await tocarEn("Interés en LinkedIn", "Alto")
    rerender(<Lista controles={[]} />)
    calificar.mockResolvedValueOnce({ ok: false, error: ERROR_GENERICO })
    await deshacer()
    expect(screen.getByText(NO_PUDE_GUARDAR_LA_CALIFICACION)).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Deshacer" })).toHaveFocus()
    await deshacer()
    expect(calificar).toHaveBeenLastCalledWith({ temaId: A, red: "linkedin", nivel: "alto" })
    expect(screen.queryByText(NO_PUDE_GUARDAR_LA_CALIFICACION)).not.toBeInTheDocument()
  })

  it("logs a rejected undo and says it could not save", async () => {
    const consola = vi.spyOn(console, "error").mockImplementation(() => undefined)
    const fallo = new Error("sin red")
    render(<Lista controles={[{ temaId: A, red: "linkedin", calificacion: ALTO }]} />)
    await tocarEn("Interés en LinkedIn", "Alto")
    calificar.mockRejectedValueOnce(fallo)
    await deshacer()
    expect(screen.getByText(NO_PUDE_GUARDAR_LA_CALIFICACION)).toBeInTheDocument()
    expect(consola).toHaveBeenCalledWith("No pude deshacer la calificación", fallo)
    consola.mockRestore()
  })

  it("says the topic is gone, with nothing left to undo", async () => {
    render(<Lista controles={[{ temaId: A, red: "linkedin", calificacion: ALTO }]} />)
    await tocarEn("Interés en LinkedIn", "Alto")
    calificar.mockResolvedValueOnce({ ok: false, error: TEMA_NO_DISPONIBLE })
    await deshacer()
    expect(screen.getByText(TEMA_NO_DISPONIBLE)).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Deshacer" })).not.toBeInTheDocument()
  })

  it("takes her to sign in when the session ended during the undo", async () => {
    render(<Lista controles={[{ temaId: A, red: "linkedin", calificacion: ALTO }]} />)
    await tocarEn("Interés en LinkedIn", "Alto")
    calificar.mockResolvedValueOnce({ ok: false, error: ERROR_SESION_VENCIDA })
    await deshacer()
    expect(push).toHaveBeenCalledWith("/ingreso")
    expect(screen.queryByRole("status")).not.toBeInTheDocument()
  })

  it("shows a row's save failure in the same single toast", async () => {
    calificar.mockResolvedValueOnce({ ok: false, error: ERROR_GENERICO })
    render(<Lista controles={[{ temaId: A, red: "linkedin", calificacion: null }]} />)
    await tocarEn("Interés en LinkedIn", "Medio")
    expect(await screen.findByText(NO_PUDE_GUARDAR_LA_CALIFICACION)).toBeInTheDocument()
    expect(screen.getAllByRole("status")).toHaveLength(1)
  })

  describe("where her focus goes when «Deshacer» leaves", () => {
    it("goes to the list's heading after the undo worked", async () => {
      const { rerender } = render(<Lista controles={[{ temaId: A, red: "linkedin", calificacion: ALTO }]} />)
      await tocarEn("Interés en LinkedIn", "Alto")
      rerender(<Lista controles={[]} />)
      await vi.waitFor(() => expect(screen.getByRole("button", { name: "Deshacer" })).toHaveFocus())
      await deshacer()
      expect(screen.queryByRole("button", { name: "Deshacer" })).not.toBeInTheDocument()
      expect(titulo()).toHaveFocus()
    })

    it("goes to the list's heading when the toast runs out", async () => {
      // Fake from the start: the toast sets its 8 s timer when it mounts. Time still runs for the awaits.
      vi.useFakeTimers({ shouldAdvanceTime: true })
      render(<Lista controles={[{ temaId: A, red: "linkedin", calificacion: ALTO }]} />)
      await tocarEn("Interés en LinkedIn", "Alto")
      await vi.waitFor(() => expect(screen.getByRole("button", { name: "Deshacer" })).toHaveFocus())
      act(() => {
        vi.advanceTimersByTime(8000)
      })
      expect(screen.queryByText(QUITASTE_TU_CALIFICACION)).not.toBeInTheDocument()
      expect(titulo()).toHaveFocus()
    })

    it("goes to the list's heading when the topic is gone", async () => {
      render(<Lista controles={[{ temaId: A, red: "linkedin", calificacion: ALTO }]} />)
      await tocarEn("Interés en LinkedIn", "Alto")
      await vi.waitFor(() => expect(screen.getByRole("button", { name: "Deshacer" })).toHaveFocus())
      calificar.mockResolvedValueOnce({ ok: false, error: TEMA_NO_DISPONIBLE })
      await deshacer()
      expect(titulo()).toHaveFocus()
    })

    it("stays where she put it meanwhile", async () => {
      render(<Lista controles={[{ temaId: B, red: "linkedin", calificacion: MEDIO }]} />)
      await tocarEn("Interés en LinkedIn", "Medio")
      let responder: (r: Resultado) => void = () => undefined
      calificar.mockImplementationOnce(
        () =>
          new Promise((r) => {
            responder = r
          }),
      )
      await deshacer()
      const bajo = within(screen.getByRole("group", { name: "Interés en LinkedIn" })).getByRole("button", {
        name: "Bajo",
      })
      bajo.focus()
      await act(async () => responder({ ok: true }))
      expect(bajo).toHaveFocus()
    })
  })

  it("announces a rating and hands the focus to the heading when the filter takes its row away", async () => {
    const { rerender } = render(<Lista controles={[{ temaId: A, red: "linkedin", calificacion: null }]} />)
    const alto = within(screen.getByRole("group", { name: "Interés en LinkedIn" })).getByRole("button", {
      name: "Alto",
    })
    alto.focus()
    await tocarEn("Interés en LinkedIn", "Alto")
    // «Sin calificar» is on: the refresh after saving drops the row she was on.
    rerender(<Lista controles={[]} />)
    expect(screen.getAllByText("Interés en LinkedIn: alto")).toHaveLength(1)
    await vi.waitFor(() => expect(titulo()).toHaveFocus())
  })

  it("announces each tap once, also the same words for another topic", async () => {
    render(
      <Lista
        controles={[
          { temaId: A, red: "linkedin", calificacion: null },
          { temaId: B, red: "linkedin", calificacion: null },
        ]}
      />,
    )
    await tocarEn("Interés en LinkedIn", "Alto", 0)
    const antes = screen.getByText("Interés en LinkedIn: alto")
    const region = antes.closest("[aria-live]")
    expect(region).toHaveAttribute("aria-live", "polite")
    expect(region).toHaveAttribute("aria-atomic", "true")
    await tocarEn("Interés en LinkedIn", "Alto", 1)
    const despues = screen.getByText("Interés en LinkedIn: alto")
    // Atomic, with a new node for the same words: the region is read whole again, not left silent.
    expect(despues).not.toBe(antes)
    expect(antes).not.toBeInTheDocument()
    expect(despues.closest("[aria-live]")).toBe(region)
  })

  it("never hands the focus to another list's heading once it left the Temas list", async () => {
    const otraLista = document.createElement("h1")
    otraLista.id = ID_DEL_TITULO_DE_LA_LISTA
    otraLista.tabIndex = -1
    const { unmount } = render(<Lista controles={[{ temaId: A, red: "linkedin", calificacion: null }]} />)
    within(screen.getByRole("group", { name: "Interés en LinkedIn" }))
      .getByRole("button", { name: "Alto" })
      .focus()
    unmount()
    // Another Biblioteca list, with a heading of the same id, takes the screen.
    document.body.append(otraLista)
    await new Promise((listo) => setTimeout(listo, 10))
    expect(otraLista).not.toHaveFocus()
    otraLista.remove()
  })
})
