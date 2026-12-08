import { fireEvent, render, screen } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"
import { BorradorRecuperado, TEXTOS_DEL_BORRADOR } from "@/components/borrador-recuperado"

describe("BorradorRecuperado", () => {
  it("says what came back in a polite live region, filled after it mounts", async () => {
    render(
      <BorradorRecuperado recuperado={{ texto: "x", desactualizado: false }} alUsar={vi.fn()} alDescartar={vi.fn()} />,
    )
    const region = screen.getByRole("status")
    expect(await screen.findByText(TEXTOS_DEL_BORRADOR.recuperado)).toBeInTheDocument()
    expect(region).toHaveTextContent(TEXTOS_DEL_BORRADOR.recuperado)
    expect(screen.queryByText(TEXTOS_DEL_BORRADOR.desactualizado)).toBeNull()
  })

  it("says when the draft is from an older text", async () => {
    render(
      <BorradorRecuperado recuperado={{ texto: "x", desactualizado: true }} alUsar={vi.fn()} alDescartar={vi.fn()} />,
    )
    expect(await screen.findByText(TEXTOS_DEL_BORRADOR.desactualizado)).toBeInTheDocument()
  })

  it("offers «Usarlo» as a secondary and «Descartar» as a quiet button, and moves no focus", () => {
    const alUsar = vi.fn()
    const alDescartar = vi.fn()
    render(
      <BorradorRecuperado
        recuperado={{ texto: "x", desactualizado: false }}
        alUsar={alUsar}
        alDescartar={alDescartar}
      />,
    )
    expect(document.body).toHaveFocus()
    expect(screen.getByRole("button", { name: "Usarlo" })).toHaveClass("bg-piedra")
    fireEvent.click(screen.getByRole("button", { name: "Usarlo" }))
    fireEvent.click(screen.getByRole("button", { name: "Descartar" }))
    expect(alUsar).toHaveBeenCalledOnce()
    expect(alDescartar).toHaveBeenCalledOnce()
  })

  it("opens the fold it lives in, so what came back is seen", () => {
    render(
      <details>
        <summary>Editar el guion</summary>
        <BorradorRecuperado recuperado={{ texto: "x", desactualizado: false }} alUsar={vi.fn()} alDescartar={vi.fn()} />
        <textarea aria-label="Guion" />
      </details>,
    )
    expect(screen.getByRole("group")).toHaveAttribute("open")
    expect(screen.getByLabelText("Guion")).toBeVisible()
  })
})
