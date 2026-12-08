import { act, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"

type Respuesta = { ok: true; destino: string } | { ok: false; error: string }

const DESTINO = "/biblioteca/temas?red=linkedin&aviso=borrador-guardado"
const { guardarBorradorDePilarAccion, editarBorradorDePilarAccion } = vi.hoisted(() => ({
  guardarBorradorDePilarAccion: vi.fn(async (..._: unknown[]): Promise<Respuesta> => ({ ok: true, destino: DESTINO })),
  editarBorradorDePilarAccion: vi.fn(async (..._: unknown[]): Promise<Respuesta> => ({ ok: true, destino: DESTINO })),
}))
const { replace } = vi.hoisted(() => ({ replace: vi.fn() }))
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace }) }))
vi.mock("@/app/(app)/biblioteca/temas/borradores/acciones", () => ({
  guardarBorradorDePilarAccion,
  editarBorradorDePilarAccion,
}))

import { FormularioDePilar } from "@/app/(app)/biblioteca/temas/formulario-de-pilar"
import { TEXTOS_DEL_BORRADOR } from "@/components/borrador-recuperado"
import { ERROR_AL_LLEGAR } from "@/components/use-ir-a"
import { ERRORES_DE_PILAR } from "@/lib/dominio/biblioteca/borradores"
import { claveDeBorrador } from "@/lib/dominio/borrador"

const ID = "11111111-2222-4333-8444-555555555555"
const CANCELAR = "/biblioteca/temas?red=linkedin"

beforeEach(() => vi.clearAllMocks())

function escribir(etiqueta: string, valor: string) {
  fireEvent.change(screen.getByLabelText(etiqueta), { target: { value: valor } })
}

function llenarTodo() {
  escribir("Nombre", "  Liderazgo sereno: decidir con IA ")
  escribir("Nombre corto", "Liderazgo sereno")
  escribir("Definición", "Cómo decide una líder cuando la IA acelera todo.")
  escribir("Peso (%)", "12,5")
}

describe("FormularioDePilar", () => {
  it("saves a new draft of the network it was opened for, trimmed and with the weight read her way", async () => {
    render(<FormularioDePilar modo={{ tipo: "nuevo", red: "linkedin" }} cancelar={CANCELAR} />)
    llenarTodo()
    fireEvent.click(screen.getByRole("button", { name: "Guardar borrador" }))
    await waitFor(() =>
      expect(guardarBorradorDePilarAccion).toHaveBeenCalledWith({
        red: "linkedin",
        nombre: "Liderazgo sereno: decidir con IA",
        nombreCorto: "Liderazgo sereno",
        descripcion: "Cómo decide una líder cuando la IA acelera todo.",
        peso: 12.5,
      }),
    )
  })

  it("goes to the page the action names, and says so with a reload hint if it never gets there", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      render(<FormularioDePilar modo={{ tipo: "nuevo", red: "linkedin" }} cancelar={CANCELAR} />)
      llenarTodo()
      fireEvent.click(screen.getByRole("button", { name: "Guardar borrador" }))
      await waitFor(() => expect(replace).toHaveBeenCalledWith(DESTINO))
      await act(async () => {
        await vi.advanceTimersByTimeAsync(60_000)
      })
      expect(screen.getByRole("alert")).toHaveTextContent(ERROR_AL_LLEGAR)
      // Not loading any more, and not active either: the draft is saved, another tap would save it twice.
      const boton = screen.getByRole("button", { name: "Guardar borrador" })
      expect(boton).not.toHaveAttribute("aria-busy")
      expect(boton).toHaveAttribute("aria-disabled", "true")
      fireEvent.click(boton)
      expect(guardarBorradorDePilarAccion).toHaveBeenCalledTimes(1)
    } finally {
      vi.useRealTimers()
    }
  })

  it("keeps going when she taps the busy button again, and never sends the draft twice", async () => {
    render(<FormularioDePilar modo={{ tipo: "nuevo", red: "linkedin" }} cancelar={CANCELAR} />)
    llenarTodo()
    const boton = screen.getByRole("button", { name: "Guardar borrador" })
    fireEvent.click(boton)
    await waitFor(() => expect(replace).toHaveBeenCalledWith(DESTINO))
    fireEvent.pointerDown(boton)
    fireEvent.click(boton)
    fireEvent.submit(boton.closest("form") as HTMLFormElement)
    expect(boton).toHaveAttribute("aria-busy", "true")
    expect(guardarBorradorDePilarAccion).toHaveBeenCalledTimes(1)
  })

  it("says what is missing, marks that field, gives it the focus and sends nothing", () => {
    render(<FormularioDePilar modo={{ tipo: "nuevo", red: "linkedin" }} cancelar={CANCELAR} />)
    llenarTodo()
    escribir("Nombre corto", "  ")
    fireEvent.click(screen.getByRole("button", { name: "Guardar borrador" }))
    expect(screen.getByRole("alert")).toHaveTextContent(ERRORES_DE_PILAR.nombreCorto)
    const campo = screen.getByLabelText("Nombre corto")
    expect(campo).toHaveAttribute("aria-invalid", "true")
    expect(campo).toHaveFocus()
    expect(campo.getAttribute("aria-describedby")).toContain(screen.getByRole("alert").parentElement?.id ?? "-")
    expect(guardarBorradorDePilarAccion).not.toHaveBeenCalled()
  })

  it("refuses a weight that is not over 0 and up to 100", () => {
    render(<FormularioDePilar modo={{ tipo: "nuevo", red: "instagram" }} cancelar={CANCELAR} />)
    llenarTodo()
    escribir("Peso (%)", "120")
    fireEvent.click(screen.getByRole("button", { name: "Guardar borrador" }))
    expect(screen.getByRole("alert")).toHaveTextContent(ERRORES_DE_PILAR.peso)
    expect(screen.getByLabelText("Peso (%)")).toHaveFocus()
    expect(guardarBorradorDePilarAccion).not.toHaveBeenCalled()
  })

  it("edits a saved draft from its values", async () => {
    render(
      <FormularioDePilar
        modo={{ tipo: "editar", id: ID }}
        inicial={{ nombre: "Liderazgo sereno", nombreCorto: "Sereno", descripcion: "Cómo decide.", peso: "10" }}
        cancelar="/biblioteca/temas/borradores"
      />,
    )
    expect(screen.getByLabelText("Nombre corto")).toHaveValue("Sereno")
    escribir("Peso (%)", "15")
    fireEvent.click(screen.getByRole("button", { name: "Guardar borrador" }))
    await waitFor(() =>
      expect(editarBorradorDePilarAccion).toHaveBeenCalledWith({
        id: ID,
        nombre: "Liderazgo sereno",
        nombreCorto: "Sereno",
        descripcion: "Cómo decide.",
        peso: 15,
      }),
    )
    expect(guardarBorradorDePilarAccion).not.toHaveBeenCalled()
  })

  it("says the server's refusal, and Cancelar is a link back that saves nothing", async () => {
    guardarBorradorDePilarAccion.mockResolvedValueOnce({ ok: false, error: "Esta app es solo para Coni." })
    render(<FormularioDePilar modo={{ tipo: "nuevo", red: "linkedin" }} cancelar={CANCELAR} />)
    llenarTodo()
    fireEvent.click(screen.getByRole("button", { name: "Guardar borrador" }))
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Esta app es solo para Coni."))
    expect(screen.getByRole("link", { name: "Cancelar" })).toHaveAttribute("href", CANCELAR)
  })

  it("labels every field and explains the short name and the weight", () => {
    render(<FormularioDePilar modo={{ tipo: "nuevo", red: "linkedin" }} cancelar={CANCELAR} />)
    expect(screen.getByLabelText("Nombre corto")).toHaveAccessibleDescription("Es el texto del botón en Temas.")
    expect(screen.getByLabelText("Peso (%)")).toHaveAttribute("inputmode", "decimal")
    expect(screen.getByLabelText("Definición").tagName).toBe("TEXTAREA")
  })
})

