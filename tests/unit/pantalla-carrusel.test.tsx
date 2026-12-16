import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { type DatosDeCarrusel, PantallaCarrusel } from "@/app/(app)/guion/[id]/pantalla-carrusel"
import { TEXTOS_DEL_BORRADOR } from "@/components/borrador-recuperado"
import { claveDeBorrador } from "@/lib/dominio/borrador"
import { FUENTE_DEL_CARRUSEL, LAMINAS_DE_PRUEBA, TEXTO_POST_DE_PRUEBA } from "../fixtures/carrusel"

const { firmar, pedir, redibujar } = vi.hoisted(() => ({ firmar: vi.fn(), pedir: vi.fn(), redibujar: vi.fn() }))
// A `router.refresh()` loses the race with the address's prefetches (`useRedibujar`): the screen redraws by its address.
vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: redibujar }),
}))
vi.mock("@/app/(app)/biblioteca/acciones", () => ({ urlDelFragmentoAccion: vi.fn() }))
vi.mock("@/app/(app)/piezas/acciones", () => ({
  firmarCarruselAccion: firmar,
  pedirCambioDeCarruselAccion: pedir,
  descartarAccion: vi.fn(),
}))

const DATOS: DatosDeCarrusel = {
  id: "p1",
  version: 4,
  titulo: "Lo que un chatbot no ve de ti",
  pilar: null,
  laminas: LAMINAS_DE_PRUEBA,
  textoPost: TEXTO_POST_DE_PRUEBA,
  revision: [],
  cambiosQuedan: 3,
  explicacion: null,
  momentos: [],
}
const AVISO = {
  regla: "largo_lamina" as const,
  tipo: "advierte" as const,
  mensaje: "La lámina 2 tiene 230 caracteres. Cabe bien hasta 220.",
}
const BLOQUEO = {
  regla: "mencion_avatar" as const,
  tipo: "bloquea" as const,
  mensaje: "Quita la mención.",
  frase: "avatar",
}

const montar = (cambios: Partial<DatosDeCarrusel> = {}) => render(<PantallaCarrusel datos={{ ...DATOS, ...cambios }} />)
const deslizador = () => screen.getByRole("slider", { name: "Desliza para firmar" })

beforeEach(() => {
  firmar.mockReset().mockResolvedValue({ ok: true, version: 5 })
  pedir.mockReset().mockResolvedValue({ ok: true })
  redibujar.mockReset()
})

