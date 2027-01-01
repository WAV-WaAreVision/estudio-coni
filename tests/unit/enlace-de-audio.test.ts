// @vitest-environment node
import { describe, expect, it, vi } from "vitest"
import {
  audioDelEnlace,
  DRIVE_NO_DEJA,
  EnlaceParaRevisar,
  FORMATO_SIN_SOPORTE,
  NO_DEJA_BAJARLO,
  NO_PUDE_REVISARLO,
  revisarEnlace,
} from "@/lib/acciones/enlace-de-audio"
import { PESA_DEMASIADO } from "@/lib/dominio/biblioteca/subir"
import { Falla } from "@/lib/dominio/falla"

const mirada = (extra: object = {}) => ({ estado: 200, tipo: "text/html", bytes: null, nombre: null, ...extra })
const mirar = (extra: object = {}) => vi.fn(async () => mirada(extra))

describe("audioDelEnlace", () => {
  it.each([
    ["https://a.cl/x", { tipo: "audio/mpeg", bytes: 10 }, "audio"],
    ["https://a.cl/x", { tipo: "video/mp4" }, "video"],
    ["https://a.cl/charla.MP3?x=1", { tipo: "application/octet-stream" }, "audio"],
    ["https://a.cl/x", { tipo: "binary/octet-stream", nombre: "charla.mp4" }, "video"],
  ])("knows %s answering %o is %s", async (url, respuesta, tipo) => {
    expect(await audioDelEnlace(mirar(respuesta), url)).toMatchObject({ tipo, audioUrl: url })
  })

  it.each([
    ["https://a.cl/articulo", {}],
    ["https://a.cl/lista", { tipo: "audio/x-mpegurl" }],
    ["https://a.cl/doc", { tipo: "application/octet-stream", nombre: "informe.pdf" }],
    ["https://a.cl/privada", { estado: 403 }],
  ])("leaves %s as a page", async (url, respuesta) => {
    expect(await audioDelEnlace(mirar(respuesta), url)).toBeNull()
  })

  it("opens a shared Drive file at its download and names it", async () => {
    const miradaDeDrive = mirar({ tipo: "audio/mpeg", bytes: 5, nombre: "Charla.mp3" })
    const r = await audioDelEnlace(miradaDeDrive, "https://drive.google.com/file/d/1Ab/view")
    expect(r).toEqual({
      tipo: "audio",
      audioUrl: "https://drive.usercontent.google.com/download?id=1Ab&export=download&confirm=t",
      bytes: 5,
      nombre: "Charla",
    })
  })

  it.each([
    ["a private Drive file", "https://drive.google.com/file/d/1Ab/view", {}, DRIVE_NO_DEJA],
    ["an audio behind a login", "https://a.cl/x.mp3", { estado: 401 }, NO_DEJA_BAJARLO],
    ["a format the task refuses", "https://a.cl/x.ogg", { tipo: "audio/ogg" }, FORMATO_SIN_SOPORTE],
    ["an audio over 2 GB", "https://a.cl/x.mp3", { tipo: "audio/mpeg", bytes: 3 * 1024 ** 3 }, PESA_DEMASIADO],
  ])("tells her what to do with %s", async (_, url, respuesta, mensaje) => {
    await expect(audioDelEnlace(mirar(respuesta), url)).rejects.toThrow(mensaje)
  })
})

it("takes a long signed address, as Subir does", () => {
  const enlace = `https://a.cl/x.mp3?firma=${"a".repeat(3000)}`
  expect(EnlaceParaRevisar.safeParse({ enlace }).success).toBe(true)
})

describe("revisarEnlace", () => {
  const episodio = {
    podcastId: "12",
    podcast: "Psicología",
    guid: "g",
    nombre: "Amor",
    publicado: null,
    segundos: 60,
    audioUrl: "https://a.cl/secreta.mp3",
    tipo: "audio" as const,
  }
  const SPOTIFY = "https://open.spotify.com/episode/abc"

  it("shows the episodes without the address of their audio", async () => {
    const buscar = async () => ({ porConfirmar: true, episodios: [episodio] })
    const r = await revisarEnlace({ buscar, mirar: mirar() }, SPOTIFY)
    const { audioUrl: _, ...visto } = episodio
    expect(r).toEqual({ clase: "episodios", porConfirmar: true, episodios: [visto] })
  })

  it("passes on her own message and hides a technical one", async () => {
    const consola = vi.spyOn(console, "error").mockImplementation(() => {})
    const con = (falla: Error) => revisarEnlace({ buscar: () => Promise.reject(falla), mirar: mirar() }, SPOTIFY)
    await expect(con(new Falla("No está."))).rejects.toThrow("No está.")
    await expect(con(new Error("HTTP 503"))).rejects.toThrow(NO_PUDE_REVISARLO)
    expect(consola).toHaveBeenCalledOnce()
  })

  it("does not open YouTube, and lets an ordinary link that fails go on as a page", async () => {
    const aviso = vi.spyOn(console, "warn").mockImplementation(() => {})
    const buscar = vi.fn()
    const mirarRoto = vi.fn(() => Promise.reject(new Error("ECONNRESET")))
    expect(await revisarEnlace({ buscar, mirar: mirarRoto }, "https://youtu.be/abcdefghij1")).toEqual({
      clase: "pagina",
    })
    expect(mirarRoto).not.toHaveBeenCalled()
    expect(await revisarEnlace({ buscar, mirar: mirarRoto }, "https://a.cl/nota")).toEqual({ clase: "pagina" })
    expect(aviso).toHaveBeenCalledOnce()
    expect(buscar).not.toHaveBeenCalled()
  })
})
