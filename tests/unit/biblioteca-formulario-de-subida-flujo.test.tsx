import { act, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest"

type R = { ok: true } | { ok: false; error: string }
type Creado =
  | { ok: true; estado: "creado"; materialId: string; subidas: unknown[] }
  | { ok: true; estado: "repetido"; repetidos: Repetido[] }
  | { ok: false; error: string }
type Pedido = { alAvanzar?: (hechos: number, total: number) => void }

const {
  crearMaterialAccion,
  confirmarMaterialAccion,
  descartarMaterialAccion,
  crearAutorAccion,
  crearFuenteAccion,
  subirArchivos,
  push,
  huellaDe,
  HUELLA,
} = vi.hoisted(() => ({
  HUELLA: "a".repeat(64),
  crearMaterialAccion: vi.fn(async (..._: unknown[]): Promise<Creado> => ({ ok: false, error: "sin preparar" })),
  confirmarMaterialAccion: vi.fn(async (..._: unknown[]): Promise<R> => ({ ok: true })),
  descartarMaterialAccion: vi.fn(async (..._: unknown[]): Promise<R> => ({ ok: true })),
  crearAutorAccion: vi.fn(),
  crearFuenteAccion: vi.fn(),
  subirArchivos: vi.fn(async (_: Pedido): Promise<void> => undefined),
  push: vi.fn(),
  huellaDe: vi.fn(async (_: File): Promise<string> => "a".repeat(64)),
}))
vi.mock("@/app/(app)/biblioteca/acciones", () => ({
  revisarEnlaceAccion: async () => ({ ok: true, revision: { clase: "pagina" } }),
  crearMaterialAccion,
  confirmarMaterialAccion,
  descartarMaterialAccion,
  crearAutorAccion,
  crearFuenteAccion,
}))
vi.mock("@/app/(app)/biblioteca/subir/subida-cliente", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/app/(app)/biblioteca/subir/subida-cliente")>()),
  subirArchivos,
}))
vi.mock("@/lib/navegador/huella", () => ({ abrirHuellas: () => ({ de: huellaDe, cerrar: () => {} }) }))
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh: vi.fn(), replace: vi.fn() }) }))

import { FormularioDeSubida } from "@/app/(app)/biblioteca/subir/formulario-de-subida"
import { NO_PUDE_SUBIR } from "@/app/(app)/biblioteca/subir/subida-cliente"
import { TEXTOS_DEL_BORRADOR } from "@/components/borrador-recuperado"
import { ERROR_GENERICO, ERROR_SESION_VENCIDA } from "@/lib/acciones/resultado"
import { FALTA_EL_ARCHIVO, GUARDADO_SIN_INICIAR, NO_ENCONTRE } from "@/lib/dominio/biblioteca/subir"
import { claveDeBorrador } from "@/lib/dominio/borrador"
import type { Repetido } from "@/lib/dominio/material-de-lote/repetidos"
import { TARIFAS } from "./tarifas-de-prueba"

const ID = "11111111-2222-4333-8444-555555555555"
const OTRO_ID = "22222222-2222-4333-8444-555555555555"
const DANIELA = "d1111111-2222-4333-8444-555555555555"
const EVENTO = "e1111111-2222-4333-8444-555555555555"
const FUENTES = [{ id: EVENTO, nombre: "Simposio de Salud Digital", anio: 2025, organizador: null, enlace: null }]
const AUTORES = [{ id: DANIELA, nombre: "Daniela Ruiz", credencial: "investigadora", tipo: "persona", alias: [] }]
const SUBIDAS = [{ orden: 1, url: "https://r2.test/a", tipoContenido: "application/pdf" }]

function elegirArchivos(archivos: File[]) {
  const input = document.querySelector<HTMLInputElement>('input[type="file"][multiple]')
  if (!input) throw new Error("No está el campo de archivos")
  fireEvent.change(input, { target: { files: archivos } })
}

