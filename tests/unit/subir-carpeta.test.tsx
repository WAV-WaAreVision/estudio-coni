import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { GUARDADO_SIN_INICIAR } from "@/lib/dominio/biblioteca/subir"
import { TEXTO_PAUSA_DE_BIBLIOTECA } from "@/lib/dominio/pausas"
import type { ArchivoRevisado } from "@/lib/navegador/revisar-carpeta"

const {
  crearLoteAccion,
  crearMaterialAccion,
  confirmarMaterialAccion,
  subirArchivos,
  revisarCarpeta,
  crearAutorAccion,
  push,
  cerrarHuellas,
  cerrarSubidaAccion,
} = vi.hoisted(() => ({
  crearLoteAccion: vi.fn(),
  crearMaterialAccion: vi.fn(),
  confirmarMaterialAccion: vi.fn(),
  subirArchivos: vi.fn(async () => undefined),
  revisarCarpeta: vi.fn(),
  crearAutorAccion: vi.fn(),
  push: vi.fn(),
  cerrarHuellas: vi.fn(),
  cerrarSubidaAccion: vi.fn(),
}))
vi.mock("@/app/(app)/biblioteca/acciones", () => ({
  crearLoteAccion,
  crearMaterialAccion,
  confirmarMaterialAccion,
  descartarMaterialAccion: vi.fn(async () => ({ ok: true })),
  buscarRepetidosAccion: vi.fn(),
  crearAutorAccion,
  crearFuenteAccion: vi.fn(),
}))
vi.mock("@/app/(app)/biblioteca/carpetas/acciones", () => ({ cerrarSubidaAccion }))
vi.mock("@/app/(app)/biblioteca/subir/subida-cliente", () => ({ subirArchivos }))
vi.mock("@/lib/navegador/huella", () => ({ abrirHuellas: () => ({ de: vi.fn(), cerrar: cerrarHuellas }) }))
vi.mock("@/lib/navegador/revisar-carpeta", async (original) => ({
  ...(await original<typeof import("@/lib/navegador/revisar-carpeta")>()),
  revisarCarpeta,
}))
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh: vi.fn(), replace: vi.fn() }) }))

import { SubirCarpeta } from "@/app/(app)/biblioteca/subir/carpeta/subir-carpeta"

const DANIELA = "d1111111-2222-4333-8444-555555555555"
const LOTE = "10000000-2222-4333-8444-555555555555"
const TARIFAS = {
  transcripcionPorHora: 0.22,
  porGrupoDeImagenes: 0.13,
  porTramo: { min: 0.01, max: 0.07 },
  ficha: { min: 0.02, max: 0.27 },
  vocesMaximo: 0.05,
}

const revisado = (ruta: string, cambios: Partial<ArchivoRevisado> = {}): ArchivoRevisado => ({
  archivo: new File(["x"], ruta),
  ruta,
  tamano: 1,
  tipo: "documento",
  fuera: null,
  huella: "a".repeat(64),
  caracteres: 100,
  segundos: null,
  senal: null,
  previo: null,
  ...cambios,
})

const pantalla = (quedaUsd = 40) =>
  render(
    <SubirCarpeta
      autores={[{ id: DANIELA, nombre: "Daniela Ruiz", credencial: null, tipo: "persona", alias: [] }]}
      fuentes={[]}
      pausa={null}
      tarifas={TARIFAS}
      quedaUsd={quedaUsd}
    />,
  )

const elegirCarpeta = () =>
  fireEvent.change(screen.getByLabelText("Carpeta"), { target: { files: [new File(["x"], "a.pdf")] } })

async function elegir(archivos: ArchivoRevisado[], quedaUsd = 40) {
  revisarCarpeta.mockResolvedValue({ ok: true, archivos })
  pantalla(quedaUsd)
  elegirCarpeta()
  await screen.findByRole("heading", { name: /Listos para subir/ })
}

function responder() {
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "Daniela" } })
  fireEvent.click(screen.getByRole("button", { name: /Daniela Ruiz/ }))
  fireEvent.click(screen.getByRole("radio", { name: /Referente/ }))
  fireEvent.click(screen.getByRole("checkbox", { name: /datos de pacientes/ }))
}