describe("PantallaCarrusel", () => {
  it("lists the slides by number and kind, the source on the last one, and the post text", () => {
    montar()
    expect(screen.getByRole("heading", { name: "1. Revisa las láminas" })).toBeInTheDocument()
    expect(screen.getByText("Lámina 1 · Portada")).toBeInTheDocument()
    expect(screen.getByText("Lámina 6 · Cierre")).toBeInTheDocument()
    // Within the list: the cover repeats the title.
    const laminas = within(screen.getByRole("list"))
    for (const lamina of LAMINAS_DE_PRUEBA) expect(laminas.getByText(lamina.texto)).toBeInTheDocument()
    expect(screen.getByText(FUENTE_DEL_CARRUSEL)).toBeInTheDocument()
    expect(screen.getByRole("heading", { name: "2. Revisa el texto de la publicación" })).toBeInTheDocument()
    expect(screen.getByText(/Constanza del Rosario$/)).toBeInTheDocument()
    expect(screen.getByText("Revisé el carrusel y no encontré observaciones. Tú decides.")).toBeInTheDocument()
    expect(
      screen.getByText(
        "Firmas las láminas y el texto. Todavía no se publica nada. Si una lámina no cabe, acortarla cuesta cerca de US$ 0,20.",
      ),
    ).toBeInTheDocument()
  })

  it("offers «Escuchar antes de firmar» after the slides when the backing has moments", () => {
    const momento = {
      afirmacionId: "a1",
      autor: "Kilian M. Pohl",
      desde: 621,
      hasta: null,
      origen: { tipo: "youtube" as const, enlace: "https://youtu.be/z2TSHNK8fY8" },
    }
    render(<PantallaCarrusel datos={{ ...DATOS, momentos: [momento] }} />)
    const laminas = screen.getByRole("region", { name: "1. Revisa las láminas" })
    const bloque = screen.getByRole("region", { name: "Escuchar antes de firmar" })
    expect(within(bloque).getByRole("link", { name: "▶ Kilian M. Pohl · 10:21" })).toBeVisible()
    expect(laminas.compareDocumentPosition(bloque) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it("signs the version she sees and opens the screen after the signature at its new version", async () => {
    montar()
    fireEvent.keyDown(deslizador(), { key: "Enter" })
    await waitFor(() => expect(firmar).toHaveBeenCalledWith("p1", 4))
    await waitFor(() => expect(redibujar).toHaveBeenCalledWith("/guion/p1?firmada=5"))
  })

  it("says so when the change she asked for could not be made, and still lets her sign", () => {
    montar({ explicacion: "No pude hacer ese cambio. Puedes pedir otro o firmarlo como está." })
    expect(screen.getByText("No pude hacer ese cambio. Puedes pedir otro o firmarlo como está.")).toBeInTheDocument()
    expect(deslizador()).toHaveAttribute("aria-disabled", "false")
  })

  it("keeps the signature closed until each warning is ticked", () => {
    montar({ revision: [AVISO] })
    expect(deslizador()).toHaveAttribute("aria-disabled", "true")
    expect(screen.getByText(/revisar 1 aviso/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole("checkbox", { name: "Lo revisé y está bien" }))
    expect(deslizador()).toHaveAttribute("aria-disabled", "false")
  })

  it("asks for a change, opened, when the review blocks", () => {
    montar({ revision: [BLOQUEO] })
    expect(deslizador()).toHaveAttribute("aria-disabled", "true")
    expect(screen.getByText(/pedir un cambio/)).toBeInTheDocument()
    expect(screen.getByLabelText("¿Qué quieres cambiar?")).toBeVisible()
  })

  it("sends her sentence with the version she read and says how many are left", async () => {
    montar({ cambiosQuedan: 2 })
    fireEvent.click(screen.getByText("Pedir cambio"))
    expect(screen.getByText(/Te quedan 2 cambios\./)).toBeInTheDocument()
    const boton = screen.getByRole("button", { name: "Pedir este cambio, cuesta cerca de US$ 0,50" })
    // `Boton deshabilitado` stays focusable and says so with aria-disabled.
    expect(boton).toHaveAttribute("aria-disabled", "true")
    fireEvent.change(screen.getByLabelText("¿Qué quieres cambiar?"), { target: { value: "Más corto" } })
    fireEvent.click(boton)
    await waitFor(() => expect(pedir).toHaveBeenCalledWith("p1", 4, "Más corto"))
    await waitFor(() => expect(redibujar).toHaveBeenCalled())
  })

  it("offers no more changes after three", () => {
    montar({ cambiosQuedan: 0 })
    fireEvent.click(screen.getByText("Pedir cambio"))
    expect(screen.getByText("Ya pediste 3 cambios. Puedes firmarlo como está.")).toBeInTheDocument()
    expect(screen.queryByLabelText("¿Qué quieres cambiar?")).not.toBeInTheDocument()
  })

  it("shows the action's error above the signature", async () => {
    firmar.mockResolvedValue({
      ok: false,
      error: "Esto cambió mientras lo revisabas y no quedó aprobado. Vuelve a revisarlo.",
    })
    montar()
    fireEvent.keyDown(deslizador(), { key: "Enter" })
    expect(
      await screen.findByText("Esto cambió mientras lo revisabas y no quedó aprobado. Vuelve a revisarlo."),
    ).toBeInTheDocument()
  })
})

describe("PantallaCarrusel: a signature that gets no answer", () => {
  afterEach(() => vi.useRealTimers())

  it("says it retries, then shows the dropped block, and «Reintentar ahora» signs", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined)
    vi.useFakeTimers({ shouldAdvanceTime: true })
    firmar.mockRejectedValue(new TypeError("Failed to fetch"))
    montar()
    fireEvent.keyDown(deslizador(), { key: "Enter" })

    expect(await screen.findByText("Reintentando solo · 1 de 3")).toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(7000))
    expect(
      await screen.findByText("No se pudo guardar tu firma. Todavía no se publicó nada y tu texto está intacto."),
    ).toBeInTheDocument()
    expect(deslizador()).toHaveAttribute("aria-disabled", "false")

    firmar.mockResolvedValue({ ok: true, version: 5 })
    fireEvent.click(screen.getByRole("button", { name: "Reintentar ahora" }))
    await waitFor(() => expect(redibujar).toHaveBeenCalledWith("/guion/p1?firmada=5"))
  })

  it("«Volver a la pieza» closes the block and focuses the title", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined)
    vi.useFakeTimers({ shouldAdvanceTime: true })
    firmar.mockRejectedValue(new TypeError("Failed to fetch"))
    montar()
    fireEvent.keyDown(deslizador(), { key: "Enter" })
    await act(() => vi.advanceTimersByTimeAsync(7000))

    fireEvent.click(await screen.findByRole("button", { name: "Volver a la pieza" }))
    expect(screen.queryByRole("button", { name: "Reintentar ahora" })).toBeNull()
    expect(screen.getByRole("heading", { level: 1, name: DATOS.titulo })).toHaveFocus()
  })
})

