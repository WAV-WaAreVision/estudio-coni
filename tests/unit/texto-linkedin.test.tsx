import { act, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"
import { TextoLinkedin } from "@/app/(app)/video/[id]/texto-linkedin"
import { TEXTOS_DEL_BORRADOR } from "@/components/borrador-recuperado"
import { claveDeBorrador } from "@/lib/dominio/borrador"

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }))

const TEXTO = "Llevan diez años juntos.\n\n¿En qué momento te cuesta desconectarte?"

function armar(sobre: Partial<Parameters<typeof TextoLinkedin>[0]> = {}) {
  const alGuardar = vi.fn().mockResolvedValue({ ok: true })
  render(<TextoLinkedin piezaId="p1" version={4} texto={TEXTO} guardado alGuardar={alGuardar} {...sobre} />)
  return { alGuardar }
}

describe("TextoLinkedin", () => {
  it("shows the saved text as it will be published, with its length", () => {
    armar()
    expect(screen.getByText(/Llevan diez años juntos/)).toBeInTheDocument()
    expect(screen.getByText(`${[...TEXTO].length} de 3.000`)).toBeInTheDocument()
  })

  it("reads the saved text in a panel at the script size and edits it from a small secondary", () => {
    armar()
    expect(screen.getByText(/Llevan diez años juntos/).closest("[data-contorno]")).toHaveClass("bg-piedra-alta")
    expect(screen.getByText(/Llevan diez años juntos/)).toHaveClass("text-guion")
    expect(screen.getByRole("button", { name: "Editar el texto para LinkedIn" })).toHaveClass(
      "bg-piedra",
      "min-h-objetivo",
    )
  })

  it("edits the text and saves it for this piece and this version, then goes back to reading", async () => {
    const { alGuardar } = armar()

    fireEvent.click(screen.getByRole("button", { name: "Editar el texto para LinkedIn" }))
    fireEvent.change(screen.getByLabelText("Texto de la publicación en LinkedIn"), {
      target: { value: "Texto nuevo." },
    })
    fireEvent.click(screen.getByRole("button", { name: "Guardar el texto para LinkedIn" }))

    await waitFor(() => expect(alGuardar).toHaveBeenCalledWith("p1", 4, "Texto nuevo."))
    await waitFor(() => expect(screen.queryByLabelText("Texto de la publicación en LinkedIn")).not.toBeInTheDocument())
  })

  it("cancels the edit without saving", () => {
    const { alGuardar } = armar()

    fireEvent.click(screen.getByRole("button", { name: "Editar el texto para LinkedIn" }))
    fireEvent.change(screen.getByLabelText("Texto de la publicación en LinkedIn"), { target: { value: "Otro." } })
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }))

    expect(alGuardar).not.toHaveBeenCalled()
    expect(screen.getByText(/Llevan diez años juntos/)).toBeInTheDocument()
  })

  it("shows the error the action answers and keeps the editor open with her text", async () => {
    const alGuardar = vi.fn().mockResolvedValue({ ok: false, error: "Esta pieza cambió mientras la mirabas." })
    armar({ alGuardar })

    fireEvent.click(screen.getByRole("button", { name: "Editar el texto para LinkedIn" }))
    fireEvent.change(screen.getByLabelText("Texto de la publicación en LinkedIn"), { target: { value: "Mi cambio." } })
    fireEvent.click(screen.getByRole("button", { name: "Guardar el texto para LinkedIn" }))

    expect(await screen.findByText("Esta pieza cambió mientras la mirabas.")).toBeInTheDocument()
    expect(screen.getByLabelText("Texto de la publicación en LinkedIn")).toHaveValue("Mi cambio.")
  })

  it("blocks saving a text over 3000 characters or empty, and says it with the count", () => {
    armar()
    fireEvent.click(screen.getByRole("button", { name: "Editar el texto para LinkedIn" }))
    const campo = screen.getByLabelText("Texto de la publicación en LinkedIn")

    fireEvent.change(campo, { target: { value: "a".repeat(3001) } })
    const cuenta = screen.getByText("3.001 de 3.000").closest("p")
    expect(cuenta).toHaveClass("font-semibold", "text-tinta")
    expect(cuenta?.querySelector("svg")).not.toBeNull()
    expect(screen.getByRole("button", { name: "Guardar el texto para LinkedIn" })).toHaveAttribute(
      "aria-disabled",
      "true",
    )

    fireEvent.change(campo, { target: { value: "" } })
    expect(screen.getByRole("button", { name: "Guardar el texto para LinkedIn" })).toHaveAttribute(
      "aria-disabled",
      "true",
    )
  })

  it("does not offer to edit when the text cannot be edited any more", () => {
    armar({ editable: false })
    expect(screen.queryByRole("button", { name: "Editar el texto para LinkedIn" })).not.toBeInTheDocument()
  })

  describe("a piece from before LinkedIn", () => {
    it("opens the editor with the starting text and asks her to review and save it before approving", () => {
      armar({ guardado: false, texto: "Hola.\n\nEste video lo narra mi avatar digital." })

      expect(screen.getByLabelText("Texto de la publicación en LinkedIn")).toHaveValue(
        "Hola.\n\nEste video lo narra mi avatar digital.",
      )
      expect(screen.getByText(/Parte del texto de Instagram/)).toBeInTheDocument()
      expect(screen.getByRole("button", { name: "Guardar el texto para LinkedIn" })).toBeInTheDocument()
      expect(screen.queryByRole("button", { name: "Cancelar" })).not.toBeInTheDocument()
    })

    it("saves the starting text as it is when she accepts it", async () => {
      const { alGuardar } = armar({ guardado: false, texto: "Hola." })

      fireEvent.click(screen.getByRole("button", { name: "Guardar el texto para LinkedIn" }))

      await waitFor(() => expect(alGuardar).toHaveBeenCalledWith("p1", 4, "Hola."))
    })
  })
})