/** Closing the tab: whether the browser would ask first. */
function irse() {
  const evento = new Event("beforeunload", { cancelable: true })
  window.dispatchEvent(evento)
  return evento.defaultPrevented
}

beforeEach(() => {
  vi.clearAllMocks()
  crearLoteAccion.mockResolvedValue({ ok: true, loteId: LOTE })
  cerrarSubidaAccion.mockResolvedValue({ ok: true })
  crearMaterialAccion.mockResolvedValue({ ok: true, estado: "creado", materialId: "m", subidas: [] })
  confirmarMaterialAccion.mockResolvedValue({ ok: true })
})

describe("SubirCarpeta", () => {
  it("holds a file with a patient signal until she opens it and says it is not one", async () => {
    vi.stubGlobal("open", vi.fn())
    URL.createObjectURL = vi.fn(() => "blob:x")
    await elegir([revisado("a.pdf", { senal: { tipo: "rut", pagina: 2 } })])
    expect(screen.getByText("Tiene un RUT en la página 2.")).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: /no es de pacientes/ })).toBeNull()
    fireEvent.click(screen.getByRole("button", { name: "Abrir a.pdf" }))
    fireEvent.click(screen.getByRole("button", { name: "a.pdf no es de pacientes" }))
    expect(screen.getByRole("heading", { name: "Listos para subir (1)" })).toBeInTheDocument()
  })

  it("holds the photos of a folder as one: she sees them all and answers once", async () => {
    const urls = vi.fn(() => "blob:x")
    URL.createObjectURL = urls
    URL.revokeObjectURL = vi.fn()
    const foto = (n: number) =>
      revisado(`Ficha Juana/${n}.jpg`, { tipo: "imagen", senal: { tipo: "nombre_de_carpeta" } })
    await elegir([foto(1), foto(2), foto(3)])
    expect(screen.getByRole("heading", { name: "Revisa estos (3)" })).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: /no son de pacientes/ })).toBeNull()
    fireEvent.click(screen.getByRole("button", { name: "Abrir 3 imágenes de Ficha Juana" }))
    expect(screen.getAllByRole("link", { name: /jpg$/ })).toHaveLength(3)
    // The browser cannot draw the third (a HEIC): she has to open that one. jsdom has no IntersectionObserver, so
    // the other two count when she opens them (fotos-retenidas.test.tsx covers seeing them).
    const [, , tres] = screen.getAllByRole("presentation")
    if (!tres) throw new Error("Faltan las fotos")
    fireEvent.error(tres)
    fireEvent.click(screen.getByRole("link", { name: /1\.jpg$/ }))
    fireEvent.click(screen.getByRole("link", { name: /2\.jpg$/ }))
    expect(screen.queryByRole("button", { name: /no son de pacientes/ })).toBeNull()
    expect(screen.getByText("Para responder, abre antes la foto que no puedo mostrar.")).toBeInTheDocument()
    fireEvent.click(screen.getByRole("link", { name: /3\.jpg$/ }))
    // Closing them does not take back what she saw.
    fireEvent.click(screen.getByRole("button", { name: "Cerrar 3 imágenes de Ficha Juana" }))
    fireEvent.click(screen.getByRole("button", { name: "3 imágenes de Ficha Juana no son de pacientes" }))
    expect(screen.getByRole("heading", { name: "Listos para subir (1)" })).toBeInTheDocument()
    expect(screen.queryByRole("heading", { name: /Revisa estos/ })).toBeNull()
  })

  it("links what she already uploaded to its material, with its date", async () => {
    const previo = {
      huella: "a".repeat(64),
      enlace: null,
      material_id: LOTE,
      titulo: "Apego",
      estado: "fallido",
      subido_en: "2020-03-05T15:00:00Z",
    }
    await elegir([revisado("a.pdf", { previo })])
    expect(screen.getByText(/Ya lo subiste el 5 de marzo de 2020 como «Apego», pero no se pudo/)).toBeInTheDocument()
    const enlace = screen.getByRole("link", { name: /^Ver el que ya está/ })
    expect(enlace).toHaveAttribute("href", `/biblioteca/materiales/${LOTE}`)
    // In its own tab: here she would lose the review.
    expect(enlace).toHaveAttribute("target", "_blank")
  })

  it("closes the fingerprint worker when she leaves, on an error and at the end", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {})
    revisarCarpeta.mockRejectedValueOnce(new Error("x"))
    const { unmount } = pantalla()
    elegirCarpeta()
    expect(await screen.findByRole("alert")).toBeInTheDocument()
    expect(cerrarHuellas).toHaveBeenCalledTimes(1)

    revisarCarpeta.mockReturnValueOnce(new Promise(() => {}))
    elegirCarpeta()
    unmount()
    expect(cerrarHuellas).toHaveBeenCalledTimes(2)
    expect(revisarCarpeta.mock.calls[1]?.[1].cancelada.aborted).toBe(true)
  })

  it("keeps the second folder when the review of the first one ends late", async () => {
    const registro = vi.spyOn(console, "error").mockImplementation(() => {})
    const primera = Promise.withResolvers<unknown>()
    revisarCarpeta.mockReturnValueOnce(primera.promise)
    revisarCarpeta.mockResolvedValueOnce({ ok: true, archivos: [revisado("segunda.pdf")] })
    pantalla()
    elegirCarpeta()
    elegirCarpeta()
    expect(cerrarHuellas).toHaveBeenCalled()
    expect(revisarCarpeta.mock.calls[0]?.[1].cancelada.aborted).toBe(true)
    await screen.findByText("segunda")
    await act(async () => primera.resolve({ ok: true, archivos: [revisado("primera.pdf")] }))
    expect(screen.getByText("segunda")).toBeInTheDocument()
    expect(screen.queryByText("primera")).toBeNull()
    expect(registro).not.toHaveBeenCalled()
  })

  it("asks the browser to warn before leaving only while it uploads", async () => {
    await elegir([revisado("a.pdf")])
    responder()
    expect(irse()).toBe(false)
    const envio = Promise.withResolvers<undefined>()
    subirArchivos.mockReturnValueOnce(envio.promise)
    fireEvent.click(screen.getByRole("button", { name: "Subir 1 material" }))
    expect(await screen.findByText(/Deja esta pantalla abierta/)).toBeInTheDocument()
    expect(irse()).toBe(true)
    envio.resolve(undefined)
    await screen.findByRole("button", { name: "Ver cómo va" })
    expect(irse()).toBe(false)
  })

  it("asks before following a link of the app while it uploads, and only then", async () => {
    const confirmar = vi.spyOn(window, "confirm").mockReturnValue(false)
    const seguir = (enlace: HTMLElement, tecla: MouseEventInit = {}) => {
      // jsdom cannot navigate: what counts is whether the click gets past the screen to the link.
      let paso = false
      const mirar = (evento: Event) => {
        paso = true
        evento.preventDefault()
      }
      window.addEventListener("click", mirar)
      fireEvent.click(enlace, tecla)
      window.removeEventListener("click", mirar)
      return paso
    }
    // The app's menu lives outside this screen.
    const menu = document.body.appendChild(document.createElement("a"))
    menu.href = "/ideas"
    menu.append(document.createElement("span"))
    try {
      await elegir([revisado("a.pdf")])
      responder()
      expect(seguir(menu)).toBe(true)
      expect(confirmar).not.toHaveBeenCalled()
      const envio = Promise.withResolvers<undefined>()
      subirArchivos.mockReturnValueOnce(envio.promise)
      fireEvent.click(screen.getByRole("button", { name: "Subir 1 material" }))
      await screen.findByText(/Deja esta pantalla abierta/)
      expect(seguir(menu.firstElementChild as HTMLElement)).toBe(false)
      expect(confirmar).toHaveBeenLastCalledWith(expect.stringContaining("sigue subiendo"))
      expect(seguir(screen.getByRole("link", { name: "Volver a Subir material" }))).toBe(false)
      expect(confirmar).toHaveBeenCalledTimes(2)
      // Another tab does not leave this one.
      expect(seguir(menu, { metaKey: true })).toBe(true)
      expect(confirmar).toHaveBeenCalledTimes(2)
      confirmar.mockReturnValue(true)
      expect(seguir(menu)).toBe(true)
      envio.resolve(undefined)
      await screen.findByRole("button", { name: "Ver cómo va" })
      expect(seguir(menu)).toBe(true)
      expect(confirmar).toHaveBeenCalledTimes(3)
    } finally {
      menu.remove()
      confirmar.mockRestore()
    }
  })

  it("goes on uploading if she leaves anyway, and the tab still warns until it ends", async () => {
    await elegir([revisado("a.pdf"), revisado("b.pdf"), revisado("c.pdf")])
    responder()
    const envios = [Promise.withResolvers<undefined>(), Promise.withResolvers<undefined>()]
    for (const { promise } of envios) subirArchivos.mockReturnValueOnce(promise)
    fireEvent.click(screen.getByRole("button", { name: "Subir 3 materiales" }))
    await waitFor(() => expect(subirArchivos).toHaveBeenCalledTimes(2))
    cleanup()
    expect(irse()).toBe(true)
    for (const { resolve } of envios) resolve(undefined)
    await waitFor(() => expect(confirmarMaterialAccion).toHaveBeenCalledTimes(3))
    await waitFor(() => expect(irse()).toBe(false))
  })

  it("does not send again what was saved but could not start, and links to where Reintentar is", async () => {
    confirmarMaterialAccion.mockResolvedValue({ ok: false, error: GUARDADO_SIN_INICIAR })
    await elegir([revisado("a.pdf")])
    responder()
    fireEvent.click(screen.getByRole("button", { name: "Subir 1 material" }))
    const enlace = await screen.findByRole("link", { name: /^Ver el material/ })
    expect(enlace).toHaveAttribute("href", "/biblioteca/materiales/m")
    expect(screen.getByText(/Guardado, falta procesarlo/)).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: /Reintentar|^Subir/ })).toBeNull()
    fireEvent.click(screen.getByRole("button", { name: "Ver cómo va" }))
    expect(push).toHaveBeenCalledWith(`/biblioteca/carpetas/${LOTE}`)
  })

  it("closes the upload with how many stayed out, and again after the retry", async () => {
    crearMaterialAccion.mockResolvedValueOnce({ ok: false, error: "No entró." })
    await elegir([revisado("a.pdf"), revisado("b.pdf")])
    responder()
    fireEvent.click(screen.getByRole("button", { name: "Subir 2 materiales" }))
    await waitFor(() => expect(cerrarSubidaAccion).toHaveBeenCalledWith({ loteId: LOTE, sinSubir: 1 }))
    expect(await screen.findByRole("button", { name: "Ver cómo va lo que subió" })).toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: "Reintentar los que fallaron" }))
    await screen.findByRole("button", { name: "Ver cómo va" })
    expect(cerrarSubidaAccion).toHaveBeenLastCalledWith({ loteId: LOTE, sinSubir: 0 })
  })

  it("leads to the Biblioteca when everything was there already, even if the upload could not be closed", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {})
    cerrarSubidaAccion.mockRejectedValueOnce(new Error("sin red"))
    crearMaterialAccion.mockResolvedValue({ ok: true, estado: "repetido", repetidos: [] })
    await elegir([revisado("a.pdf")])
    responder()
    fireEvent.click(screen.getByRole("button", { name: "Subir 1 material" }))
    fireEvent.click(await screen.findByRole("button", { name: "Ver mi Biblioteca" }))
    expect(push).toHaveBeenCalledWith("/biblioteca")
  })

  it("stops on a pause, says why and offers what is left", async () => {
    await elegir([revisado("a.pdf"), revisado("b.pdf"), revisado("c.pdf")])
    responder()
    crearMaterialAccion.mockResolvedValue({ ok: false, error: TEXTO_PAUSA_DE_BIBLIOTECA })
    fireEvent.click(screen.getByRole("button", { name: "Subir 3 materiales" }))
    expect(await screen.findByRole("alert")).toHaveTextContent(TEXTO_PAUSA_DE_BIBLIOTECA)
    expect(screen.getByRole("button", { name: "Subir 3 materiales" })).toBeInTheDocument()
    expect(crearMaterialAccion.mock.calls.length).toBeLessThan(3)
  })

  it("shows the name of an author created while changing one material", async () => {
    crearAutorAccion.mockResolvedValue({
      ok: true,
      autor: { id: "nuevo", nombre: "Esther Perel", credencial: null, tipo: "persona", alias: [] },
    })
    await elegir([revisado("a.pdf"), revisado("b.pdf")])
    fireEvent.click(screen.getByRole("checkbox", { name: "a" }))
    const [panel] = screen.getAllByRole("group", { name: "Cambiar 1 material" })
    if (!panel) throw new Error("Falta el panel")
    fireEvent.click(within(panel).getByRole("button", { name: "Autor nuevo" }))
    fireEvent.change(within(panel).getByLabelText("Nombre del autor"), { target: { value: "Esther Perel" } })
    fireEvent.click(within(panel).getByRole("button", { name: "Crear autor" }))
    expect(await screen.findByText(/Documento · Esther Perel/)).toBeInTheDocument()
    expect(screen.getByText(/Documento · Falta el autor/)).toBeInTheDocument()
  })

  it("asks for the declaration before creating anything", async () => {
    await elegir([revisado("a.pdf")])
    fireEvent.click(screen.getByRole("button", { name: "Subir 1 material" }))
    expect(await screen.findByRole("alert")).toHaveTextContent("Elige el autor")
    expect(crearLoteAccion).not.toHaveBeenCalled()
  })

  it("asks for the declaration again for another folder: it was about the first one", async () => {
    await elegir([revisado("a.pdf")])
    responder()
    revisarCarpeta.mockResolvedValueOnce({ ok: true, archivos: [revisado("b.pdf")] })
    elegirCarpeta()
    await screen.findByText("b")
    expect(screen.getByRole("checkbox", { name: /datos de pacientes/ })).not.toBeChecked()
    fireEvent.click(screen.getByRole("button", { name: "Subir 1 material" }))
    expect(await screen.findByRole("alert")).toHaveTextContent("no contiene datos de pacientes")
    expect(crearLoteAccion).not.toHaveBeenCalled()
  })

  it("takes the author and role she gave to every material, without the folder's", async () => {
    await elegir([revisado("a.pdf"), revisado("b.pdf")])
    const enElPanel = (accion: (panel: HTMLElement) => void) => {
      const [panel] = screen.getAllByRole("group", { name: /^Cambiar \d/ })
      if (!panel) throw new Error("Falta el panel")
      accion(panel)
    }
    fireEvent.click(screen.getByRole("checkbox", { name: "a" }))
    enElPanel((panel) => fireEvent.click(within(panel).getByRole("button", { name: "Estudio o libro" })))
    fireEvent.click(screen.getByRole("checkbox", { name: /^Marcar todos/ }))
    enElPanel((panel) => {
      fireEvent.change(within(panel).getByRole("searchbox"), { target: { value: "Daniela" } })
      fireEvent.click(within(panel).getByRole("button", { name: /Daniela Ruiz/ }))
    })
    fireEvent.click(screen.getByRole("checkbox", { name: /datos de pacientes/ }))
    fireEvent.click(screen.getByRole("button", { name: "Subir 2 materiales" }))
    // «b» still has no role of its own: the default of the estimate is not an answer.
    expect(await screen.findByRole("alert")).toHaveTextContent("Elige el autor y quién es para ti")
    enElPanel((panel) => fireEvent.click(within(panel).getByRole("button", { name: "Estudio o libro" })))
    fireEvent.click(screen.getByRole("button", { name: "Subir 2 materiales" }))
    await screen.findByRole("button", { name: "Ver cómo va" })
    expect(crearLoteAccion.mock.calls[0]?.[0]).toMatchObject({ autorId: DANIELA, rol: "evidencia" })
    expect(crearMaterialAccion.mock.calls.map(([datos]) => datos.rol)).toEqual(["evidencia", "evidencia"])
  })

  it("starts once however fast she presses", async () => {
    await elegir([revisado("a.pdf")])
    responder()
    const boton = screen.getByRole("button", { name: "Subir 1 material" })
    fireEvent.click(boton)
    fireEvent.click(boton)
    await screen.findByRole("button", { name: "Ver cómo va" })
    expect(crearLoteAccion).toHaveBeenCalledTimes(1)
    expect(crearMaterialAccion).toHaveBeenCalledTimes(1)
  })

  it("says to the server which material she opened and cleared", async () => {
    vi.stubGlobal("open", vi.fn())
    URL.createObjectURL = vi.fn(() => "blob:x")
    await elegir([revisado("a.pdf", { senal: { tipo: "nombre_de_archivo" } }), revisado("b.pdf")])
    fireEvent.click(screen.getByRole("button", { name: "Abrir a.pdf" }))
    fireEvent.click(screen.getByRole("button", { name: "a.pdf no es de pacientes" }))
    responder()
    fireEvent.click(screen.getByRole("button", { name: "Subir 2 materiales" }))
    await screen.findByRole("button", { name: "Ver cómo va" })
    const avisos = crearMaterialAccion.mock.calls.map(([datos]) => [datos.titulo, datos.avisoRevisado])
    expect(avisos).toEqual([
      ["a", true],
      ["b", false],
    ])
  })

  it("closes the answers from the upload until another folder, and retries with the same ones", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {})
    await elegir([revisado("a.pdf"), revisado("b.pdf")])
    responder()
    const envio = Promise.withResolvers<undefined>()
    subirArchivos.mockReturnValueOnce(envio.promise)
    const respuestas = () => [
      ...screen.queryAllByRole("radio"),
      ...screen.queryAllByRole("searchbox"),
      ...screen.queryAllByRole("checkbox"),
    ]
    expect(respuestas()).not.toEqual([])
    fireEvent.click(screen.getByRole("button", { name: "Subir 2 materiales" }))
    await screen.findByText(/Deja esta pantalla abierta/)
    expect(respuestas()).toEqual([])
    envio.reject(new Error("No pude subir a.pdf."))
    const reintentar = await screen.findByRole("button", { name: "Reintentar los que fallaron" })
    expect(respuestas()).toEqual([])
    expect(screen.getByText(/con las respuestas que diste/)).toBeInTheDocument()
    fireEvent.click(reintentar)
    await screen.findByRole("button", { name: "Ver cómo va" })
    const [primera, , otraVez] = crearMaterialAccion.mock.calls
    expect(otraVez).toEqual(primera)
    revisarCarpeta.mockResolvedValueOnce({ ok: true, archivos: [revisado("c.pdf")] })
    elegirCarpeta()
    await screen.findByText("c")
    expect(respuestas()).not.toEqual([])
  })

  it("creates the batch once and every material in it, and retries only what failed", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {})
    await elegir([revisado("a.pdf"), revisado("b.pdf")])
    responder()
    subirArchivos.mockRejectedValueOnce(new Error("No pude subir a.pdf."))
    fireEvent.click(screen.getByRole("button", { name: "Subir 2 materiales" }))
    const reintentar = await screen.findByRole("button", { name: "Reintentar los que fallaron" })
    const lista = screen.getByRole("heading", { name: /Listos/ }).closest("section") as HTMLElement
    expect(within(lista).getByText(/No pude subir a.pdf/)).toBeInTheDocument()
    fireEvent.click(reintentar)
    await screen.findByRole("button", { name: "Ver cómo va" })
    expect(crearLoteAccion).toHaveBeenCalledTimes(1)
    expect(crearMaterialAccion).toHaveBeenCalledTimes(3)
    expect(crearMaterialAccion.mock.calls[0]?.[0]).toMatchObject({ loteId: LOTE, autorId: DANIELA, declaracion: true })
  })

  it("prices only what is left after part of the folder went up", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {})
    await elegir([revisado("a.pdf"), revisado("b.pdf"), revisado("c.pdf")])
    responder()
    const costo = () => screen.getByRole("region", { name: "Costo estimado" })
    expect(costo()).toHaveTextContent("US$ 0,03 y US$ 0,21")
    subirArchivos.mockRejectedValueOnce(new Error("No pude subir a.pdf."))
    fireEvent.click(screen.getByRole("button", { name: "Subir 3 materiales" }))
    await screen.findByRole("button", { name: "Reintentar los que fallaron" })
    expect(costo()).toHaveTextContent("US$ 0,01 y US$ 0,07")
    // The batch keeps the estimate of all that was sent.
    expect(crearLoteAccion.mock.calls[0]?.[0].estimado.min).toBeCloseTo(0.03)
  })

  it("says which photos were already there and sends only the new ones", async () => {
    const huellas = ["1", "2", "3"].map((n) => n.repeat(64))
    const fotos = huellas.map((huella, i) => revisado(`Láminas/${i + 1}.jpg`, { tipo: "imagen", huella }))
    await elegir(fotos)
    responder()
    const previo = { enlace: null, material_id: LOTE, titulo: "x", estado: "listo", subido_en: "2020-03-05T15:00:00Z" }
    crearMaterialAccion.mockResolvedValueOnce({
      ok: true,
      estado: "repetido",
      repetidos: [{ ...previo, huella: huellas[0] }],
    })
    fireEvent.click(screen.getByRole("button", { name: "Subir 1 material" }))
    expect(
      await screen.findByText("1 de estas 3 fotos ya estaba en tu Biblioteca. Falta subir las 2 nuevas."),
    ).toBeInTheDocument()
    expect(screen.queryByText("Ya estaba en tu Biblioteca")).toBeNull()
    // Another one goes up elsewhere before she presses again: the first is not sent back.
    crearMaterialAccion.mockResolvedValueOnce({
      ok: true,
      estado: "repetido",
      repetidos: [{ ...previo, huella: huellas[1] }],
    })
    fireEvent.click(screen.getByRole("button", { name: "Subir 1 material" }))
    await screen.findByText("2 de estas 3 fotos ya estaban en tu Biblioteca. Falta subir la nueva.")
    fireEvent.click(screen.getByRole("button", { name: "Subir 1 material" }))
    await screen.findByRole("button", { name: "Ver cómo va" })
    const enviadas = crearMaterialAccion.mock.calls.map(([datos]) =>
      datos.archivos.map(({ huella }: { huella: string }) => huella),
    )
    expect(enviadas).toEqual([huellas, huellas.slice(1), huellas.slice(2)])
    expect(crearLoteAccion).toHaveBeenCalledTimes(1)
  })

  it.each([
    ["fails", { ok: false, error: "No pude subirlo." }, "Reintentar los que fallaron"],
    ["is paused", { ok: false, error: TEXTO_PAUSA_DE_BIBLIOTECA }, "Subir 1 material"],
  ])("still leaves out the photos that were there when the next try %s", async (_, rechazo, boton) => {
    const huellas = Array.from({ length: 21 }, (_nada, n) => String(n).padStart(64, "0"))
    await elegir(huellas.map((huella, n) => revisado(`Láminas/${n}.jpg`, { tipo: "imagen", huella })))
    responder()
    const costo = () => screen.getByRole("region", { name: "Costo estimado" })
    // 21 photos are two groups to read, 20 are one.
    expect(costo()).toHaveTextContent("US$ 0,27")
    crearMaterialAccion.mockResolvedValueOnce({ ok: true, estado: "repetido", repetidos: [{ huella: huellas[0] }] })
    crearMaterialAccion.mockResolvedValueOnce(rechazo)
    fireEvent.click(screen.getByRole("button", { name: "Subir 1 material" }))
    await screen.findByText(/^1 de estas 21 fotos ya estaba/)
    expect(costo()).toHaveTextContent("US$ 0,14")
    fireEvent.click(screen.getByRole("button", { name: "Subir 1 material" }))
    await waitFor(() => expect(crearMaterialAccion).toHaveBeenCalledTimes(2))
    const otraVez = await screen.findByRole("button", { name: boton })
    expect(costo()).toHaveTextContent("US$ 0,14")
    fireEvent.click(otraVez)
    await screen.findByRole("button", { name: "Ver cómo va" })
    expect(crearMaterialAccion.mock.calls.map(([datos]) => datos.archivos.length)).toEqual([21, 20, 20])
  })

  it("calls a group repeated when every photo of it was there", async () => {
    const huella = "1".repeat(64)
    await elegir([revisado("Láminas/1.jpg", { tipo: "imagen", huella })])
    responder()
    crearMaterialAccion.mockResolvedValueOnce({ ok: true, estado: "repetido", repetidos: [{ huella }] })
    fireEvent.click(screen.getByRole("button", { name: "Subir 1 material" }))
    expect(await screen.findByText("Ya estaba en tu Biblioteca")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Ver mi Biblioteca" })).toBeInTheDocument()
  })

  it("announces the review and the upload by quarters, and how each one ended", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {})
    const anuncios: string[] = []
    pantalla()
    // The selectors have theirs; the first one is the screen's.
    const [region] = screen.getAllByRole("status")
    if (!region) throw new Error("Falta la región")
    const observador = new MutationObserver(() => {
      if (region.textContent && region.textContent !== anuncios.at(-1)) anuncios.push(region.textContent)
    })
    observador.observe(region, { childList: true, characterData: true, subtree: true })
    const revision = Promise.withResolvers<unknown>()
    revisarCarpeta.mockReturnValueOnce(revision.promise)
    const elegidos = Array.from({ length: 40 }, (_, n) => new File(["x"], `${n}.pdf`))
    fireEvent.change(screen.getByLabelText("Carpeta"), { target: { files: elegidos } })
    // One render per file, as the browser would.
    for (let hechos = 0; hechos <= 40; hechos++)
      await act(async () => revisarCarpeta.mock.calls[0]?.[1].alAvanzar(hechos, 40))
    const listos = Array.from({ length: 8 }, (_, n) => revisado(`${n}.pdf`))
    const retenido = revisado("x.pdf", { senal: { tipo: "nombre_de_archivo" } })
    const archivos = [...listos, retenido, revisado("y.exe", { tipo: null, fuera: "No sé leerlo." })]
    revision.resolve({ ok: true, archivos })
    await screen.findByRole("heading", { name: "Listos para subir (8)" })
    expect(anuncios.splice(0)).toEqual([
      "Revisando 40 archivos en tu dispositivo.",
      "Revisión: 25%.",
      "Revisión: 50%.",
      "Revisión: 75%.",
      "Revisión lista. Listos para subir: 8. Por revisar: 1. No los voy a subir: 1.",
    ])
    responder()
    subirArchivos.mockRejectedValueOnce(new Error("No pude subir 0.pdf."))
    fireEvent.click(screen.getByRole("button", { name: "Subir 8 materiales" }))
    await screen.findByRole("button", { name: "Reintentar los que fallaron" })
    expect(anuncios.at(0)).toBe("Subiendo 8 materiales.")
    expect(anuncios.at(-1)).toBe("Terminó la subida: 7 de 8 materiales en tu Biblioteca. No se pudo subir: 1.")
    expect(anuncios.length).toBeLessThanOrEqual(5)
    fireEvent.click(screen.getByRole("button", { name: "Reintentar los que fallaron" }))
    await screen.findByRole("button", { name: "Ver cómo va" })
    await waitFor(() => expect(anuncios.at(-1)).toBe("Terminó la subida: 8 de 8 materiales en tu Biblioteca."))
    observador.disconnect()
  })

  it("warns when the folder may cost more than what is left this month", async () => {
    await elegir([revisado("a.pdf")], 0.001)
    await waitFor(() => expect(screen.getByText(/lo que te queda este mes/)).toBeInTheDocument())
  })
})
