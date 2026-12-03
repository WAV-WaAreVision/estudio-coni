import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"

type Respuesta = { ok: true } | { ok: false; error: string }

const { acciones } = vi.hoisted(() => ({
  acciones: {
    cambiarListaAccion: vi.fn(async (..._: unknown[]): Promise<Respuesta> => ({ ok: true })),
    descartarBorradorAccion: vi.fn(async (..._: unknown[]): Promise<Respuesta> => ({ ok: true })),
    publicarListaAccion: vi.fn(async (..._: unknown[]): Promise<Respuesta> => ({ ok: true })),
    volverAVersionAccion: vi.fn(async (..._: unknown[]): Promise<Respuesta> => ({ ok: true })),
    asignarOtrosAccion: vi.fn(async (..._: unknown[]): Promise<Respuesta> => ({ ok: true })),
    confirmarOtrosAccion: vi.fn(async (..._: unknown[]): Promise<Respuesta> => ({ ok: true })),
  },
}))
vi.mock("@/app/(app)/ajustes/listas/acciones", () => acciones)
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }) }))

import { BannerDeBorrador } from "@/app/(app)/ajustes/listas/[clave]/banner-de-borrador"
import { TEXTOS_DE_LISTAS } from "@/lib/dominio/listas"

const LINEAS = ["Agrega «Pregunta».", "Retira «Mito». Ninguna etiqueta lo usa."]

beforeEach(() => {
  for (const accion of Object.values(acciones)) accion.mockClear()
})

const banner = () => screen.getByRole("region", { name: TEXTOS_DE_LISTAS.sinPublicar })

describe("BannerDeBorrador", () => {
  it("lists the changes and publishes the draft it shows, only with a motivo and after its confirmation", async () => {
    render(<BannerDeBorrador clave="gancho" revision={2} lineas={LINEAS} motivoInicial="" />)
    expect(
      within(banner())
        .getAllByRole("listitem")
        .map((li) => li.textContent),
    ).toEqual(LINEAS)
    fireEvent.click(within(banner()).getByRole("button", { name: TEXTOS_DE_LISTAS.publicar }))
    expect(within(banner()).getByText(TEXTOS_DE_LISTAS.faltaMotivo)).toBeVisible()
    fireEvent.change(within(banner()).getByLabelText(TEXTOS_DE_LISTAS.motivo), { target: { value: "Ordenar" } })
    fireEvent.click(within(banner()).getByRole("button", { name: TEXTOS_DE_LISTAS.publicar }))
    expect(within(banner()).getByText(TEXTOS_DE_LISTAS.preguntaPublicar)).toBeVisible()
    expect(acciones.publicarListaAccion).not.toHaveBeenCalled()
    fireEvent.click(within(banner()).getByRole("button", { name: TEXTOS_DE_LISTAS.publicar }))
    await waitFor(() =>
      expect(acciones.publicarListaAccion).toHaveBeenCalledWith({ clave: "gancho", motivo: "Ordenar", revision: 2 }),
    )
  })

  it("discards the draft after its confirmation", async () => {
    render(<BannerDeBorrador clave="emocion" revision={1} lineas={LINEAS} motivoInicial="WAV lo preparó" />)
    expect(within(banner()).getByLabelText(TEXTOS_DE_LISTAS.motivo)).toHaveValue("WAV lo preparó")
    fireEvent.click(within(banner()).getByRole("button", { name: TEXTOS_DE_LISTAS.descartar }))
    expect(within(banner()).getByText(TEXTOS_DE_LISTAS.preguntaDescartar)).toBeVisible()
    fireEvent.click(within(banner()).getByRole("button", { name: TEXTOS_DE_LISTAS.descartar }))
    await waitFor(() =>
      expect(acciones.descartarBorradorAccion).toHaveBeenCalledWith({ clave: "emocion", revision: 1 }),
    )
  })

  it("says a refused publication in her words and keeps the motivo", async () => {
    acciones.publicarListaAccion.mockResolvedValueOnce({ ok: false, error: "La lista cambió mientras la editabas." })
    render(<BannerDeBorrador clave="gancho" revision={2} lineas={LINEAS} motivoInicial="Ordenar" />)
    fireEvent.click(within(banner()).getByRole("button", { name: TEXTOS_DE_LISTAS.publicar }))
    fireEvent.click(within(banner()).getByRole("button", { name: TEXTOS_DE_LISTAS.publicar }))
    expect(await within(banner()).findByText("La lista cambió mientras la editabas.")).toBeVisible()
    expect(within(banner()).getByLabelText(TEXTOS_DE_LISTAS.motivo)).toHaveValue("Ordenar")
  })
})
