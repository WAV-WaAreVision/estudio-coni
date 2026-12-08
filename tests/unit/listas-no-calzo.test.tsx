import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"

type Respuesta = { ok: true } | { ok: false; error: string }

const { acciones, push } = vi.hoisted(() => ({
  acciones: {
    cambiarListaAccion: vi.fn(async (..._: unknown[]): Promise<Respuesta> => ({ ok: true })),
    descartarBorradorAccion: vi.fn(async (..._: unknown[]): Promise<Respuesta> => ({ ok: true })),
    publicarListaAccion: vi.fn(async (..._: unknown[]): Promise<Respuesta> => ({ ok: true })),
    volverAVersionAccion: vi.fn(async (..._: unknown[]): Promise<Respuesta> => ({ ok: true })),
    asignarOtrosAccion: vi.fn(async (..._: unknown[]): Promise<Respuesta> => ({ ok: true })),
    confirmarOtrosAccion: vi.fn(async (..._: unknown[]): Promise<Respuesta> => ({ ok: true })),
  },
  push: vi.fn(),
}))
vi.mock("@/app/(app)/ajustes/listas/acciones", () => acciones)
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh: vi.fn(), replace: vi.fn() }) }))

import { GrupoQueNoCalzo } from "@/app/(app)/ajustes/listas/no-calzo/grupo-que-no-calzo"
import { TEXTOS_DEL_BORRADOR } from "@/components/borrador-recuperado"
import { claveDeBorrador } from "@/lib/dominio/borrador"
import { agruparNoCalzo, type FilaNoCalzo, TEXTOS_DE_LISTAS } from "@/lib/dominio/listas"

const M1 = "aaaaaaaa-0000-4000-8000-000000000001"
const M2 = "aaaaaaaa-0000-4000-8000-000000000002"

const fila = (marcaId: string, frase: string): FilaNoCalzo => ({
  marcaId,
  afirmacionId: "11111111-2222-4333-8444-555555555555",
  lista: "dolor",
  red: "instagram",
  marca: "problema",
  redDeMarca: "instagram",
  frase,
  porQue: "ningún dolor de Instagram cubre la salud mental materna",
  texto: "Una idea",
})

const grupo = () => {
  const [primero] = agruparNoCalzo([fila(M1, "depresión posparto"), fila(M2, "ansiedad de crianza")])
  if (!primero) throw new Error("Sin grupo")
  return primero
}

const OPCIONES = [
  { valor: "techo_profesional", etiqueta: "Techo profesional" },
  { valor: "energia_limites", etiqueta: "Energía y límites" },
]

beforeEach(() => {
  for (const accion of Object.values(acciones)) accion.mockClear()
  push.mockClear()
})

