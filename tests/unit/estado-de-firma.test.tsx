import { fireEvent, render, screen } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"
import { EstadoDeFirma } from "@/components/estado-de-firma"
import { TEXTO_FIRMA_CAIDA } from "@/lib/dominio/firma-con-reintento"

const firma = (cambios: Partial<Parameters<typeof EstadoDeFirma>[0]["firma"]> = {}) => ({
  anuncio: "",
  caida: false,
  reintentar: vi.fn(),
  cerrarCaida: vi.fn(),
  ...cambios,
})

describe("EstadoDeFirma", () => {
  it("keeps an empty polite region on screen so a retry is read when it comes", () => {
    render(<EstadoDeFirma firma={firma()} idDelTitulo="titulo" />)
    const region = screen.getByTestId("anuncio-de-firma")
    expect(region).toHaveAttribute("aria-live", "polite")
    expect(region).toBeEmptyDOMElement()
  })

  it("says the retry in that region", () => {
    render(<EstadoDeFirma firma={firma({ anuncio: "Reintentando solo · 2 de 3" })} idDelTitulo="titulo" />)
    expect(screen.getByTestId("anuncio-de-firma")).toHaveTextContent("Reintentando solo · 2 de 3")
  })

  it("shows the dropped block with its two ways out", () => {
    const caida = firma({ caida: true })
    render(
      <>
        <h1 id="titulo" tabIndex={-1}>
          Ser tu propia diosa
        </h1>
        <EstadoDeFirma firma={caida} idDelTitulo="titulo" />
      </>,
    )
    expect(screen.getByText(TEXTO_FIRMA_CAIDA)).toBeInTheDocument()

    fireEvent.click(screen.getByRole("button", { name: "Reintentar ahora" }))
    expect(caida.reintentar).toHaveBeenCalledTimes(1)

    fireEvent.click(screen.getByRole("button", { name: "Volver a la pieza" }))
    expect(caida.cerrarCaida).toHaveBeenCalledTimes(1)
    expect(screen.getByRole("heading", { name: "Ser tu propia diosa" })).toHaveFocus()
  })

  it("shows no block while the signature has not dropped", () => {
    render(<EstadoDeFirma firma={firma()} idDelTitulo="titulo" />)
    expect(screen.queryByText(TEXTO_FIRMA_CAIDA)).toBeNull()
  })
})
