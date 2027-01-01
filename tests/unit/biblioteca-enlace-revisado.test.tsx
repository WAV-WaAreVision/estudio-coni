import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"
import type { Revision } from "@/lib/acciones/enlace-de-audio"
import type { Resultado } from "@/lib/acciones/resultado"

type Respuesta = Resultado<{ revision: Revision }>

const { crearMaterialAccion, revisarEnlaceAccion, push } = vi.hoisted(() => ({
  crearMaterialAccion: vi.fn(),
  revisarEnlaceAccion: vi.fn(),
  push: vi.fn(),
}))
vi.mock("@/app/(app)/biblioteca/acciones", () => ({
  revisarEnlaceAccion,
  crearMaterialAccion,
  confirmarMaterialAccion: async () => ({ ok: true }),
  descartarMaterialAccion: async () => ({ ok: true }),
  crearAutorAccion: vi.fn(),
  crearFuenteAccion: vi.fn(),
}))
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh: vi.fn(), replace: vi.fn() }) }))

import { FormularioDeSubida } from "@/app/(app)/biblioteca/subir/formulario-de-subida"
import { FALTA_EL_EPISODIO } from "@/lib/dominio/biblioteca/subir"
import { LEER_PANTALLA } from "@/lib/dominio/material-de-lote/palabras"
import { MIRA_ANTES_DE_SUBIR, REVISANDO_EL_ENLACE, SIN_DURACION } from "@/lib/dominio/podcasts/palabras"
import { TARIFAS } from "./tarifas-de-prueba"

const DANIELA = "d1111111-2222-4333-8444-555555555555"
const AUTORES = [{ id: DANIELA, nombre: "Daniela Ruiz", credencial: null, tipo: "persona", alias: [] }]
const APPLE = "https://podcasts.apple.com/cl/podcast/x/id12?i=5"
const SPOTIFY = "https://open.spotify.com/episode/abc"
const ARCHIVO = "https://ejemplo.cl/charla"

const episodio = (guid: string, nombre: string) => ({
  podcastId: "12",
  podcast: "Psicología al desnudo",
  guid,
  nombre,
  publicado: "2020-08-11T14:46:45.000Z",
  segundos: 1166,
  tipo: "audio" as const,
})
const episodios = (porConfirmar: boolean, ...hallados: ReturnType<typeof episodio>[]): Respuesta => ({
  ok: true,
  revision: { clase: "episodios", porConfirmar, episodios: hallados },
})
const delArchivo = (tipo: "audio" | "video"): Respuesta => ({
  ok: true,
  revision: { clase: "audio", tipo, bytes: 31_457_280, nombre: "Charla de apego" },
})

const pegar = (texto: string) =>
  fireEvent.change(screen.getByLabelText("Pega un enlace o elige un archivo"), { target: { value: texto } })
const subir = () => fireEvent.click(screen.getByRole("button", { name: "Subir" }))
const tarjeta = () => screen.getByRole("region", { name: "Lo que trae el enlace" })

function abrir() {
  render(<FormularioDeSubida autores={AUTORES} fuentes={[]} encabezado={null} tarifas={TARIFAS} />)
  fireEvent.change(screen.getByLabelText("Autor"), { target: { value: "Daniela" } })
  fireEvent.click(screen.getByRole("button", { name: "Daniela Ruiz" }))
  fireEvent.click(screen.getByRole("radio", { name: "Estudio o libro" }))
  fireEvent.click(screen.getByRole("checkbox", { name: "Este material no contiene datos de pacientes" }))
}

beforeEach(() => {
  vi.clearAllMocks()
  window.localStorage.clear()
  crearMaterialAccion.mockResolvedValue({ ok: true, estado: "creado", materialId: "m-1", subidas: [] })
})