describe("TextoLinkedin, drafts (28d)", () => {
  const CLAVE = claveDeBorrador("texto-linkedin", "p1")
  const caja = () => screen.getByLabelText("Texto de la publicación en LinkedIn")

  it("offers the draft while reading; «Usarlo» opens the editor with it, without saving", async () => {
    const primera = render(<TextoLinkedin piezaId="p1" version={4} texto={TEXTO} guardado alGuardar={vi.fn()} />)
    fireEvent.click(screen.getByRole("button", { name: "Editar el texto para LinkedIn" }))
    fireEvent.change(caja(), { target: { value: "Mi versión para LinkedIn." } })
    primera.unmount()

    const { alGuardar } = armar()
    await screen.findByText(TEXTOS_DEL_BORRADOR.recuperado)
    fireEvent.click(screen.getByRole("button", { name: TEXTOS_DEL_BORRADOR.usar }))
    expect(caja()).toHaveValue("Mi versión para LinkedIn.")
    expect(caja()).toHaveFocus()
    expect(alGuardar).not.toHaveBeenCalled()
  })

  it("writes nothing for the starting text of a piece from before LinkedIn", () => {
    const { unmount } = render(
      <TextoLinkedin piezaId="p1" version={4} texto={TEXTO} guardado={false} alGuardar={vi.fn()} />,
    )
    unmount()
    expect(window.localStorage.getItem(CLAVE)).toBeNull()
  })

  it("keeps the draft when the save fails and clears it when it works", async () => {
    const alGuardar = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, error: "No pude guardar." })
      .mockResolvedValueOnce({ ok: true })
    render(<TextoLinkedin piezaId="p1" version={4} texto={TEXTO} guardado alGuardar={alGuardar} />)
    fireEvent.click(screen.getByRole("button", { name: "Editar el texto para LinkedIn" }))
    fireEvent.change(caja(), { target: { value: "Mi versión para LinkedIn." } })
    fireEvent.click(screen.getByRole("button", { name: "Guardar el texto para LinkedIn" }))
    expect(await screen.findByText("No pude guardar.")).toBeInTheDocument()
    window.dispatchEvent(new Event("pagehide"))
    expect(window.localStorage.getItem(CLAVE)).not.toBeNull()

    // The error can show before the transition ends: a click on a busy button does nothing.
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Guardar el texto para LinkedIn" })).not.toHaveAttribute(
        "aria-disabled",
      ),
    )
    fireEvent.click(screen.getByRole("button", { name: "Guardar el texto para LinkedIn" }))
    await waitFor(() => expect(screen.queryByLabelText("Texto de la publicación en LinkedIn")).toBeNull())
    expect(window.localStorage.getItem(CLAVE)).toBeNull()
  })

  it("forgets the draft on «Cancelar»", () => {
    armar()
    fireEvent.click(screen.getByRole("button", { name: "Editar el texto para LinkedIn" }))
    fireEvent.change(caja(), { target: { value: "Mi versión para LinkedIn." } })
    window.dispatchEvent(new Event("pagehide"))
    expect(window.localStorage.getItem(CLAVE)).not.toBeNull()
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }))
    expect(window.localStorage.getItem(CLAVE)).toBeNull()
  })

  it("keeps the editor open with what she typed while it saved, and keeps it as the draft", async () => {
    let responder: (resultado: { ok: true }) => void = () => undefined
    const alGuardar = vi.fn().mockReturnValueOnce(
      new Promise((resolver) => {
        responder = resolver
      }),
    )
    render(<TextoLinkedin piezaId="p1" version={4} texto={TEXTO} guardado alGuardar={alGuardar} />)
    fireEvent.click(screen.getByRole("button", { name: "Editar el texto para LinkedIn" }))
    fireEvent.change(caja(), { target: { value: "Mi versión para LinkedIn." } })
    fireEvent.click(screen.getByRole("button", { name: "Guardar el texto para LinkedIn" }))
    fireEvent.change(caja(), { target: { value: "Mi versión para LinkedIn. Y más." } })
    await act(async () => {
      responder({ ok: true })
    })
    expect(caja()).toHaveValue("Mi versión para LinkedIn. Y más.")
    expect(JSON.parse(window.localStorage.getItem(CLAVE) ?? "null")).toMatchObject({
      texto: "Mi versión para LinkedIn. Y más.",
      base: "Mi versión para LinkedIn.",
    })
  })
})
