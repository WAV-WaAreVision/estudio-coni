import { act, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { LAMINAS_DE_PRUEBA, TEXTO_POST_DE_PRUEBA } from "../fixtures/carrusel"

const { aprobar, replace, pedir } = vi.hoisted(() => ({ aprobar: vi.fn(), replace: vi.fn(), pedir: vi.fn() }))
vi.mock("@/app/(app)/piezas/acciones", () => ({
  aprobarCarruselAccion: aprobar,
  cambiarDisenoAccion: vi.fn(),
  pedirCambioDeCarruselAccion: pedir,
  descartarAccion: vi.fn(),
}))
vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace }),
}))

import { PantallaPuerta2Carrusel } from "@/app/(app)/guion/[id]/puerta-2-carrusel"
import { TEXTOS_DEL_BORRADOR } from "@/components/borrador-recuperado"
import { claveDeBorrador } from "@/lib/dominio/borrador"

const DATOS = {
  id: "p",
  version: 7,
  titulo: "Lo que un chatbot no ve de ti",
  pilar: null,
  carruselId: "11111111-1111-4111-8111-111111111111",
  laminas: LAMINAS_DE_PRUEBA,
  imagenes: LAMINAS_DE_PRUEBA.map((_, i) => `https://almacen.test/${i}.png`),
  diseno: { variante: "crema" as const },
  textoPost: TEXTO_POST_DE_PRUEBA,
  fechas: [{ iso: "2026-10-29T22:00:00.000Z", etiqueta: "jueves 29 de octubre · 19:00", corta: "jueves 29 · 19:00" }],
  zona: "America/Santiago",
  horaDelRitmo: "19:00",
  cambiosQuedan: 2,
  explicacion: null,
  linkedinExpiraEn: "2026-12-06T12:00:00.000Z",
}

afterEach(() => {
  vi.useRealTimers()
})

beforeEach(() => {
  aprobar.mockReset().mockResolvedValue({ ok: true, version: 8 })
  replace.mockReset()
  pedir.mockReset().mockResolvedValue({ ok: true })
})

const programar = () => screen.getByRole("slider", { name: "Desliza para programar" })
function verTodas() {
  for (let i = 1; i < LAMINAS_DE_PRUEBA.length; i += 1) {
    fireEvent.click(screen.getByRole("button", { name: "Lámina siguiente" }))
  }
}

describe("PantallaPuerta2Carrusel", () => {
  it("says under the date that it posts by itself while LinkedIn will be connected", () => {
    render(<PantallaPuerta2Carrusel datos={DATOS} />)
    expect(screen.getByText("Se publica solo en LinkedIn a esa hora.")).toBeInTheDocument()
  })

  it("says it will be left to upload by hand when LinkedIn is not connected", () => {
    render(<PantallaPuerta2Carrusel datos={{ ...DATOS, linkedinExpiraEn: null }} />)
    expect(screen.getByText("LinkedIn no está conectado: te lo dejo para subir a mano.")).toBeInTheDocument()
  })

  it("opens 'Desliza para programar' only after the last slide was seen", () => {
    render(<PantallaPuerta2Carrusel datos={DATOS} />)
    const pista = screen.getByRole("slider", { name: "Desliza para programar" })
    expect(pista).toHaveAttribute("aria-disabled", "true")
    expect(screen.getByText(/ver todas las láminas/)).toBeInTheDocument()
    for (let i = 1; i < LAMINAS_DE_PRUEBA.length; i += 1) {
      fireEvent.click(screen.getByRole("button", { name: "Lámina siguiente" }))
    }
    expect(pista).toHaveAttribute("aria-disabled", "false")
    expect(
      screen.getByText((_, nodo) => nodo?.tagName === "P" && nodo.textContent === "Sale el jueves 29 · 19:00"),
    ).toBeInTheDocument()
  })

  it("asks to choose the date when there is no free slot, instead of blocking", () => {
    render(<PantallaPuerta2Carrusel datos={{ ...DATOS, fechas: [] }} />)
    expect(screen.getByText(/elegir la fecha/)).toHaveTextContent("Falta: ver todas las láminas · elegir la fecha")
    expect(screen.queryByText(/Avísale a Federico/)).toBeNull()
  })

  it("with no free slot opens on another day and time", () => {
    render(<PantallaPuerta2Carrusel datos={{ ...DATOS, fechas: [] }} />)
    expect(screen.getByRole("radio", { name: "Otra fecha y hora" })).toBeChecked()
    expect(screen.getByLabelText(/^Día/)).toBeInTheDocument()
    expect(screen.queryByText("No hay un horario libre en los próximos días.")).not.toBeInTheDocument()
  })

  it("schedules at another day and time, and the LinkedIn line follows it", () => {
    vi.useFakeTimers({ toFake: ["Date"] })
    vi.setSystemTime(new Date("2026-10-28T11:45:00Z"))
    render(<PantallaPuerta2Carrusel datos={{ ...DATOS, linkedinExpiraEn: "2026-11-30T12:00:00.000Z" }} />)
    fireEvent.click(screen.getByRole("button", { name: "Cambiar" }))
    fireEvent.click(screen.getByRole("radio", { name: "Otra fecha y hora" }))
    fireEvent.change(screen.getByLabelText(/^Día/), { target: { value: "2026-12-01" } })
    fireEvent.change(screen.getByLabelText("Hora"), { target: { value: "10:15" } })

    expect(screen.getByText("martes 1 de diciembre · 10:15")).toBeInTheDocument()
    expect(
      screen.getByText("Tu conexión con LinkedIn vence antes de esa fecha: te lo dejo para subir a mano."),
    ).toBeInTheDocument()
  })

  it("speaks of programming, not signing, on the track and in how to use it without dragging", () => {
    render(<PantallaPuerta2Carrusel datos={DATOS} />)
    const pista = screen.getByRole("slider", { name: "Desliza para programar" })
    expect(pista).toHaveAttribute("aria-valuetext", "Sin programar")
    expect(pista).toHaveAccessibleDescription(/Enter o Espacio programan\./)
  })

  it("folds the post text and offers both kinds of change and the discard", () => {
    render(<PantallaPuerta2Carrusel datos={DATOS} />)
    expect(screen.getByRole("button", { name: "Ver texto completo" })).toHaveAttribute("aria-expanded", "false")
    fireEvent.click(screen.getByText("Pedir cambio"))
    expect(screen.getByRole("button", { name: "Pedir este cambio, cuesta cerca de US$ 0,50" })).toBeInTheDocument()
    expect(screen.getByRole("radio", { name: /El texto/ })).toBeInTheDocument()
    expect(screen.getByRole("radio", { name: /El diseño/ })).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Descartar esta pieza" })).toBeInTheDocument()
  })

  it("says why a design change she asked for was dropped", () => {
    render(
      <PantallaPuerta2Carrusel datos={{ ...DATOS, explicacion: "Ese cambio no cabe en la lámina. Prueba otro." }} />,
    )
    expect(screen.getByText("Ese cambio no cabe en la lámina. Prueba otro.")).toBeInTheDocument()
  })
})

