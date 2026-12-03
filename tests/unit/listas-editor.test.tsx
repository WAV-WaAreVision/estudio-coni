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

import { EditorDeLista } from "@/app/(app)/ajustes/listas/[clave]/editor-de-lista"
import { TEXTOS_DE_LISTAS, vistaDeLista } from "@/lib/dominio/listas"
import type { ValorGuardado } from "@/lib/dominio/vocabulario"

const GANCHO: ValorGuardado[] = [
  { valor: "escena", etiqueta: "Escena" },
  { valor: "mito", etiqueta: "Mito", descripcion: "Una creencia." },
  { valor: "rima", etiqueta: "Rima", retirado: true },
]
const EMOCION: ValorGuardado[] = [
  { valor: "agobio", etiqueta: "Agobio", grupo: "problema", activacion: "alta" },
  { valor: "informativa", etiqueta: "Informativa", grupo: "respaldo" },
]

function fila(etiqueta: string): HTMLElement {
  const encontrada = screen
    .getAllByRole("listitem")
    .find((li) => within(li).queryByText(etiqueta, { exact: true }) !== null)
  if (!encontrada) throw new Error(`Sin fila ${etiqueta}`)
  return encontrada
}

beforeEach(() => {
  for (const accion of Object.values(acciones)) accion.mockClear()
})