describe("FormularioDePilar, the definition's draft (28d)", () => {
  it("brings back the definition of a new pillar of the same network only", async () => {
    const primera = render(<FormularioDePilar modo={{ tipo: "nuevo", red: "linkedin" }} cancelar={CANCELAR} />)
    escribir("Definición", "Cómo decide una líder cuando la IA acelera todo.")
    primera.unmount()

    const otra = render(<FormularioDePilar modo={{ tipo: "nuevo", red: "instagram" }} cancelar={CANCELAR} />)
    expect(screen.queryByText(TEXTOS_DEL_BORRADOR.recuperado)).toBeNull()
    otra.unmount()

    render(<FormularioDePilar modo={{ tipo: "nuevo", red: "linkedin" }} cancelar={CANCELAR} />)
    await screen.findByText(TEXTOS_DEL_BORRADOR.recuperado)
    fireEvent.click(screen.getByRole("button", { name: TEXTOS_DEL_BORRADOR.usar }))
    expect(screen.getByLabelText("Definición")).toHaveValue("Cómo decide una líder cuando la IA acelera todo.")
    expect(screen.getByLabelText("Definición")).toHaveFocus()
    expect(guardarBorradorDePilarAccion).not.toHaveBeenCalled()
  })

  it("clears the draft once the pillar is saved, and keeps it when the save fails", async () => {
    const CLAVE = claveDeBorrador("pilar-definicion", "nuevo-linkedin")
    guardarBorradorDePilarAccion.mockResolvedValueOnce({ ok: false, error: "No pude guardar el borrador." })
    render(<FormularioDePilar modo={{ tipo: "nuevo", red: "linkedin" }} cancelar={CANCELAR} />)
    llenarTodo()
    const boton = screen.getByRole("button", { name: "Guardar borrador" })
    fireEvent.click(boton)
    expect(await screen.findByText("No pude guardar el borrador.")).toBeInTheDocument()
    window.dispatchEvent(new Event("pagehide"))
    expect(window.localStorage.getItem(CLAVE)).not.toBeNull()

    await waitFor(() => expect(boton).not.toHaveAttribute("aria-busy"))
    fireEvent.click(boton)
    await waitFor(() => expect(replace).toHaveBeenCalledWith(DESTINO))
    expect(window.localStorage.getItem(CLAVE)).toBeNull()
  })

  it("keeps the definition she edited while it saved, on what was saved", async () => {
    const CLAVE = claveDeBorrador("pilar-definicion", ID)
    let soltar: (respuesta: Respuesta) => void = () => undefined
    editarBorradorDePilarAccion.mockImplementationOnce(
      () =>
        new Promise<Respuesta>((resolver) => {
          soltar = resolver
        }),
    )
    render(<FormularioDePilar modo={{ tipo: "editar", id: ID }} cancelar={CANCELAR} />)
    llenarTodo()
    fireEvent.click(screen.getByRole("button", { name: "Guardar borrador" }))
    await waitFor(() => expect(editarBorradorDePilarAccion).toHaveBeenCalled())
    escribir("Definición", "Cómo decide una líder cuando la IA acelera todo, sin culpa.")
    await act(async () => soltar({ ok: true, destino: DESTINO }))
    expect(JSON.parse(window.localStorage.getItem(CLAVE) ?? "null")).toMatchObject({
      texto: "Cómo decide una líder cuando la IA acelera todo, sin culpa.",
      base: "Cómo decide una líder cuando la IA acelera todo.",
    })
  })
})