function conUnPdf() {
  const { unmount, rerender } = render(
    <FormularioDeSubida tarifas={TARIFAS} autores={AUTORES} fuentes={FUENTES} encabezado={null} />,
  )
  const pdf = new File(["%PDF-1.4"], "tesis.pdf", { type: "application/pdf" })
  elegirArchivos([pdf])
  fireEvent.change(screen.getByLabelText("Autor"), { target: { value: "Daniela" } })
  fireEvent.click(screen.getByRole("button", { name: "Daniela Ruiz, investigadora" }))
  fireEvent.click(screen.getByRole("radio", { name: "Estudio o libro" }))
  fireEvent.click(screen.getByRole("checkbox", { name: "Este material no contiene datos de pacientes" }))
  return { pdf, unmount, rerender }
}

// jsdom has no object URLs; the thumbnails of the images need one.
Object.assign(URL, { createObjectURL: () => "blob:foto", revokeObjectURL: () => {} })

const subir = () => fireEvent.click(screen.getByRole("button", { name: "Subir" }))

beforeEach(() => {
  vi.clearAllMocks()
  huellaDe.mockImplementation(async () => HUELLA)
  crearMaterialAccion.mockResolvedValue({ ok: true, estado: "creado", materialId: ID, subidas: SUBIDAS })
})