describe("EditorDeLista", () => {
  it("retires a value only after saying what it keeps", async () => {
    render(
      <EditorDeLista
        clave="gancho"
        lista="gancho"
        revision={0}
        vista={vistaDeLista("gancho", GANCHO, null, { mito: 2 })}
        conGrupos={false}
        admiteNuevos
      />,
    )
    fireEvent.click(within(fila("Mito")).getByRole("button", { name: "Retirar" }))
    expect(
      within(fila("Mito")).getByText(
        "¿Retiro «Mito»? 2 etiquetas lo conservan y no van a tu revisión semanal. Se aplica al publicar.",
      ),
    ).toBeVisible()
    expect(acciones.cambiarListaAccion).not.toHaveBeenCalled()
    fireEvent.click(within(fila("Mito")).getByRole("button", { name: "Retirar" }))
    await waitFor(() =>
      expect(acciones.cambiarListaAccion).toHaveBeenCalledWith({
        clave: "gancho",
        revision: 0,
        operacion: { accion: "retira", valor: "mito" },
      }),
    )
  })

  it("sends the draft it shows, so a tab that fell behind is refused", async () => {
    const borrador = {
      valores: [
        { valor: "escena", etiqueta: "Escena" },
        { valor: "mito", etiqueta: "Mito", descripcion: "Una creencia.", retirado: true },
        { valor: "rima", etiqueta: "Rima", retirado: true },
      ],
      cambios: [{ accion: "retira" as const, valor: "mito", destino: null }],
    }
    render(
      <EditorDeLista
        clave="gancho"
        lista="gancho"
        revision={1}
        vista={vistaDeLista("gancho", GANCHO, borrador, {})}
        conGrupos={false}
        admiteNuevos
      />,
    )
    expect(within(fila("Mito")).getByText(TEXTOS_DE_LISTAS.seRetira)).toBeVisible()
    fireEvent.click(within(fila("Escena")).getByRole("button", { name: "Retirar" }))
    fireEvent.click(within(fila("Escena")).getByRole("button", { name: "Retirar" }))
    await waitFor(() =>
      expect(acciones.cambiarListaAccion).toHaveBeenCalledWith({
        clave: "gancho",
        revision: 1,
        operacion: { accion: "retira", valor: "escena" },
      }),
    )
  })

  it("fuses a value into the one she chooses, after saying how many tags move", async () => {
    render(
      <EditorDeLista
        clave="gancho"
        lista="gancho"
        revision={0}
        vista={vistaDeLista("gancho", GANCHO, null, { mito: 1 })}
        conGrupos={false}
        admiteNuevos
      />,
    )
    fireEvent.click(within(fila("Mito")).getByRole("button", { name: TEXTOS_DE_LISTAS.fusionar }))
    fireEvent.change(within(fila("Mito")).getByLabelText("Fusionar «Mito» con"), { target: { value: "escena" } })
    expect(
      within(fila("Mito")).getByText("¿Fusiono «Mito» con «Escena»? Al publicar: 1 etiqueta pasa a «Escena»."),
    ).toBeVisible()
    fireEvent.click(within(fila("Mito")).getByRole("button", { name: "Fusionar" }))
    await waitFor(() =>
      expect(acciones.cambiarListaAccion).toHaveBeenCalledWith({
        clave: "gancho",
        revision: 0,
        operacion: { accion: "fusiona", valor: "mito", destino: "escena" },
      }),
    )
  })

  it("edits a value's name and description into the draft", async () => {
    render(
      <EditorDeLista
        clave="gancho"
        lista="gancho"
        revision={0}
        vista={vistaDeLista("gancho", GANCHO, null, {})}
        conGrupos={false}
        admiteNuevos
      />,
    )
    fireEvent.click(within(fila("Mito")).getByRole("button", { name: "Editar" }))
    const formulario = screen.getByRole("form", { name: "Editar Mito" })
    expect(within(formulario).getByLabelText("Descripción")).toHaveValue("Una creencia.")
    fireEvent.change(within(formulario).getByLabelText("Nombre"), { target: { value: "Mito común" } })
    fireEvent.click(within(formulario).getByRole("button", { name: TEXTOS_DE_LISTAS.guardarEnCambios }))
    await waitFor(() =>
      expect(acciones.cambiarListaAccion).toHaveBeenCalledWith({
        clave: "gancho",
        revision: 0,
        operacion: { accion: "edita", valor: "mito", etiqueta: "Mito común", descripcion: "Una creencia." },
      }),
    )
  })

  it("adds an emotion only with its group", async () => {
    render(
      <EditorDeLista
        clave="emocion"
        lista="emocion"
        revision={0}
        vista={vistaDeLista("emocion", EMOCION, null, {})}
        conGrupos
        admiteNuevos
      />,
    )
    fireEvent.click(screen.getByRole("button", { name: TEXTOS_DE_LISTAS.agregar }))
    const formulario = screen.getByRole("form", { name: TEXTOS_DE_LISTAS.agregar })
    fireEvent.change(within(formulario).getByLabelText("Nombre"), { target: { value: "Ternura" } })
    fireEvent.click(within(formulario).getByRole("button", { name: TEXTOS_DE_LISTAS.agregarACambios }))
    expect(within(formulario).getByText(TEXTOS_DE_LISTAS.faltaGrupo)).toBeVisible()
    expect(acciones.cambiarListaAccion).not.toHaveBeenCalled()
    fireEvent.change(within(formulario).getByLabelText("Grupo"), { target: { value: "solucion" } })
    fireEvent.change(within(formulario).getByLabelText("Activación"), { target: { value: "baja" } })
    fireEvent.click(within(formulario).getByRole("button", { name: TEXTOS_DE_LISTAS.agregarACambios }))
    await waitFor(() =>
      expect(acciones.cambiarListaAccion).toHaveBeenCalledWith({
        clave: "emocion",
        revision: 0,
        operacion: { accion: "agrega", etiqueta: "Ternura", descripcion: "", grupo: "solucion", activacion: "baja" },
      }),
    )
  })

  it("keeps protected values and closed lists out of reach", () => {
    render(
      <EditorDeLista
        clave="emocion"
        lista="emocion"
        revision={0}
        vista={vistaDeLista("emocion", EMOCION, null, {})}
        conGrupos
        admiteNuevos={false}
      />,
    )
    expect(within(fila("Informativa")).queryByRole("button", { name: "Retirar" })).toBeNull()
    expect(within(fila("Informativa")).getByRole("button", { name: "Editar" })).toBeVisible()
    expect(screen.queryByRole("button", { name: TEXTOS_DE_LISTAS.agregar })).toBeNull()
  })

  it("shows retired values last, muted and without actions", () => {
    render(
      <EditorDeLista
        clave="gancho"
        lista="gancho"
        revision={0}
        vista={vistaDeLista("gancho", GANCHO, null, {})}
        conGrupos={false}
        admiteNuevos
      />,
    )
    expect(screen.getAllByRole("listitem").at(-1)).toHaveTextContent("Rima")
    expect(within(fila("Rima")).getByText(TEXTOS_DE_LISTAS.retirado)).toBeVisible()
    expect(within(fila("Rima")).queryByRole("button")).toBeNull()
  })
})
