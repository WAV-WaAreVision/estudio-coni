// @vitest-environment node
import { createHash } from "node:crypto"
import { mkdtemp, readFile, rm } from "node:fs/promises"
import { createServer, type RequestListener, type Server } from "node:http"
import type { AddressInfo } from "node:net"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { gzipSync } from "node:zlib"
import { http, passthrough } from "msw"
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest"
import { bajarAudio, fetchSeguro, mirarEnlace, type Red } from "@/lib/ingesta/bajar-audio"
import { EnlaceDemasiadoGrande, EnlaceNoPermitido, validarUrlDeEnlace } from "@/lib/ingesta/red-segura"
import { servidor } from "../msw"

const MP3 = Buffer.concat([Buffer.from("ID3"), Buffer.alloc(5000, 7)])
let sitio: Server
let base: string
let carpeta: string
let cerradas = 0

const rutas: Record<string, RequestListener> = {
  "/a.mp3": (_, res) => {
    res.writeHead(200, { "content-type": "audio/mpeg; x=1", "content-length": MP3.length })
    res.end(MP3)
  },
  "/sin-largo.mp3": (_, res) => {
    res.writeHead(200, { "content-type": "audio/mpeg" })
    res.write(MP3.subarray(0, 3000))
    res.end(MP3.subarray(3000))
  },
  "/salta": (_, res) => res.writeHead(302, { location: "/a.mp3" }).end(),
  "/adentro": (_, res) => res.writeHead(302, { location: "http://interno.test/secreto" }).end(),
  "/vueltas": (_, res) => res.writeHead(302, { location: "/vueltas" }).end(),
  "/cortado.mp3": (_, res) => {
    res.writeHead(200, { "content-type": "audio/mpeg", "content-length": MP3.length })
    res.write(MP3.subarray(0, 100), () => res.destroy())
  },
  "/lento.mp3": (_, res) => {
    res.writeHead(200, { "content-type": "audio/mpeg" })
    res.write(MP3.subarray(0, 100))
  },
  "/drive": (_, res) => {
    res.writeHead(200, {
      "content-type": "application/octet-stream",
      "content-disposition": `attachment; filename="charla.m4a"; filename*=UTF-8''Charla%20de%20pareja.m4a`,
    })
    res.write(MP3)
  },
  "/feed": (req, res) => {
    res.writeHead(200, { "content-type": "application/rss+xml", "content-encoding": "gzip" })
    res.end(gzipSync(`<rss>${req.headers.accept}</rss>`))
  },
  "/vacio": (_, res) => res.writeHead(204).end(),
  "/privado": (_, res) => res.writeHead(403).end(),
}

/** `audio.test` is this machine's server; `interno.test` is what a hostile name would answer. */
const red: Red = {
  validarUrl: (texto) => {
    const url = new URL(texto)
    return url.port === new URL(base).port ? url : validarUrlDeEnlace(texto)
  },
  resolver: async (host) => (host === "audio.test" ? ["127.0.0.1"] : ["10.0.0.1"]),
  esPublica: (ip) => ip === "127.0.0.1",
}

beforeAll(async () => {
  sitio = createServer((req, res) => {
    res.on("close", () => {
      cerradas += 1
    })
    const ruta = rutas[req.url ?? ""]
    if (ruta) ruta(req, res)
    else res.writeHead(404).end()
  })
  await new Promise<void>((listo) => sitio.listen(0, "127.0.0.1", listo))
  base = `http://audio.test:${(sitio.address() as AddressInfo).port}`
})
afterAll(() => {
  sitio.closeAllConnections()
  sitio.close()
})
beforeEach(async () => {
  servidor.use(
    http.all("http://audio.test:*/*", () => passthrough()),
    // To the real connection: only its `lookup` can refuse it.
    http.all("http://interno.test/*", () => passthrough()),
  )
  carpeta = await mkdtemp(join(tmpdir(), "bajar-"))
  cerradas = 0
})
afterEach(() => rm(carpeta, { recursive: true, force: true }))

