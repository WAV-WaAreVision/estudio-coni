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
import { TEXTOS_DEL_BORRADOR } from "@/components/borrador-recuperado"
import { claveDeBorrador } from "@/lib/dominio/borrador"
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

describe("EditorDeLista, the description's draft (28d)", () => {
  const CLAVE = claveDeBorrador("valor-descripcion", "gancho:mito")
  const TEXTO = "Una creencia que el reel desarma."

  function montarGancho() {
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
  }
  function abrirMito() {
    fireEvent.click(within(fila("Mito")).getByRole("button", { name: TEXTOS_DE_LISTAS.editar }))
    return screen.getByLabelText(TEXTOS_DE_LISTAS.descripcion)
  }
  const botonGuardar = () => screen.getByRole("button", { name: TEXTOS_DE_LISTAS.guardarEnCambios })

  it("brings back the description after she closed the form, without saving", async () => {
    montarGancho()
    fireEvent.change(abrirMito(), { target: { value: TEXTO } })
    fireEvent.click(screen.getByRole("button", { name: TEXTOS_DE_LISTAS.cerrar }))
    expect(window.localStorage.getItem(CLAVE)).not.toBeNull()

    const descripcion = abrirMito()
    expect(descripcion).toHaveValue("Una creencia.")
    await screen.findByText(TEXTOS_DEL_BORRADOR.recuperado)
    fireEvent.click(screen.getByRole("button", { name: TEXTOS_DEL_BORRADOR.usar }))
    expect(descripcion).toHaveValue(TEXTO)
    expect(acciones.cambiarListaAccion).not.toHaveBeenCalled()
  })

  it("keeps the draft when the change is refused and clears it once it is in the draft list", async () => {
    acciones.cambiarListaAccion.mockResolvedValueOnce({ ok: false, error: "La lista cambió." })
    montarGancho()
    fireEvent.change(abrirMito(), { target: { value: TEXTO } })
    fireEvent.click(botonGuardar())
    expect(await screen.findByText("La lista cambió.")).toBeInTheDocument()
    window.dispatchEvent(new Event("pagehide"))
    expect(window.localStorage.getItem(CLAVE)).not.toBeNull()

    await waitFor(() => expect(botonGuardar()).not.toHaveAttribute("aria-busy"))
    fireEvent.click(botonGuardar())
    await waitFor(() => expect(screen.queryByLabelText(TEXTOS_DE_LISTAS.descripcion)).toBeNull())
    expect(window.localStorage.getItem(CLAVE)).toBeNull()
  })

  it("keeps what she typed while it saved as the draft of the saved description", async () => {
    let responder: (respuesta: Respuesta) => void = () => {}
    acciones.cambiarListaAccion.mockImplementationOnce(
      () =>
        new Promise<Respuesta>((resolver) => {
          responder = resolver
        }),
    )
    montarGancho()
    const descripcion = abrirMito()
    fireEvent.change(descripcion, { target: { value: TEXTO } })
    fireEvent.click(botonGuardar())
    await waitFor(() => expect(acciones.cambiarListaAccion).toHaveBeenCalled())
    fireEvent.change(descripcion, { target: { value: `${TEXTO} Y lo cambia.` } })
    responder({ ok: true })
    await waitFor(() => expect(screen.queryByLabelText(TEXTOS_DE_LISTAS.descripcion)).toBeNull())
    expect(JSON.parse(window.localStorage.getItem(CLAVE) ?? "null")).toMatchObject({
      texto: `${TEXTO} Y lo cambia.`,
      base: TEXTO,
    })
  })

  it("puts what she typed while it saved on the description as it was saved, without its outer spaces", async () => {
    let responder: (respuesta: Respuesta) => void = () => {}
    acciones.cambiarListaAccion.mockImplementationOnce(
      () =>
        new Promise<Respuesta>((resolver) => {
          responder = resolver
        }),
    )
    montarGancho()
    const descripcion = abrirMito()
    fireEvent.change(descripcion, { target: { value: `  ${TEXTO}` } })
    fireEvent.click(botonGuardar())
    await waitFor(() => expect(acciones.cambiarListaAccion).toHaveBeenCalled())
    fireEvent.change(descripcion, { target: { value: `  ${TEXTO} Y lo cambia.` } })
    responder({ ok: true })
    await waitFor(() => expect(screen.queryByLabelText(TEXTOS_DE_LISTAS.descripcion)).toBeNull())
    expect(JSON.parse(window.localStorage.getItem(CLAVE) ?? "null")).toMatchObject({ base: TEXTO })
  })

  it("keeps the draft of a value whose key is «nuevo» apart from the add form's", async () => {
    render(
      <EditorDeLista
        clave="gancho"
        lista="gancho"
        revision={0}
        vista={vistaDeLista("gancho", [...GANCHO, { valor: "nuevo", etiqueta: "Nuevo" }], null, {})}
        conGrupos={false}
        admiteNuevos
      />,
    )
    fireEvent.click(within(fila("Nuevo")).getByRole("button", { name: TEXTOS_DE_LISTAS.editar }))
    fireEvent.change(screen.getByLabelText(TEXTOS_DE_LISTAS.descripcion), { target: { value: TEXTO } })
    fireEvent.click(screen.getByRole("button", { name: TEXTOS_DE_LISTAS.cerrar }))
    expect(window.localStorage.getItem(claveDeBorrador("valor-descripcion", "gancho:nuevo"))).not.toBeNull()

    fireEvent.click(screen.getByRole("button", { name: TEXTOS_DE_LISTAS.agregar }))
    expect(screen.getByLabelText(TEXTOS_DE_LISTAS.descripcion)).toHaveValue("")
    await new Promise((listo) => setTimeout(listo, 0))
    expect(screen.queryByText(TEXTOS_DEL_BORRADOR.recuperado)).toBeNull()
    expect(window.localStorage.getItem(claveDeBorrador("valor-descripcion", "gancho:nuevo"))).not.toBeNull()
  })

  it("keeps a new value's description under the list's new value", async () => {
    montarGancho()
    fireEvent.click(screen.getByRole("button", { name: TEXTOS_DE_LISTAS.agregar }))
    fireEvent.change(screen.getByLabelText(TEXTOS_DE_LISTAS.descripcion), { target: { value: TEXTO } })
    fireEvent.click(screen.getByRole("button", { name: TEXTOS_DE_LISTAS.cerrar }))
    expect(window.localStorage.getItem(claveDeBorrador("valor-descripcion", "gancho:+nuevo"))).not.toBeNull()
  })
})
