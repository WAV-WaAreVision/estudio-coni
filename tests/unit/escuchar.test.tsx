import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { Momento } from "@/lib/dominio/escuchar"

const { urlDelFragmentoAccion } = vi.hoisted(() => ({
  urlDelFragmentoAccion: vi.fn(
    async (_materialId: string): Promise<{ ok: true; url: string } | { ok: false; error: string }> => ({
      ok: true,
      url: "https://almacen.test/materiales/m2/original.mp3?expira=600",
    }),
  ),
}))
vi.mock("@/app/(app)/biblioteca/acciones", () => ({ urlDelFragmentoAccion }))
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }) }))

import { EscucharAntesDeFirmar } from "@/components/escuchar"

const URL_M2 = "https://almacen.test/materiales/m2/original.mp3?expira=600"
const URL_M3 = "https://almacen.test/materiales/m3/original.mp4?expira=600"
const enYoutube: Momento = {
  afirmacionId: "a1",
  autor: "Kilian M. Pohl",
  desde: 621,
  hasta: null,
  origen: { tipo: "youtube", enlace: "https://youtu.be/z2TSHNK8fY8" },
}
const enArchivo: Momento = {
  afirmacionId: "a2",
  autor: "Jane P. Kim",
  desde: 30,
  hasta: null,
  origen: { tipo: "archivo", materialId: "m2" },
}
const conFin: Momento = {
  afirmacionId: "a3",
  autor: "Nils Hagen",
  desde: 90,
  hasta: 104,
  origen: { tipo: "archivo", materialId: "m3" },
}

let sonando: string[]
let pausadas: string[]

beforeEach(() => {
  vi.clearAllMocks()
  // Back to the signed link of the hoisted mock, so a test that failed midway leaves no queued answer behind.
  urlDelFragmentoAccion.mockReset()
  sonando = []
  pausadas = []
  vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(function (this: HTMLMediaElement) {
    sonando.push(this.src)
    return Promise.resolve()
  })
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(function (this: HTMLMediaElement) {
    pausadas.push(this.src)
  })
})

