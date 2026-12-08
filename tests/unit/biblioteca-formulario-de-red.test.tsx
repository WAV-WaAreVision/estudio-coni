import { act, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"

type Respuesta = { ok: true; destino: string } | { ok: false; error: string }

const { guardarBorradorDeRedAccion, editarBorradorDeRedAccion } = vi.hoisted(() => ({
  guardarBorradorDeRedAccion: vi.fn(
    async (..._: unknown[]): Promise<Respuesta> => ({ ok: true, destino: "/biblioteca/temas?aviso=red-guardada" }),
  ),
  editarBorradorDeRedAccion: vi.fn(
    async (..._: unknown[]): Promise<Respuesta> => ({ ok: true, destino: "/biblioteca/temas?aviso=red-guardada" }),
  ),
}))
const { replace } = vi.hoisted(() => ({ replace: vi.fn() }))
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace }) }))
vi.mock("@/app/(app)/biblioteca/temas/borradores/acciones", () => ({
  guardarBorradorDeRedAccion,
  editarBorradorDeRedAccion,
}))

import { FormularioDeRed } from "@/app/(app)/biblioteca/temas/formulario-de-red"
import { TEXTOS_DEL_BORRADOR } from "@/components/borrador-recuperado"
import { FALTA_NOMBRE_DE_RED } from "@/lib/dominio/biblioteca/borradores"
import { claveDeBorrador } from "@/lib/dominio/borrador"

const ID = "11111111-2222-4333-8444-555555555555"

beforeEach(() => vi.clearAllMocks())

describe("FormularioDeRed", () => {
  it("saves a network with only its name; the three notes are optional and multi-line", async () => {
    render(<FormularioDeRed modo={{ tipo: "nuevo" }} cancelar="/biblioteca/temas" />)
    for (const etiqueta of ["Manual (opcional)", "Receta (opcional)", "Conexión (opcional)"]) {
      expect(screen.getByLabelText(etiqueta).tagName).toBe("TEXTAREA")
    }
    expect(screen.getByLabelText("Conexión (opcional)")).toHaveAccessibleDescription(
      "Qué cuenta usar para publicar. No escribas contraseñas aquí.",
    )
    fireEvent.change(screen.getByLabelText("Nombre"), { target: { value: " TikTok " } })
    fireEvent.click(screen.getByRole("button", { name: "Guardar borrador" }))
    await waitFor(() =>
      expect(guardarBorradorDeRedAccion).toHaveBeenCalledWith({
        nombre: "TikTok",
        manual: "",
        receta: "",
        conexion: "",
      }),
    )
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/biblioteca/temas?aviso=red-guardada"))
  })

  it("says a missing name and focuses it", () => {
    render(<FormularioDeRed modo={{ tipo: "nuevo" }} cancelar="/biblioteca/temas" />)
    fireEvent.click(screen.getByRole("button", { name: "Guardar borrador" }))
    expect(screen.getByRole("alert")).toHaveTextContent(FALTA_NOMBRE_DE_RED)
    expect(screen.getByLabelText("Nombre")).toHaveFocus()
    expect(guardarBorradorDeRedAccion).not.toHaveBeenCalled()
  })

  it("edits a saved network draft from its values", async () => {
    render(
      <FormularioDeRed
        modo={{ tipo: "editar", id: ID }}
        inicial={{ nombre: "TikTok", manual: "Videos cortos.", receta: "", conexion: "" }}
        cancelar="/biblioteca/temas/borradores"
      />,
    )
    expect(screen.getByLabelText("Manual (opcional)")).toHaveValue("Videos cortos.")
    fireEvent.change(screen.getByLabelText("Receta (opcional)"), { target: { value: "Un gancho y tres pasos." } })
    fireEvent.click(screen.getByRole("button", { name: "Guardar borrador" }))
    await waitFor(() =>
      expect(editarBorradorDeRedAccion).toHaveBeenCalledWith({
        id: ID,
        nombre: "TikTok",
        manual: "Videos cortos.",
        receta: "Un gancho y tres pasos.",
        conexion: "",
      }),
    )
    expect(screen.getByRole("link", { name: "Cancelar" })).toHaveAttribute("href", "/biblioteca/temas/borradores")
  })
})