describe("FormularioDeSubida: the upload", () => {
  it("creates the material, puts the file, confirms it and opens the list with the notice", async () => {
    const { pdf } = conUnPdf()
    subir()

    await waitFor(() => expect(push).toHaveBeenCalledWith("/biblioteca?subido=1"))
    expect(crearMaterialAccion).toHaveBeenCalledWith({
      tipo: "documento",
      titulo: "",
      autorId: DANIELA,
      fuenteId: null,
      rol: "evidencia",
      declaracion: true,
      leerPantalla: false,
      subirIgual: false,
      url: "",
      textoPegado: "",
      referencia: "",
      archivos: [{ nombre: "tesis.pdf", tamano: pdf.size, huella: HUELLA }],
    })
    expect(subirArchivos).toHaveBeenCalledWith(expect.objectContaining({ subidas: SUBIDAS, archivos: [pdf] }))
    expect(confirmarMaterialAccion).toHaveBeenCalledWith(ID)
    expect(descartarMaterialAccion).not.toHaveBeenCalled()
  })

  describe("when it was already there", () => {
    const previo = (huella: string): Repetido => ({
      huella,
      enlace: null,
      material_id: OTRO_ID,
      titulo: "Tesis de apego",
      estado: "listo",
      subido_en: "2026-12-03T15:00:00Z",
    })
    const AVISO = "Ya lo subiste el 3 de diciembre como «Tesis de apego»."

    beforeEach(() => {
      crearMaterialAccion.mockResolvedValueOnce({ ok: true, estado: "repetido", repetidos: [previo(HUELLA)] })
      // Only the date is faked: the year of the notice depends on what «today» is.
      vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-28T15:00:00Z") })
      onTestFinished(() => void vi.useRealTimers())
    })

    it("says so in a region that was already there, and sends it only after «Subir igual»", async () => {
      conUnPdf()
      const regiones = [...document.querySelectorAll('[aria-live="polite"]')]
      subir()
      const aviso = await screen.findByText(AVISO)
      expect(regiones).toContain(aviso.closest("[aria-live]"))
      expect(screen.queryByRole("button", { name: "Quitar las repetidas" })).toBeNull()
      expect(subirArchivos).not.toHaveBeenCalled()
      fireEvent.click(screen.getByRole("button", { name: "Subir igual" }))
      expect(screen.getByRole("button", { name: "Subir" })).toHaveFocus()
      await waitFor(() => expect(push).toHaveBeenCalledWith("/biblioteca?subido=1"))
      expect(crearMaterialAccion).toHaveBeenLastCalledWith(expect.objectContaining({ subirIgual: true }))
    })

    it.each([
      ["the file", () => elegirArchivos([new File(["otro"], "otra.pdf")])],
      ["the title", () => fireEvent.change(screen.getByLabelText(/Título/), { target: { value: "Otro" } })],
    ])("forgets the notice when she changes %s", async (_, cambiar) => {
      conUnPdf()
      subir()
      await screen.findByText(AVISO)
      cambiar()
      expect(screen.queryByText(AVISO)).toBeNull()
      expect(screen.queryByRole("button", { name: "Subir igual" })).toBeNull()
    })

    it("does not send it anyway while the Biblioteca is paused", async () => {
      const { rerender } = conUnPdf()
      subir()
      await screen.findByText(AVISO)
      rerender(
        <FormularioDeSubida
          tarifas={TARIFAS}
          autores={AUTORES}
          fuentes={FUENTES}
          encabezado={null}
          pausa="En pausa."
        />,
      )
      const igual = screen.getByRole("button", { name: "Subir igual" })
      expect(igual).toHaveAttribute("aria-disabled", "true")
      expect(igual).toHaveAccessibleDescription("En pausa.")
      fireEvent.click(igual)
      expect(crearMaterialAccion).toHaveBeenCalledTimes(1)
    })

    it("names the photos that were already there and takes only those out", async () => {
      conUnPdf()
      const fotos = ["uno.png", "dos.png", "tres.png"].map((nombre) => new File([nombre], nombre))
      huellaDe.mockImplementation(async ({ name }) => (name === "dos.png" ? HUELLA : name.charAt(0).repeat(64)))
      elegirArchivos(fotos)
      subir()
      expect(await screen.findByText("Ya subiste 1 de estas 3 fotos: dos.png.")).toBeInTheDocument()

      fireEvent.click(screen.getByRole("button", { name: "Quitar las repetidas" }))
      expect(screen.queryByText(/Ya subiste/)).toBeNull()
      expect(screen.getByRole("button", { name: "Subir" })).toHaveFocus()
      subir()
      await waitFor(() => expect(push).toHaveBeenCalledWith("/biblioteca?subido=1"))
      expect(subirArchivos).toHaveBeenCalledWith(expect.objectContaining({ archivos: [fotos[0], fotos[2]] }))
      expect(crearMaterialAccion).toHaveBeenLastCalledWith(expect.objectContaining({ subirIgual: false }))
    })

    it("offers no way to take them out when every photo was there", async () => {
      conUnPdf()
      elegirArchivos([new File(["a"], "uno.png"), new File(["a"], "dos.png")])
      subir()
      expect(await screen.findByText("Ya subiste estas 2 fotos.")).toBeInTheDocument()
      expect(screen.queryByRole("button", { name: "Quitar las repetidas" })).toBeNull()
      expect(screen.getByRole("button", { name: "Subir igual" })).toBeInTheDocument()
    })
  })

  it("sends the event she chose with the material", async () => {
    conUnPdf()
    fireEvent.click(screen.getByRole("button", { name: "Elegir evento" }))
    fireEvent.click(screen.getByRole("button", { name: "Simposio de Salud Digital (2025)" }))
    subir()
    await waitFor(() => expect(push).toHaveBeenCalledWith("/biblioteca?subido=1"))
    expect(crearMaterialAccion).toHaveBeenCalledWith(expect.objectContaining({ fuenteId: EVENTO }))
  })

  it("says which file is going up, and hides Cancelar while it does", async () => {
    let soltar: () => void = () => undefined
    subirArchivos.mockImplementationOnce(async ({ alAvanzar }) => {
      alAvanzar?.(0, 1)
      await new Promise<void>((resolver) => {
        soltar = resolver
      })
    })
    conUnPdf()
    subir()

    expect(await screen.findByText("Subiendo 1 de 1")).toBeInTheDocument()
    expect(screen.queryByRole("link", { name: "Cancelar" })).toBeNull()
    soltar()
    await waitFor(() => expect(push).toHaveBeenCalledWith("/biblioteca?subido=1"))
  })

  it("keeps the way back inactive while uploading and warns before the tab closes", async () => {
    let soltar: () => void = () => undefined
    subirArchivos.mockImplementationOnce(
      () =>
        new Promise<void>((resolver) => {
          soltar = resolver
        }),
    )
    conUnPdf()
    const enReposo = new Event("beforeunload", { cancelable: true })
    window.dispatchEvent(enReposo)
    expect(enReposo.defaultPrevented).toBe(false)
    expect(screen.getByRole("link", { name: "Volver a Biblioteca" })).toHaveAttribute("href", "/biblioteca")

    subir()
    await waitFor(() => expect(subirArchivos).toHaveBeenCalled())
    const volver = screen.getByRole("link", { name: "Volver a Biblioteca" })
    expect(volver).toHaveAttribute("aria-disabled", "true")
    expect(volver).not.toHaveAttribute("href")
    const subiendo = new Event("beforeunload", { cancelable: true })
    window.dispatchEvent(subiendo)
    expect(subiendo.defaultPrevented).toBe(true)

    soltar()
    await waitFor(() => expect(push).toHaveBeenCalledWith("/biblioteca?subido=1"))
  })

  it("does not navigate when the screen is gone before the upload ends", async () => {
    let soltar: () => void = () => undefined
    subirArchivos.mockImplementationOnce(
      () =>
        new Promise<void>((resolver) => {
          soltar = resolver
        }),
    )
    const pantalla = conUnPdf()
    subir()
    await waitFor(() => expect(subirArchivos).toHaveBeenCalled())
    pantalla.unmount()
    soltar()
    await waitFor(() => expect(confirmarMaterialAccion).toHaveBeenCalledWith(ID))
    await new Promise((resolver) => setTimeout(resolver, 0))
    expect(push).not.toHaveBeenCalled()
  })

  it("throws the material away when a file fails to go up, says which one and stays", async () => {
    subirArchivos.mockRejectedValueOnce(new Error("No pude subir tesis.pdf. Revisa tu conexión e inténtalo de nuevo."))
    conUnPdf()
    subir()

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "No pude subir tesis.pdf. Revisa tu conexión e inténtalo de nuevo.",
    )
    expect(descartarMaterialAccion).toHaveBeenCalledWith(ID)
    expect(confirmarMaterialAccion).not.toHaveBeenCalled()
    expect(push).not.toHaveBeenCalled()
    expect(screen.getByRole("link", { name: "Cancelar" })).toBeInTheDocument()
  })

  it("throws the material away when the signed uploads do not match its files, in Coni's words", async () => {
    subirArchivos.mockRejectedValueOnce(new Error(NO_PUDE_SUBIR))
    conUnPdf()
    subir()

    expect(await screen.findByRole("alert")).toHaveTextContent(NO_PUDE_SUBIR)
    expect(descartarMaterialAccion).toHaveBeenCalledWith(ID)
    expect(confirmarMaterialAccion).not.toHaveBeenCalled()
  })

  it("says why when the confirmation is refused, and stays", async () => {
    confirmarMaterialAccion.mockResolvedValueOnce({ ok: false, error: "Ese archivo pesa más de 2 GB." })
    conUnPdf()
    subir()
    expect(await screen.findByRole("alert")).toHaveTextContent("Ese archivo pesa más de 2 GB.")
    expect(push).not.toHaveBeenCalled()
  })

  it("retries only the confirmation after it failed, so the material is never created twice", async () => {
    confirmarMaterialAccion.mockResolvedValueOnce({ ok: false, error: ERROR_GENERICO })
    conUnPdf()
    subir()
    expect(await screen.findByText(ERROR_GENERICO)).toBeInTheDocument()

    subir()
    await waitFor(() => expect(push).toHaveBeenCalledWith("/biblioteca?subido=1"))
    expect(crearMaterialAccion).toHaveBeenCalledTimes(1)
    expect(subirArchivos).toHaveBeenCalledTimes(1)
    expect(confirmarMaterialAccion.mock.calls).toEqual([[ID], [ID]])
  })

  it("opens the list when the material was saved but did not start, where its own Reintentar takes over", async () => {
    confirmarMaterialAccion.mockResolvedValueOnce({ ok: false, error: GUARDADO_SIN_INICIAR })
    conUnPdf()
    subir()
    await waitFor(() => expect(push).toHaveBeenCalledWith("/biblioteca"))
    expect(push).not.toHaveBeenCalledWith("/biblioteca?subido=1")
  })

  it("starts over when the confirmation threw the material away", async () => {
    confirmarMaterialAccion.mockResolvedValueOnce({ ok: false, error: FALTA_EL_ARCHIVO })
    conUnPdf()
    subir()
    expect(await screen.findByText(FALTA_EL_ARCHIVO)).toBeInTheDocument()

    subir()
    await waitFor(() => expect(push).toHaveBeenCalledWith("/biblioteca?subido=1"))
    expect(crearMaterialAccion).toHaveBeenCalledTimes(2)
  })

  it("starts over when the confirmation no longer finds the material", async () => {
    confirmarMaterialAccion.mockResolvedValueOnce({ ok: false, error: NO_ENCONTRE })
    conUnPdf()
    subir()
    expect(await screen.findByText(NO_ENCONTRE)).toBeInTheDocument()

    subir()
    await waitFor(() => expect(push).toHaveBeenCalledWith("/biblioteca?subido=1"))
    expect(crearMaterialAccion).toHaveBeenCalledTimes(2)
  })

  it("discards the created material and creates the one she now sees when she changes the files after a failed confirm", async () => {
    confirmarMaterialAccion.mockResolvedValueOnce({ ok: false, error: ERROR_GENERICO })
    conUnPdf()
    subir()
    expect(await screen.findByText(ERROR_GENERICO)).toBeInTheDocument()

    const otro = new File(["%PDF-1.7 otro"], "otra-tesis.pdf", { type: "application/pdf" })
    elegirArchivos([otro])
    crearMaterialAccion.mockResolvedValueOnce({ ok: true, estado: "creado", materialId: OTRO_ID, subidas: SUBIDAS })
    subir()

    await waitFor(() => expect(push).toHaveBeenCalledWith("/biblioteca?subido=1"))
    expect(descartarMaterialAccion).toHaveBeenCalledWith(ID)
    expect(crearMaterialAccion).toHaveBeenCalledTimes(2)
    expect(crearMaterialAccion).toHaveBeenLastCalledWith(
      expect.objectContaining({ archivos: [{ nombre: "otra-tesis.pdf", tamano: otro.size, huella: HUELLA }] }),
    )
    expect(subirArchivos).toHaveBeenLastCalledWith(expect.objectContaining({ archivos: [otro] }))
    expect(confirmarMaterialAccion.mock.calls).toEqual([[ID], [OTRO_ID]])
  })

  it("discards the created material and sends the new title when she edits it after a failed confirm", async () => {
    confirmarMaterialAccion.mockResolvedValueOnce({ ok: false, error: ERROR_GENERICO })
    conUnPdf()
    subir()
    expect(await screen.findByText(ERROR_GENERICO)).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText(/Título/), { target: { value: "Tesis sobre el apego" } })
    crearMaterialAccion.mockResolvedValueOnce({ ok: true, estado: "creado", materialId: OTRO_ID, subidas: SUBIDAS })
    subir()

    await waitFor(() => expect(push).toHaveBeenCalledWith("/biblioteca?subido=1"))
    expect(descartarMaterialAccion).toHaveBeenCalledTimes(1)
    expect(descartarMaterialAccion).toHaveBeenCalledWith(ID)
    expect(crearMaterialAccion).toHaveBeenLastCalledWith(expect.objectContaining({ titulo: "Tesis sobre el apego" }))
    expect(confirmarMaterialAccion.mock.calls).toEqual([[ID], [OTRO_ID]])
  })

  it("logs a discard that fails after an edit and still creates the new material", async () => {
    const consola = vi.spyOn(console, "error").mockImplementation(() => undefined)
    confirmarMaterialAccion.mockResolvedValueOnce({ ok: false, error: ERROR_GENERICO })
    descartarMaterialAccion.mockResolvedValueOnce({ ok: false, error: ERROR_GENERICO })
    conUnPdf()
    subir()
    expect(await screen.findByText(ERROR_GENERICO)).toBeInTheDocument()

    fireEvent.click(screen.getByRole("radio", { name: "Referente" }))
    crearMaterialAccion.mockResolvedValueOnce({ ok: true, estado: "creado", materialId: OTRO_ID, subidas: SUBIDAS })
    subir()

    await waitFor(() => expect(push).toHaveBeenCalledWith("/biblioteca?subido=1"))
    expect(consola).toHaveBeenCalledWith(expect.stringContaining(ID), ERROR_GENERICO)
    expect(crearMaterialAccion).toHaveBeenCalledTimes(2)
  })

  it("sends once when Subir is tapped twice before the screen answers", async () => {
    conUnPdf()
    const boton = screen.getByRole("button", { name: "Subir" })
    act(() => {
      boton.click()
      boton.click()
    })
    await waitFor(() => expect(push).toHaveBeenCalledWith("/biblioteca?subido=1"))
    expect(crearMaterialAccion).toHaveBeenCalledTimes(1)
  })

  it("says the generic notice when an action does not answer at all", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined)
    crearMaterialAccion.mockRejectedValueOnce(new TypeError("Failed to fetch"))
    conUnPdf()
    subir()
    expect(await screen.findByRole("alert")).toHaveTextContent("Algo falló de nuestro lado.")
    expect(subirArchivos).not.toHaveBeenCalled()
  })

  it("goes back to sign in when the session ended", async () => {
    crearMaterialAccion.mockResolvedValueOnce({ ok: false, error: ERROR_SESION_VENCIDA })
    conUnPdf()
    subir()
    await waitFor(() => expect(push).toHaveBeenCalledWith("/ingreso"))
    expect(subirArchivos).not.toHaveBeenCalled()
  })
})