// Unmount while play and pause are still spied: the unmount cleanup pauses, and jsdom has no pause of its own.
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe("EscucharAntesDeFirmar", () => {
  it("shows nothing without moments", () => {
    const { container } = render(<EscucharAntesDeFirmar momentos={[]} />)
    expect(container.innerHTML).toBe("")
  })

  it("opens a YouTube moment at its second in a new tab", () => {
    render(<EscucharAntesDeFirmar momentos={[enYoutube]} />)
    const bloque = screen.getByRole("region", { name: "Escuchar antes de firmar" })
    const enlace = within(bloque).getByRole("link", { name: "▶ Kilian M. Pohl · 10:21" })
    expect(enlace).toHaveAttribute("href", "https://www.youtube.com/watch?v=z2TSHNK8fY8&t=621s")
    expect(enlace).toHaveAttribute("target", "_blank")
  })

  it("plays a file from the claim's second for 30 seconds when it has no end", async () => {
    render(<EscucharAntesDeFirmar momentos={[enArchivo]} />)
    fireEvent.click(screen.getByRole("button", { name: "▶ Jane P. Kim · 0:30" }))
    await waitFor(() => expect(sonando).toEqual([`${URL_M2}#t=30,60`]))
    expect(urlDelFragmentoAccion).toHaveBeenCalledWith("m2")
  })

  it("plays a file up to the claim's end, and pauses there", async () => {
    urlDelFragmentoAccion.mockResolvedValueOnce({ ok: true, url: URL_M3 })
    const { container } = render(<EscucharAntesDeFirmar momentos={[conFin]} />)
    fireEvent.click(screen.getByRole("button", { name: "▶ Nils Hagen · 1:30" }))
    await waitFor(() => expect(sonando).toEqual([`${URL_M3}#t=90,104`]))
    const audio = container.querySelector("audio")
    if (!audio) throw new Error("Falta el audio")
    Object.defineProperty(audio, "currentTime", { value: 103, configurable: true, writable: true })
    fireEvent.timeUpdate(audio)
    expect(pausadas).toEqual([])
    Object.defineProperty(audio, "currentTime", { value: 104, configurable: true, writable: true })
    fireEvent.timeUpdate(audio)
    expect(pausadas).toEqual([`${URL_M3}#t=90,104`])
    // Pressing play again on the player's own controls replays the fragment instead of stopping at once.
    expect(audio.currentTime).toBe(90)
  })

  it("starts at the claim's second once the file is known, where the browser ignores the fragment", async () => {
    urlDelFragmentoAccion.mockResolvedValueOnce({ ok: true, url: URL_M3 })
    const { container } = render(<EscucharAntesDeFirmar momentos={[conFin]} />)
    fireEvent.click(screen.getByRole("button", { name: "▶ Nils Hagen · 1:30" }))
    await waitFor(() => expect(sonando).toHaveLength(1))
    const audio = container.querySelector("audio")
    if (!audio) throw new Error("Falta el audio")
    Object.defineProperty(audio, "currentTime", { value: 0, configurable: true, writable: true })
    fireEvent.loadedMetadata(audio)
    expect(audio.currentTime).toBe(90)
  })

  it("plays only the last row tapped when an earlier link arrives late", async () => {
    let soltarPrimera: (valor: { ok: true; url: string }) => void = () => {}
    urlDelFragmentoAccion
      .mockImplementationOnce(
        () =>
          new Promise((resolver) => {
            soltarPrimera = resolver
          }),
      )
      .mockResolvedValueOnce({ ok: true, url: URL_M3 })
    render(<EscucharAntesDeFirmar momentos={[enArchivo, conFin]} />)
    fireEvent.click(screen.getByRole("button", { name: "▶ Jane P. Kim · 0:30" }))
    fireEvent.click(screen.getByRole("button", { name: "▶ Nils Hagen · 1:30" }))
    await waitFor(() => expect(sonando).toEqual([`${URL_M3}#t=90,104`]))
    soltarPrimera({ ok: true, url: URL_M2 })
    await waitFor(() => expect(urlDelFragmentoAccion).toHaveBeenCalledTimes(2))
    await new Promise((resolver) => setTimeout(resolver, 0))
    expect(sonando).toEqual([`${URL_M3}#t=90,104`])
  })

  it("says which row is playing, and stops saying it when another starts", async () => {
    urlDelFragmentoAccion
      .mockResolvedValueOnce({ ok: true, url: URL_M2 })
      .mockResolvedValueOnce({ ok: true, url: URL_M3 })
    render(<EscucharAntesDeFirmar momentos={[enArchivo, conFin]} />)
    const [primera, segunda] = screen.getAllByRole("listitem")
    fireEvent.click(within(primera).getByRole("button", { name: "▶ Jane P. Kim · 0:30" }))
    expect(await within(primera).findByText("Sonando")).toBeVisible()
    fireEvent.click(within(segunda).getByRole("button", { name: "▶ Nils Hagen · 1:30" }))
    expect(await within(segunda).findByText("Sonando")).toBeVisible()
    expect(within(primera).queryByText("Sonando")).toBeNull()
  })

  it("plays one row at a time", async () => {
    urlDelFragmentoAccion
      .mockResolvedValueOnce({ ok: true, url: URL_M2 })
      .mockResolvedValueOnce({ ok: true, url: URL_M3 })
    render(<EscucharAntesDeFirmar momentos={[enArchivo, conFin]} />)
    fireEvent.click(screen.getByRole("button", { name: "▶ Jane P. Kim · 0:30" }))
    await waitFor(() => expect(sonando).toHaveLength(1))
    fireEvent.click(screen.getByRole("button", { name: "▶ Nils Hagen · 1:30" }))
    await waitFor(() => expect(sonando).toHaveLength(2))
    expect(pausadas).toEqual([`${URL_M2}#t=30,60`])
  })

  it("says the fragment is gone when it cannot be signed", async () => {
    urlDelFragmentoAccion.mockResolvedValueOnce({ ok: false, error: "Este fragmento ya no está disponible" })
    render(<EscucharAntesDeFirmar momentos={[enArchivo]} />)
    fireEvent.click(screen.getByRole("button", { name: "▶ Jane P. Kim · 0:30" }))
    expect(await screen.findByText("Este fragmento ya no está disponible")).toBeVisible()
    expect(sonando).toEqual([])
  })

  it("shows the player's own controls when the browser refuses to start it", async () => {
    vi.mocked(HTMLMediaElement.prototype.play).mockImplementationOnce(() =>
      Promise.reject(new Error("NotAllowedError")),
    )
    const { container } = render(<EscucharAntesDeFirmar momentos={[enArchivo]} />)
    fireEvent.click(screen.getByRole("button", { name: "▶ Jane P. Kim · 0:30" }))
    await waitFor(() => expect(container.querySelector("audio")?.controls).toBe(true))
  })
  it("stops the fragment and lets go of its file when the screen closes", async () => {
    const { container, unmount } = render(<EscucharAntesDeFirmar momentos={[enArchivo]} />)
    fireEvent.click(screen.getByRole("button", { name: "▶ Jane P. Kim · 0:30" }))
    await waitFor(() => expect(sonando).toHaveLength(1))
    const audio = container.querySelector("audio")
    if (!audio) throw new Error("Falta el audio")
    unmount()
    expect(pausadas).toEqual([`${URL_M2}#t=30,60`])
    expect(audio.hasAttribute("src")).toBe(false)
  })
})
