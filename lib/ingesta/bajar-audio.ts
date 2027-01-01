import { createHash } from "node:crypto"
import { createWriteStream } from "node:fs"
import http, { type IncomingMessage } from "node:http"
import https from "node:https"
import type { LookupFunction } from "node:net"
import { isIP } from "node:net"
import { pipeline, type Readable, Transform } from "node:stream"
import { pipeline as pipelineAsync } from "node:stream/promises"
import { createBrotliDecompress, createGunzip, createInflate } from "node:zlib"
import { TAMANO_MAXIMO_BYTES } from "@/lib/dominio/biblioteca/subir"
import { Falla } from "@/lib/dominio/falla"
import {
  EnlaceDemasiadoGrande,
  EnlaceNoPermitido,
  esDireccionPublica,
  type FetchDeEnlace,
  MAXIMO_REDIRECCIONES,
  type Resolver,
  resolverDns,
  validarUrlDeEnlace,
} from "@/lib/ingesta/red-segura"

/*
 * Audio from a link, straight to disk. Unlike `descargarEnlace` (text, never echoed) these bytes are stored and played,
 * so the address is checked inside the connection's own `lookup`: what is validated is what is connected to, and a DNS
 * server that changes its answer between both gains nothing.
 */

/** Injected so a test can use a server of this machine; the real one lets nothing internal through. */
export interface Red {
  validarUrl: (texto: string) => URL
  resolver: Resolver
  esPublica: (ip: string) => boolean
}

const RED_REAL: Red = { validarUrl: validarUrlDeEnlace, resolver: resolverDns, esPublica: esDireccionPublica }
const SALTOS = new Set([301, 302, 303, 307, 308])
/** 2 GB at 3 MB/s. */
export const ESPERA_DE_DESCARGA_MS = 12 * 60_000
const ESPERA_DE_MIRADA_MS = 10_000

const lookupSeguro =
  ({ resolver, esPublica }: Red): LookupFunction =>
  (anfitrion, opciones, responder) => {
    resolver(anfitrion).then(
      (direcciones) => {
        const [primera] = direcciones
        if (primera === undefined) return responder(new EnlaceNoPermitido("no encuentro esa dirección"), "", 4)
        if (!direcciones.every(esPublica)) return responder(new EnlaceNoPermitido("es una dirección interna"), "", 4)
        const todas = direcciones.map((address) => ({ address, family: isIP(address) }))
        if (opciones.all) responder(null, todas)
        else responder(null, primera, isIP(primera))
      },
      (error: NodeJS.ErrnoException) => responder(error, "", 4),
    )
  }

function pedir(
  url: URL,
  red: Red,
  signal: AbortSignal | undefined,
  cabeceras: Record<string, string> = {},
): Promise<IncomingMessage> {
  return new Promise((resolver, rechazar) => {
    const { get } = url.protocol === "https:" ? https : http
    get(
      url,
      {
        signal,
        // One connection per request: a kept one would skip `lookup`, and with it the check.
        agent: false,
        lookup: lookupSeguro(red),
        headers: { accept: "*/*", "accept-encoding": "identity", "user-agent": "ConidollyBot/1.0", ...cabeceras },
      },
      resolver,
    ).on("error", rechazar)
  })
}

const DESCOMPRIMIR: Record<string, () => Transform> = {
  gzip: createGunzip,
  deflate: createInflate,
  br: createBrotliDecompress,
}

/** `Readable.toWeb` answers Node's own stream type, which `Response` does not take. */
function comoWeb(cuerpo: Readable): ReadableStream<Uint8Array> {
  const trozos = cuerpo[Symbol.asyncIterator]()
  return new ReadableStream({
    async pull(control) {
      const { done, value } = await trozos.next()
      if (done) control.close()
      else control.enqueue(new Uint8Array(value))
    },
    cancel: () => void cuerpo.destroy(),
  })
}

/** A `fetch` for `descargarEnlace` that connects to the address it checked. Redirects are left to the caller. */
export function fetchSeguro(red: Red = RED_REAL): FetchDeEnlace {
  return async (entrada, init) => {
    const url = red.validarUrl(entrada instanceof Request ? entrada.url : String(entrada))
    const cabeceras = Object.fromEntries(new Headers(init?.headers))
    const respuesta = await pedir(url, red, init?.signal ?? undefined, cabeceras)
    const headers = new Headers()
    for (const nombre of ["content-type", "location"]) {
      const valor = respuesta.headers[nombre]
      if (typeof valor === "string") headers.set(nombre, valor)
    }
    const status = respuesta.statusCode ?? 502
    if ([204, 205, 304].includes(status)) {
      respuesta.destroy()
      return new Response(null, { status, headers })
    }
    // Some servers compress whatever they are asked.
    const descomprimir = DESCOMPRIMIR[respuesta.headers["content-encoding"] ?? ""]
    // An error on either side reaches whoever reads the body.
    const cuerpo = descomprimir ? pipeline(respuesta, descomprimir(), () => {}) : respuesta
    return new Response(comoWeb(cuerpo), { status, headers })
  }
}