describe("PantallaCarrusel, the change's draft (28d)", () => {
  const CLAVE = claveDeBorrador("carrusel-cambio", "p1")
  const caja = () => screen.getByLabelText("¿Qué quieres cambiar?")

  it("brings back the change she was writing, opens «Pedir cambio» and fills it on «Usarlo»", async () => {
    const primera = montar()
    fireEvent.click(screen.getByText("Pedir cambio"))
    fireEvent.change(caja(), { target: { value: "La lámina 3 más corta." } })
    primera.unmount()

    montar()
    await screen.findByText(TEXTOS_DEL_BORRADOR.recuperado)
    expect(caja()).toBeVisible()
    fireEvent.click(screen.getByRole("button", { name: TEXTOS_DEL_BORRADOR.usar }))
    expect(caja()).toHaveValue("La lámina 3 más corta.")
    expect(caja()).toHaveFocus()
    expect(pedir).not.toHaveBeenCalled()
  })

  it("keeps the draft when the request fails and clears it when it works", async () => {
    pedir.mockResolvedValueOnce({ ok: false, error: "No pude pedir el cambio." })
    montar()
    fireEvent.click(screen.getByText("Pedir cambio"))
    fireEvent.change(caja(), { target: { value: "La lámina 3 más corta." } })
    const boton = screen.getByRole("button", { name: "Pedir este cambio, cuesta cerca de US$ 0,50" })
    fireEvent.click(boton)
    expect(await screen.findByText("No pude pedir el cambio.")).toBeInTheDocument()
    window.dispatchEvent(new Event("pagehide"))
    expect(window.localStorage.getItem(CLAVE)).not.toBeNull()

    // The error can show before the transition ends: a click on a busy button does nothing.
    await waitFor(() => expect(boton).not.toHaveAttribute("aria-busy"))
    fireEvent.click(boton)
    await waitFor(() => expect(redibujar).toHaveBeenCalled())
    expect(window.localStorage.getItem(CLAVE)).toBeNull()
  })

  it("keeps what she typed while the request ran as the draft", async () => {
    let responder: (resultado: { ok: true }) => void = () => undefined
    pedir.mockReturnValueOnce(
      new Promise((resolver) => {
        responder = resolver
      }),
    )
    montar()
    fireEvent.click(screen.getByText("Pedir cambio"))
    fireEvent.change(caja(), { target: { value: "La lámina 3 más corta." } })
    fireEvent.click(screen.getByRole("button", { name: "Pedir este cambio, cuesta cerca de US$ 0,50" }))
    fireEvent.change(caja(), { target: { value: "La lámina 3 más corta. Y la 4." } })
    await act(async () => {
      responder({ ok: true })
    })
    expect(redibujar).toHaveBeenCalled()
    expect(JSON.parse(window.localStorage.getItem(CLAVE) ?? "null")).toMatchObject({
      texto: "La lámina 3 más corta. Y la 4.",
      base: "",
    })
  })
})
