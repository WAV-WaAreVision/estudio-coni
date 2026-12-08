import { act, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"

const { editarTextoAccion } = vi.hoisted(() => ({
  editarTextoAccion: vi.fn(
    async (..._: unknown[]): Promise<{ ok: true } | { ok: false; error: string }> => ({ ok: true }),
  ),
}))
vi.mock("@/app/(app)/piezas/acciones", () => ({ editarTextoAccion }))
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }))

import { TEXTOS_DEL_BORRADOR } from "@/components/borrador-recuperado"
import { TextoDeInstagram } from "@/components/texto-de-instagram"
import { claveDeBorrador } from "@/lib/dominio/borrador"

const TEXTO = "Llevan diez años juntos. Avatar digital."
const CLAVE = claveDeBorrador("texto-instagram", "p1")
const montar = (puedeEditar = true) =>
  render(<TextoDeInstagram piezaId="p1" version={4} texto={TEXTO} puedeEditar={puedeEditar} />)
const caja = () => screen.getByLabelText("Texto de la publicación")
const aviso = () => screen.findByText(TEXTOS_DEL_BORRADOR.recuperado)

function escribirYSalir(valor: string) {
  const primera = montar()
  fireEvent.click(screen.getByRole("button", { name: "Editar el texto" }))
  fireEvent.change(caja(), { target: { value: valor } })
  primera.unmount()
}

beforeEach(() => vi.clearAllMocks())

describe("TextoDeInstagram, drafts (28d)", () => {
  it("offers the draft while reading, and «Usarlo» opens the editor with it, without saving", async () => {
    escribirYSalir(`${TEXTO} Cuéntame.`)
    montar()
    await aviso()
    fireEvent.click(screen.getByRole("button", { name: TEXTOS_DEL_BORRADOR.usar }))
    expect(caja()).toHaveValue(`${TEXTO} Cuéntame.`)
    expect(caja()).toHaveFocus()
    expect(editarTextoAccion).not.toHaveBeenCalled()
  })

  it("offers nothing where she cannot edit", async () => {
    escribirYSalir(`${TEXTO} Cuéntame.`)
    montar(false)
    await waitFor(() => expect(window.localStorage.getItem(CLAVE)).not.toBeNull())
    expect(screen.queryByText(TEXTOS_DEL_BORRADOR.recuperado)).toBeNull()
  })

  it("forgets the draft on «Cancelar»", () => {
    montar()
    fireEvent.click(screen.getByRole("button", { name: "Editar el texto" }))
    fireEvent.change(caja(), { target: { value: `${TEXTO} Cuéntame.` } })
    window.dispatchEvent(new Event("pagehide"))
    expect(window.localStorage.getItem(CLAVE)).not.toBeNull()
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }))
    expect(window.localStorage.getItem(CLAVE)).toBeNull()
  })

  it("keeps the draft when the save fails and clears it when it works", async () => {
    editarTextoAccion.mockResolvedValueOnce({ ok: false, error: "No pude guardar el texto." })
    montar()
    fireEvent.click(screen.getByRole("button", { name: "Editar el texto" }))
    fireEvent.change(caja(), { target: { value: `${TEXTO} Cuéntame.` } })
    fireEvent.click(screen.getByRole("button", { name: "Guardar el texto" }))
    expect(await screen.findByText("No pude guardar el texto.")).toBeInTheDocument()
    window.dispatchEvent(new Event("pagehide"))
    expect(window.localStorage.getItem(CLAVE)).not.toBeNull()

    // The error can show before the transition ends: a click on a busy button does nothing.
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Guardar el texto" })).not.toHaveAttribute("aria-disabled"),
    )
    fireEvent.click(screen.getByRole("button", { name: "Guardar el texto" }))
    await waitFor(() => expect(screen.queryByLabelText("Texto de la publicación")).toBeNull())
    expect(window.localStorage.getItem(CLAVE)).toBeNull()
  })

  it("keeps the editor open with what she typed while it saved, and keeps it as the draft", async () => {
    let responder: (resultado: { ok: true }) => void = () => undefined
    editarTextoAccion.mockReturnValueOnce(
      new Promise((resolver) => {
        responder = resolver
      }),
    )
    montar()
    fireEvent.click(screen.getByRole("button", { name: "Editar el texto" }))
    fireEvent.change(caja(), { target: { value: `${TEXTO} Cuéntame.` } })
    fireEvent.click(screen.getByRole("button", { name: "Guardar el texto" }))
    fireEvent.change(caja(), { target: { value: `${TEXTO} Cuéntame más.` } })
    await act(async () => {
      responder({ ok: true })
    })
    expect(caja()).toHaveValue(`${TEXTO} Cuéntame más.`)
    expect(JSON.parse(window.localStorage.getItem(CLAVE) ?? "null")).toMatchObject({
      texto: `${TEXTO} Cuéntame más.`,
      base: `${TEXTO} Cuéntame.`,
    })
  })
})