describe("GrupoQueNoCalzo", () => {
  it("assigns the chosen marks to an existing value after its confirmation", async () => {
    render(<GrupoQueNoCalzo grupo={grupo()} opciones={OPCIONES} revision={0} />)
    const region = screen.getByRole("region", { name: "Dolor en Instagram" })
    fireEvent.click(within(region).getByRole("checkbox", { name: "depresión posparto" }))
    fireEvent.click(within(region).getByRole("checkbox", { name: "ansiedad de crianza" }))
    expect(within(region).getByText("2 etiquetas elegidas")).toBeVisible()
    fireEvent.click(within(region).getByRole("button", { name: TEXTOS_DE_LISTAS.asignarA }))
    fireEvent.change(within(region).getByLabelText(TEXTOS_DE_LISTAS.asignarA), {
      target: { value: "techo_profesional" },
    })
    expect(
      within(region).getByText("¿Paso 2 etiquetas a «Techo profesional»? Queda anotado como corrección tuya."),
    ).toBeVisible()
    expect(acciones.asignarOtrosAccion).not.toHaveBeenCalled()
    fireEvent.click(within(region).getByRole("button", { name: TEXTOS_DE_LISTAS.asignar }))
    await waitFor(() =>
      expect(acciones.asignarOtrosAccion).toHaveBeenCalledWith({ marcas: [M1, M2], valor: "techo_profesional" }),
    )
  })

  it("keeps the chosen marks in Otro after its confirmation", async () => {
    render(<GrupoQueNoCalzo grupo={grupo()} opciones={OPCIONES} revision={0} />)
    fireEvent.click(screen.getByRole("checkbox", { name: "ansiedad de crianza" }))
    fireEvent.click(screen.getByRole("button", { name: "Otro está bien" }))
    expect(screen.getByText("¿Dejas 1 etiqueta en Otro? Salen de esta lista.")).toBeVisible()
    expect(acciones.confirmarOtrosAccion).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole("button", { name: "Otro está bien" }))
    await waitFor(() => expect(acciones.confirmarOtrosAccion).toHaveBeenCalledWith({ marcas: [M2] }))
  })

  it("creates a value from the first phrase on the draft it rendered and takes her to the list", async () => {
    render(<GrupoQueNoCalzo grupo={grupo()} opciones={OPCIONES} revision={3} />)
    fireEvent.click(screen.getByRole("checkbox", { name: "depresión posparto" }))
    fireEvent.click(screen.getByRole("button", { name: TEXTOS_DE_LISTAS.crearValor }))
    const formulario = screen.getByRole("form", { name: TEXTOS_DE_LISTAS.crearValor })
    expect(within(formulario).getByLabelText("Nombre")).toHaveValue("Depresión posparto")
    fireEvent.click(within(formulario).getByRole("button", { name: TEXTOS_DE_LISTAS.agregarACambios }))
    await waitFor(() =>
      expect(acciones.cambiarListaAccion).toHaveBeenCalledWith({
        clave: "dolor-instagram",
        revision: 3,
        operacion: { accion: "agrega", etiqueta: "Depresión posparto", descripcion: "", marcas: [M1] },
      }),
    )
    await waitFor(() => expect(push).toHaveBeenCalledWith("/ajustes/listas/dolor-instagram"))
  })

  it("shows the refusal and stays when the draft changed since the page rendered", async () => {
    acciones.cambiarListaAccion.mockResolvedValueOnce({ ok: false, error: "Recarga" })
    render(<GrupoQueNoCalzo grupo={grupo()} opciones={OPCIONES} revision={0} />)
    fireEvent.click(screen.getByRole("checkbox", { name: "depresión posparto" }))
    fireEvent.click(screen.getByRole("button", { name: TEXTOS_DE_LISTAS.crearValor }))
    fireEvent.click(screen.getByRole("button", { name: TEXTOS_DE_LISTAS.agregarACambios }))
    expect(await screen.findByText("Recarga")).toBeVisible()
    expect(push).not.toHaveBeenCalled()
  })

  it("offers nothing until a mark is chosen, and links each idea", () => {
    render(<GrupoQueNoCalzo grupo={grupo()} opciones={OPCIONES} revision={0} />)
    expect(screen.queryByRole("button", { name: TEXTOS_DE_LISTAS.crearValor })).toBeNull()
    expect(screen.getAllByRole("link", { name: /^Ver la idea/ })[0]).toHaveAttribute(
      "href",
      "/biblioteca/afirmaciones/11111111-2222-4333-8444-555555555555",
    )
  })
})

describe("GrupoQueNoCalzo, the new value's description draft (28d)", () => {
  const CLAVE = claveDeBorrador("valor-descripcion", "dolor-instagram:+nuevo")
  const TEXTO = "Lo que pesa criar mientras se trabaja."

  function abrirCrear() {
    fireEvent.click(screen.getByRole("button", { name: TEXTOS_DE_LISTAS.crearValor }))
    return within(screen.getByRole("form", { name: TEXTOS_DE_LISTAS.crearValor })).getByLabelText(
      TEXTOS_DE_LISTAS.descripcion,
    )
  }

  it("brings back the description after she closed «Crear valor», and clears it once the value is created", async () => {
    render(<GrupoQueNoCalzo grupo={grupo()} opciones={OPCIONES} revision={0} />)
    fireEvent.click(screen.getByRole("checkbox", { name: "depresión posparto" }))
    fireEvent.change(abrirCrear(), { target: { value: TEXTO } })
    fireEvent.click(screen.getByRole("button", { name: TEXTOS_DE_LISTAS.cerrar }))
    expect(window.localStorage.getItem(CLAVE)).not.toBeNull()

    const descripcion = abrirCrear()
    await screen.findByText(TEXTOS_DEL_BORRADOR.recuperado)
    fireEvent.click(screen.getByRole("button", { name: TEXTOS_DEL_BORRADOR.usar }))
    expect(descripcion).toHaveValue(TEXTO)
    expect(acciones.cambiarListaAccion).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole("button", { name: TEXTOS_DE_LISTAS.agregarACambios }))
    await waitFor(() => expect(push).toHaveBeenCalledWith("/ajustes/listas/dolor-instagram"))
    expect(acciones.cambiarListaAccion).toHaveBeenCalledWith(
      expect.objectContaining({ operacion: expect.objectContaining({ descripcion: TEXTO }) }),
    )
    expect(Object.keys(window.localStorage).filter((k) => k.startsWith("borrador:valor-descripcion:"))).toEqual([])
  })
})