describe("PantallaPuerta2Carrusel: la firma", () => {
  it("schedules the version she saw and opens the screen after the signature", async () => {
    render(<PantallaPuerta2Carrusel datos={DATOS} />)
    verTodas()
    fireEvent.keyDown(programar(), { key: "Enter" })
    await waitFor(() => expect(aprobar).toHaveBeenCalledWith("p", 7, DATOS.carruselId, "2026-10-29T22:00:00.000Z"))
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/guion/p?firmada=8"))
  })

  it("retries a request with no answer and then shows the dropped block", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined)
    vi.useFakeTimers({ shouldAdvanceTime: true })
    aprobar.mockRejectedValue(new TypeError("Failed to fetch"))
    render(<PantallaPuerta2Carrusel datos={DATOS} />)
    verTodas()
    fireEvent.keyDown(programar(), { key: "Enter" })

    expect(await screen.findByText("Reintentando solo · 1 de 3")).toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(7000))
    expect(await screen.findByRole("button", { name: "Reintentar ahora" })).toBeInTheDocument()
    expect(aprobar).toHaveBeenCalledTimes(4)
  })
})

describe("PantallaPuerta2Carrusel, the change's draft (28d)", () => {
  const CLAVE = claveDeBorrador("carrusel-cambio-puerta-2", "p")
  const caja = () => screen.getByLabelText("Escribe el cambio")

  it("brings back the change she was writing and fills it on «Usarlo»", async () => {
    const primera = render(<PantallaPuerta2Carrusel datos={DATOS} />)
    fireEvent.click(screen.getByText("Pedir cambio"))
    fireEvent.change(caja(), { target: { value: "Sin la palabra «chatbot»." } })
    primera.unmount()

    render(<PantallaPuerta2Carrusel datos={DATOS} />)
    await screen.findByText(TEXTOS_DEL_BORRADOR.recuperado)
    expect(caja()).toBeVisible()
    fireEvent.click(screen.getByRole("button", { name: TEXTOS_DEL_BORRADOR.usar }))
    expect(caja()).toHaveValue("Sin la palabra «chatbot».")
    expect(caja()).toHaveFocus()
    expect(pedir).not.toHaveBeenCalled()
  })

  it("keeps the draft when the request fails and clears it when it works", async () => {
    pedir.mockResolvedValueOnce({ ok: false, error: "No pude pedir el cambio." })
    render(<PantallaPuerta2Carrusel datos={DATOS} />)
    fireEvent.click(screen.getByText("Pedir cambio"))
    fireEvent.change(caja(), { target: { value: "Sin la palabra «chatbot»." } })
    const boton = screen.getByRole("button", { name: "Pedir este cambio, cuesta cerca de US$ 0,50" })
    fireEvent.click(boton)
    expect(await screen.findByText("No pude pedir el cambio.")).toBeInTheDocument()
    window.dispatchEvent(new Event("pagehide"))
    expect(window.localStorage.getItem(CLAVE)).not.toBeNull()

    // The error can show before the transition ends: a click on a busy button does nothing.
    await waitFor(() => expect(boton).not.toHaveAttribute("aria-busy"))
    fireEvent.click(boton)
    await waitFor(() => expect(replace).toHaveBeenCalled())
    expect(window.localStorage.getItem(CLAVE)).toBeNull()
  })

  it("keeps what she typed while the request ran as the draft", async () => {
    let responder: (resultado: { ok: true }) => void = () => undefined
    pedir.mockReturnValueOnce(
      new Promise((resolver) => {
        responder = resolver
      }),
    )
    render(<PantallaPuerta2Carrusel datos={DATOS} />)
    fireEvent.click(screen.getByText("Pedir cambio"))
    fireEvent.change(caja(), { target: { value: "Sin la palabra «chatbot»." } })
    fireEvent.click(screen.getByRole("button", { name: "Pedir este cambio, cuesta cerca de US$ 0,50" }))
    fireEvent.change(caja(), { target: { value: "Sin la palabra «chatbot». Y la 4." } })
    await act(async () => {
      responder({ ok: true })
    })
    expect(replace).toHaveBeenCalled()
    expect(JSON.parse(window.localStorage.getItem(CLAVE) ?? "null")).toMatchObject({
      texto: "Sin la palabra «chatbot». Y la 4.",
      base: "",
    })
  })
})