/** The answer after its redirects, with its body still to be read. */
async function abrir(direccion: string, red: Red, signal: AbortSignal): Promise<IncomingMessage> {
  let url = red.validarUrl(direccion)
  for (let salto = 0; ; salto++) {
    const respuesta = await pedir(url, red, signal)
    const destino = SALTOS.has(respuesta.statusCode ?? 0) ? respuesta.headers.location : undefined
    if (destino === undefined) return respuesta
    respuesta.destroy()
    if (salto >= MAXIMO_REDIRECCIONES) throw new EnlaceNoPermitido("tiene demasiadas redirecciones")
    url = red.validarUrl(new URL(destino, url).href)
  }
}

const tipoDe = (respuesta: IncomingMessage) =>
  (respuesta.headers["content-type"] ?? "").split(";")[0]?.trim().toLowerCase() ?? ""

function largoDe(respuesta: IncomingMessage): number | null {
  const largo = Number(respuesta.headers["content-length"] ?? Number.NaN)
  return Number.isSafeInteger(largo) && largo > 0 ? largo : null
}

function nombreDe(respuesta: IncomingMessage): string | null {
  const cabecera = respuesta.headers["content-disposition"] ?? ""
  const codificado = /filename\*=UTF-8''([^;]+)/i.exec(cabecera)?.[1]
  if (codificado) {
    try {
      return decodeURIComponent(codificado.trim())
    } catch (error) {
      // A badly encoded name: the plain one below is there for that.
      if (!(error instanceof URIError)) throw error
    }
  }
  return /filename="?([^";]+)"?/i.exec(cabecera)?.[1]?.trim() ?? null
}

const esExito = (estado: number) => estado >= 200 && estado < 300

/** What a link is, by its headers alone: the connection is closed without downloading the file. */
export async function mirarEnlace(entrada: {
  url: string
  red?: Red
}): Promise<{ estado: number; tipo: string; bytes: number | null; nombre: string | null }> {
  const respuesta = await abrir(entrada.url, entrada.red ?? RED_REAL, AbortSignal.timeout(ESPERA_DE_MIRADA_MS))
  respuesta.destroy()
  return {
    estado: respuesta.statusCode ?? 0,
    tipo: tipoDe(respuesta),
    bytes: largoDe(respuesta),
    nombre: nombreDe(respuesta),
  }
}

export interface AudioBajado {
  estado: number
  tipo: string
  bytes: number
  /** SHA-256; null when the answer was no success and nothing was written. */
  huella: string | null
}

/** Streams the file to `destino`. A cut or slow download is a plain Error (Trigger.dev retries it). */
export async function bajarAudio(entrada: {
  url: string
  destino: string
  red?: Red
  maximoBytes?: number
  esperaMs?: number
}): Promise<AudioBajado> {
  const maximo = entrada.maximoBytes ?? TAMANO_MAXIMO_BYTES
  const pasado = () => new EnlaceDemasiadoGrande(Math.round(maximo / 1024 ** 2))
  const signal = AbortSignal.timeout(entrada.esperaMs ?? ESPERA_DE_DESCARGA_MS)
  try {
    const respuesta = await abrir(entrada.url, entrada.red ?? RED_REAL, signal)
    const estado = respuesta.statusCode ?? 0
    const tipo = tipoDe(respuesta)
    if (!esExito(estado)) {
      respuesta.destroy()
      return { estado, tipo, bytes: 0, huella: null }
    }
    if ((largoDe(respuesta) ?? 0) > maximo) {
      respuesta.destroy()
      throw pasado()
    }
    const sha = createHash("sha256")
    let bytes = 0
    const medidor = new Transform({
      transform(trozo: Buffer, _codificacion, seguir) {
        bytes += trozo.byteLength
        if (bytes > maximo) return seguir(pasado())
        sha.update(trozo)
        seguir(null, trozo)
      },
    })
    await pipelineAsync(respuesta, medidor, createWriteStream(entrada.destino), { signal })
    return { estado, tipo, bytes, huella: sha.digest("hex") }
  } catch (error) {
    if (error instanceof Falla) throw error
    throw new Error("No pude bajar el audio del enlace.", { cause: error })
  }
}