describe("a link that leads to something to hear", () => {
  it("shows the Apple episode with its podcast, its date, how long it is and the cost, and sends which one", async () => {
    revisarEnlaceAccion.mockResolvedValue(episodios(false, episodio("g-1", "Amor infiel")))
    abrir()
    pegar(APPLE)

    expect(await screen.findByText("Amor infiel")).toBeInTheDocument()
    expect(screen.getByText("Psicología al desnudo · 11 de agosto de 2020 · 19 min")).toBeInTheDocument()
    expect(within(tarjeta()).getByText(/US\$/)).toBeInTheDocument()
    subir()

    await waitFor(() => expect(push).toHaveBeenCalledWith("/biblioteca?subido=1"))
    expect(crearMaterialAccion).toHaveBeenCalledWith(
      expect.objectContaining({ tipo: "link", url: APPLE, episodio: { podcastId: "12", guid: "g-1" } }),
    )
    expect(revisarEnlaceAccion).toHaveBeenCalledExactlyOnceWith(APPLE)
  })

  it("chooses none of the episodes found for Spotify, and waits for her", async () => {
    revisarEnlaceAccion.mockResolvedValue(
      episodios(true, episodio("g-1", "Amor infiel"), episodio("g-2", "Amor infiel (reprise)")),
    )
    abrir()
    pegar(SPOTIFY)

    const primero = await screen.findByRole("radio", { name: "Amor infiel" })
    expect(primero).not.toBeChecked()
    subir()
    expect(await screen.findByText(FALTA_EL_EPISODIO)).toBeInTheDocument()
    expect(crearMaterialAccion).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole("radio", { name: "Amor infiel (reprise)" }))
    expect(screen.queryByText(FALTA_EL_EPISODIO)).toBeNull()
    subir()
    await waitFor(() =>
      expect(crearMaterialAccion).toHaveBeenCalledWith(
        expect.objectContaining({ episodio: { podcastId: "12", guid: "g-2" } }),
      ),
    )
  })

  it("says what a direct file is and why its cost is a range, and offers the screen only of a video", async () => {
    revisarEnlaceAccion.mockResolvedValue(delArchivo("video"))
    abrir()
    pegar(ARCHIVO)

    expect(await screen.findByText("Es un video: Charla de apego (30 MB)")).toBeInTheDocument()
    expect(screen.getByText(SIN_DURACION)).toBeInTheDocument()
    expect(screen.getByText(/Si un video casi no tiene voz/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole("checkbox", { name: LEER_PANTALLA }))
    subir()
    await waitFor(() =>
      expect(crearMaterialAccion).toHaveBeenCalledWith(
        expect.objectContaining({ url: ARCHIVO, esAudio: true, leerPantalla: true }),
      ),
    )
  })

  it("looks before sending when she presses Subir at once, and sends on the second tap", async () => {
    revisarEnlaceAccion.mockResolvedValue(delArchivo("audio"))
    abrir()
    pegar(ARCHIVO)
    subir()

    expect(await screen.findByText(MIRA_ANTES_DE_SUBIR)).toBeInTheDocument()
    expect(tarjeta()).toHaveFocus()
    expect(crearMaterialAccion).not.toHaveBeenCalled()
    subir()
    await waitFor(() => expect(crearMaterialAccion).toHaveBeenCalledOnce())
    expect(revisarEnlaceAccion).toHaveBeenCalledOnce()
  })

  it("sends a page at once, with nothing about audio", async () => {
    revisarEnlaceAccion.mockResolvedValue({ ok: true, revision: { clase: "pagina" } })
    abrir()
    pegar(ARCHIVO)
    subir()

    await waitFor(() => expect(crearMaterialAccion).toHaveBeenCalledOnce())
    const [enviado] = crearMaterialAccion.mock.calls[0] ?? []
    expect(enviado).not.toHaveProperty("esAudio")
    expect(enviado).not.toHaveProperty("episodio")
    expect(screen.queryByRole("region", { name: "Lo que trae el enlace" })).toBeNull()
  })

  it("says why it could not look, and asks again on Subir", async () => {
    revisarEnlaceAccion.mockResolvedValueOnce({ ok: false, error: "No encontré ese episodio." })
    revisarEnlaceAccion.mockResolvedValueOnce(episodios(false, episodio("g-1", "Amor infiel")))
    abrir()
    pegar(APPLE)

    expect(await screen.findByRole("alert")).toHaveTextContent("No encontré ese episodio.")
    subir()
    expect(await screen.findByText("Amor infiel")).toBeInTheDocument()
    expect(crearMaterialAccion).not.toHaveBeenCalled()
  })

  it("ignores what an earlier link was when it arrives late", async () => {
    let soltar: (respuesta: Respuesta) => void = () => {}
    revisarEnlaceAccion.mockImplementationOnce(
      () =>
        new Promise<Respuesta>((listo) => {
          soltar = listo
        }),
    )
    revisarEnlaceAccion.mockResolvedValueOnce(delArchivo("audio"))
    abrir()
    pegar(APPLE)
    expect(await screen.findByText(REVISANDO_EL_ENLACE)).toBeInTheDocument()
    pegar(ARCHIVO)
    expect(await screen.findByText("Es un audio: Charla de apego (30 MB)")).toBeInTheDocument()

    soltar(episodios(false, episodio("g-1", "Amor infiel")))
    await Promise.resolve()
    expect(screen.queryByText("Amor infiel")).toBeNull()
  })

  it("never looks at YouTube", async () => {
    abrir()
    pegar("https://youtu.be/z2TSHNK8fY8")
    await new Promise((listo) => setTimeout(listo, 700))
    expect(revisarEnlaceAccion).not.toHaveBeenCalled()
  })
})