const bajar = (ruta: string, opciones: { maximoBytes?: number; esperaMs?: number } = {}) =>
  bajarAudio({ url: `${base}${ruta}`, destino: join(carpeta, "original"), red, ...opciones })

describe("bajarAudio", () => {
  it.each(["/a.mp3", "/sin-largo.mp3", "/salta"])("writes %s to disk and gives its fingerprint", async (ruta) => {
    const r = await bajar(ruta)

    expect(r).toEqual({
      estado: 200,
      tipo: "audio/mpeg",
      bytes: MP3.length,
      huella: createHash("sha256").update(MP3).digest("hex"),
    })
    expect(await readFile(join(carpeta, "original"))).toEqual(MP3)
  })

  it("does not write the body of an answer that is no success", async () => {
    expect(await bajar("/privado")).toEqual({ estado: 403, tipo: "", bytes: 0, huella: null })
    await expect(readFile(join(carpeta, "original"))).rejects.toThrow("ENOENT")
  })

  it("refuses a name that resolves inside, asked directly or through a redirect", async () => {
    await expect(bajar("/adentro")).rejects.toBeInstanceOf(EnlaceNoPermitido)
    const directo = bajarAudio({ url: "http://interno.test/a.mp3", destino: join(carpeta, "x"), red })
    await expect(directo).rejects.toBeInstanceOf(EnlaceNoPermitido)
  })

  it("gives up on a link that goes round", async () => {
    await expect(bajar("/vueltas")).rejects.toThrow("demasiadas redirecciones")
  })

  it.each(["/a.mp3", "/sin-largo.mp3"])("stops %s at the cap, said by the site or not", async (ruta) => {
    await expect(bajar(ruta, { maximoBytes: 2000 })).rejects.toBeInstanceOf(EnlaceDemasiadoGrande)
  })

  it.each([
    ["a download cut halfway", "/cortado.mp3", {}],
    ["a site that stops sending", "/lento.mp3", { esperaMs: 300 }],
  ])("fails so it is tried again: %s", async (_, ruta, opciones) => {
    await expect(bajar(ruta, opciones)).rejects.toThrow("No pude bajar el audio del enlace.")
  })
})

describe("mirarEnlace", () => {
  it("says what it is and what it weighs without downloading it", async () => {
    expect(await mirarEnlace({ url: `${base}/a.mp3`, red })).toEqual({
      estado: 200,
      tipo: "audio/mpeg",
      bytes: MP3.length,
      nombre: null,
    })
  })

  it("reads the name of a shared file and hangs up", async () => {
    expect(await mirarEnlace({ url: `${base}/drive`, red })).toEqual({
      estado: 200,
      tipo: "application/octet-stream",
      bytes: null,
      nombre: "Charla de pareja.m4a",
    })
    await expect.poll(() => cerradas).toBe(1)
  })
})

describe("fetchSeguro", () => {
  const url = (ruta: string) => base.replace("127.0.0.1", "audio.test") + ruta

  it("answers like fetch, with the headers it was given and the body unpacked", async () => {
    const respuesta = await fetchSeguro(red)(url("/feed"), { headers: { accept: "text/xml" } })
    expect(respuesta.status).toBe(200)
    expect(respuesta.headers.get("content-type")).toBe("application/rss+xml")
    expect(await respuesta.text()).toBe("<rss>text/xml</rss>")
  })

  it("leaves a redirect to whoever asked, and takes an answer without a body", async () => {
    expect((await fetchSeguro(red)(url("/salta"))).headers.get("location")).toBe("/a.mp3")
    expect((await fetchSeguro(red)(url("/vacio"))).status).toBe(204)
  })

  it("checks the very address it connects to", async () => {
    await expect(fetchSeguro(red)("http://interno.test/rss")).rejects.toThrow(EnlaceNoPermitido)
  })
})