describe("FormularioDeRed, drafts (28d)", () => {
  it("brings back the manual and the recipe, never the connection", async () => {
    const primera = render(<FormularioDeRed modo={{ tipo: "nuevo" }} cancelar="/biblioteca/temas" />)
    fireEvent.change(screen.getByLabelText("Manual (opcional)"), { target: { value: "Le habla a líderes." } })
    fireEvent.change(screen.getByLabelText("Receta (opcional)"), { target: { value: "Un video corto." } })
    fireEvent.change(screen.getByLabelText("Conexión (opcional)"), { target: { value: "La cuenta de Coni." } })
    primera.unmount()
    expect(window.localStorage.getItem(claveDeBorrador("red-manual", "nuevo"))).not.toBeNull()
    expect(window.localStorage.getItem(claveDeBorrador("red-conexion", "nuevo"))).toBeNull()
    for (let indice = 0; indice < window.localStorage.length; indice++) {
      expect(window.localStorage.getItem(window.localStorage.key(indice) ?? "")).not.toContain("La cuenta de Coni.")
    }

    render(<FormularioDeRed modo={{ tipo: "nuevo" }} cancelar="/biblioteca/temas" />)
    expect(await screen.findAllByText(TEXTOS_DEL_BORRADOR.recuperado)).toHaveLength(2)
    for (const boton of screen.getAllByRole("button", { name: TEXTOS_DEL_BORRADOR.usar })) fireEvent.click(boton)
    expect(screen.getByLabelText("Manual (opcional)")).toHaveValue("Le habla a líderes.")
    expect(screen.getByLabelText("Receta (opcional)")).toHaveValue("Un video corto.")
    expect(screen.getByLabelText("Conexión (opcional)")).toHaveValue("")
  })

  it("clears both drafts once the network is saved", async () => {
    render(<FormularioDeRed modo={{ tipo: "editar", id: ID }} cancelar="/biblioteca/temas" />)
    fireEvent.change(screen.getByLabelText("Nombre"), { target: { value: "TikTok" } })
    fireEvent.change(screen.getByLabelText("Manual (opcional)"), { target: { value: "Le habla a líderes." } })
    fireEvent.change(screen.getByLabelText("Receta (opcional)"), { target: { value: "Un video corto." } })
    window.dispatchEvent(new Event("pagehide"))
    expect(window.localStorage.getItem(claveDeBorrador("red-manual", ID))).not.toBeNull()
    expect(window.localStorage.getItem(claveDeBorrador("red-receta", ID))).not.toBeNull()
    fireEvent.click(screen.getByRole("button", { name: "Guardar borrador" }))
    await waitFor(() => expect(replace).toHaveBeenCalled())
    expect(window.localStorage.getItem(claveDeBorrador("red-manual", ID))).toBeNull()
    expect(window.localStorage.getItem(claveDeBorrador("red-receta", ID))).toBeNull()
  })

  it("keeps the drafts when the save fails", async () => {
    guardarBorradorDeRedAccion.mockResolvedValueOnce({ ok: false, error: "No pude guardar la red." })
    render(<FormularioDeRed modo={{ tipo: "nuevo" }} cancelar="/biblioteca/temas" />)
    fireEvent.change(screen.getByLabelText("Nombre"), { target: { value: "TikTok" } })
    fireEvent.change(screen.getByLabelText("Manual (opcional)"), { target: { value: "Le habla a líderes." } })
    fireEvent.click(screen.getByRole("button", { name: "Guardar borrador" }))
    expect(await screen.findByText("No pude guardar la red.")).toBeInTheDocument()
    window.dispatchEvent(new Event("pagehide"))
    expect(window.localStorage.getItem(claveDeBorrador("red-manual", "nuevo"))).not.toBeNull()
  })

  it("keeps the recipe she edited while it saved, on what was saved", async () => {
    let soltar: (respuesta: Respuesta) => void = () => undefined
    editarBorradorDeRedAccion.mockImplementationOnce(
      () =>
        new Promise<Respuesta>((resolver) => {
          soltar = resolver
        }),
    )
    render(<FormularioDeRed modo={{ tipo: "editar", id: ID }} cancelar="/biblioteca/temas" />)
    fireEvent.change(screen.getByLabelText("Nombre"), { target: { value: "TikTok" } })
    fireEvent.change(screen.getByLabelText("Receta (opcional)"), { target: { value: "Un video corto." } })
    fireEvent.click(screen.getByRole("button", { name: "Guardar borrador" }))
    await waitFor(() => expect(editarBorradorDeRedAccion).toHaveBeenCalled())
    fireEvent.change(screen.getByLabelText("Receta (opcional)"), { target: { value: "Un video corto y claro." } })
    await act(async () => soltar({ ok: true, destino: "/biblioteca/temas?aviso=red-guardada" }))
    expect(JSON.parse(window.localStorage.getItem(claveDeBorrador("red-receta", ID)) ?? "null")).toMatchObject({
      texto: "Un video corto y claro.",
      base: "Un video corto.",
    })
  })
})