describe("FormularioDeSubida, drafts (28d)", () => {
  const ENTRADA = claveDeBorrador("subida-entrada", "nuevo")
  const TRANSCRIPCION = claveDeBorrador("subida-transcripcion", "nuevo")
  const ENLACE = "https://youtu.be/z2TSHNK8fY8"
  // Issue #166: a YouTube video is accepted only with a transcript of two or more clocked lines.
  const PEGADO = "0:00\nHola a todos.\n0:05\nGracias por venir."
  const entrada = () => screen.getByLabelText("Pega un enlace o elige un archivo")

  function llenarYoutube() {
    fireEvent.change(entrada(), { target: { value: ENLACE } })
    fireEvent.change(screen.getByLabelText("Transcripción del video"), { target: { value: PEGADO } })
    fireEvent.change(screen.getByLabelText("Autor"), { target: { value: "Daniela" } })
    fireEvent.click(screen.getByRole("button", { name: "Daniela Ruiz, investigadora" }))
    fireEvent.click(screen.getByRole("radio", { name: "Estudio o libro" }))
    fireEvent.click(screen.getByRole("checkbox", { name: "Este material no contiene datos de pacientes" }))
  }

  it("brings back the link, then the transcription it needs, each on «Usarlo»", async () => {
    const primera = render(
      <FormularioDeSubida tarifas={TARIFAS} autores={AUTORES} fuentes={FUENTES} encabezado={null} />,
    )
    fireEvent.change(entrada(), { target: { value: ENLACE } })
    fireEvent.change(screen.getByLabelText("Transcripción del video"), { target: { value: PEGADO } })
    primera.unmount()

    render(<FormularioDeSubida tarifas={TARIFAS} autores={AUTORES} fuentes={FUENTES} encabezado={null} />)
    await screen.findByText(TEXTOS_DEL_BORRADOR.recuperado)
    fireEvent.click(screen.getByRole("button", { name: TEXTOS_DEL_BORRADOR.usar }))
    expect(entrada()).toHaveValue(ENLACE)
    await screen.findByText(TEXTOS_DEL_BORRADOR.recuperado)
    fireEvent.click(screen.getByRole("button", { name: TEXTOS_DEL_BORRADOR.usar }))
    expect(screen.getByLabelText("Transcripción del video")).toHaveValue(PEGADO)
  })

  it("clears both drafts once the material is saved", async () => {
    crearMaterialAccion.mockResolvedValue({ ok: true, estado: "creado", materialId: ID, subidas: [] })
    render(<FormularioDeSubida tarifas={TARIFAS} autores={AUTORES} fuentes={FUENTES} encabezado={null} />)
    llenarYoutube()
    window.dispatchEvent(new Event("pagehide"))
    expect(window.localStorage.getItem(ENTRADA)).not.toBeNull()
    expect(window.localStorage.getItem(TRANSCRIPCION)).not.toBeNull()
    subir()
    await waitFor(() => expect(push).toHaveBeenCalledWith("/biblioteca?subido=1"))
    expect(window.localStorage.getItem(ENTRADA)).toBeNull()
    expect(window.localStorage.getItem(TRANSCRIPCION)).toBeNull()
  })

  it("clears both drafts when the material is kept but could not start", async () => {
    crearMaterialAccion.mockResolvedValue({ ok: true, estado: "creado", materialId: ID, subidas: [] })
    confirmarMaterialAccion.mockResolvedValueOnce({ ok: false, error: GUARDADO_SIN_INICIAR })
    render(<FormularioDeSubida tarifas={TARIFAS} autores={AUTORES} fuentes={FUENTES} encabezado={null} />)
    llenarYoutube()
    window.dispatchEvent(new Event("pagehide"))
    expect(window.localStorage.getItem(ENTRADA)).not.toBeNull()
    subir()
    await waitFor(() => expect(push).toHaveBeenCalledWith("/biblioteca"))
    expect(window.localStorage.getItem(ENTRADA)).toBeNull()
    expect(window.localStorage.getItem(TRANSCRIPCION)).toBeNull()
  })

  it("keeps what she typed after Subir as the next draft, on an empty form", async () => {
    crearMaterialAccion.mockResolvedValue({ ok: true, estado: "creado", materialId: ID, subidas: [] })
    let soltar: (resultado: R) => void = () => undefined
    confirmarMaterialAccion.mockImplementationOnce(
      () =>
        new Promise<R>((resolver) => {
          soltar = resolver
        }),
    )
    render(<FormularioDeSubida tarifas={TARIFAS} autores={AUTORES} fuentes={FUENTES} encabezado={null} />)
    llenarYoutube()
    subir()
    await waitFor(() => expect(confirmarMaterialAccion).toHaveBeenCalled())
    fireEvent.change(screen.getByLabelText("Transcripción del video"), {
      target: { value: `${PEGADO}\n0:09\nY todas.` },
    })
    await act(async () => soltar({ ok: true }))
    await waitFor(() => expect(push).toHaveBeenCalledWith("/biblioteca?subido=1"))
    expect(window.localStorage.getItem(ENTRADA)).toBeNull()
    expect(JSON.parse(window.localStorage.getItem(TRANSCRIPCION) ?? "null")).toMatchObject({
      texto: `${PEGADO}\n0:09\nY todas.`,
      base: "",
    })
  })

  it("keeps the drafts when the material could not be created", async () => {
    crearMaterialAccion.mockResolvedValue({ ok: false, error: "No pude guardar el material." })
    render(<FormularioDeSubida tarifas={TARIFAS} autores={AUTORES} fuentes={FUENTES} encabezado={null} />)
    llenarYoutube()
    subir()
    expect(await screen.findByText("No pude guardar el material.")).toBeInTheDocument()
    window.dispatchEvent(new Event("pagehide"))
    expect(window.localStorage.getItem(ENTRADA)).not.toBeNull()
    expect(window.localStorage.getItem(TRANSCRIPCION)).not.toBeNull()
  })
})
