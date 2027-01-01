import { execFile } from "node:child_process"
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { promisify } from "node:util"
import { FallaDeConfiguracion } from "@/lib/dominio/falla"
import { SOLO_MEDIOS } from "@/lib/ingesta/formato-de-medio"
import { buscarFfmpeg } from "@/lib/video/ffmpeg"

const ejecutar = promisify(execFile)

export interface Fotograma {
  segundo: number
  jpeg: Uint8Array
}

export interface LineaDePantalla {
  desde: number
  hasta: number
  texto: string
}

const ANCHO_FOTOGRAMA = 720
const ESPERA_FFMPEG_MS = 5 * 60_000
// The whole video is decoded once: an hour of it takes far longer than one frame.
const ESPERA_DEL_VIDEO_MS = 15 * 60_000
const SALIDA_MAXIMA_BYTES = 64 * 1024 * 1024

// Difference hash: 9x8 gray samples give 8x8 comparisons between horizontal neighbours.
const COLUMNAS = 9
const FILAS = 8
const BYTES_POR_HASH = COLUMNAS * FILAS
const BYTES_DE_MUESTRA = BYTES_POR_HASH * 2
// Subtitles live in the bottom 40% of a vertical video.
const FRACCION_FRANJA_INICIO = 0.6
// Max differing bits (of 64) for two frames to count as the same picture. A new subtitle line flips several bits
// of the band hash; a re-encoding artefact flips almost none.
export const UMBRAL_FRANJA = 4
export const UMBRAL_COMPLETO = 8

// Near-identical lines (one misread letter) are the same line.
export const SIMILITUD_MINIMA_DE_LINEA = 0.85

// Memory bound: every frame is held as a JPEG, so a long video is sampled more sparsely instead of read whole.
export const MAXIMO_FOTOGRAMAS = 600

// Sampling this far apart, the keyframes are enough: decoding only them took 34 times less on a long video.
const INTERVALO_DE_SOLO_CLAVES = 5

/** ffmpeg did not finish with the video in the time it is given: another try would end the same way. */
export class FotogramasSinTiempo extends Error {
  constructor(causa: unknown) {
    super("ffmpeg no alcanzó a sacar los fotogramas del video.", { cause: causa })
    this.name = "FotogramasSinTiempo"
  }
}

/** Node also kills a process that writes too much, and says so in `code`. */
function seAcaboElTiempo(error: unknown): boolean {
  if (!(error instanceof Error) || !("killed" in error) || error.killed !== true) return false
  return !("code" in error && error.code === "ERR_CHILD_PROCESS_STDIO_MAXBUFFER")
}

/** Seconds between frames: the requested one, widened so the video yields at most MAXIMO_FOTOGRAMAS. */
export function intervaloDeMuestreo(duracion: number, cadaSegundos: number): number {
  return Math.max(cadaSegundos, Math.ceil(duracion / MAXIMO_FOTOGRAMAS))
}

/** Any ffmpeg that runs: frames only need crop, scale, vstack and rawvideo, not libass. */
export async function buscarFfmpegBasico(
  entorno: Record<string, string | undefined> = process.env,
): Promise<string | null> {
  for (const candidato of [entorno.CONI_FFMPEG, entorno.FFMPEG_PATH, "ffmpeg"]) {
    if (!candidato) continue
    try {
      await ejecutar(candidato, ["-version"], { timeout: 30_000 })
      return candidato
    } catch {
      // Not installed or not runnable: for a search, that is simply "not a candidate".
    }
  }
  return null
}

async function elegirFfmpeg(ffmpeg: string | undefined): Promise<string> {
  const elegido = ffmpeg ?? (await buscarFfmpeg()) ?? (await buscarFfmpegBasico())
  if (!elegido) throw new FallaDeConfiguracion("No encuentro ffmpeg para leer el video.")
  return elegido
}

async function enCarpetaTemporal<T>(trabajo: (carpeta: string) => Promise<T>): Promise<T> {
  const carpeta = await mkdtemp(join(tmpdir(), "coni-fotogramas-"))
  try {
    return await trabajo(carpeta)
  } finally {
    await rm(carpeta, { recursive: true, force: true })
  }
}

/**
 * One JPEG every `cadaSegundos` seconds, 720 px wide. From only the keyframes, the picture of an instant is the last
 * keyframe; the last one is held until the end (`tpad`), or a video with sparse keyframes would lose its final frames.
 */
export async function extraerFotogramas(
  archivo: string,
  opciones: { cadaSegundos: number; duracion: number; ffmpeg?: string; esperaMs?: number },
): Promise<Fotograma[]> {
  const ffmpeg = await elegirFfmpeg(opciones.ffmpeg)
  const cada = intervaloDeMuestreo(opciones.duracion, opciones.cadaSegundos)
  const soloClaves = cada >= INTERVALO_DE_SOLO_CLAVES
  return enCarpetaTemporal(async (carpeta) => {
    await ejecutar(
      ffmpeg,
      [
        "-hide_banner",
        "-v",
        "error",
        ...(soloClaves ? ["-skip_frame", "nokey"] : []),
        ...SOLO_MEDIOS,
        "-i",
        archivo,
        "-vf",
        `${soloClaves ? "tpad=stop=-1:stop_mode=clone," : ""}fps=1/${cada},scale=${ANCHO_FOTOGRAMA}:-2`,
        ...(soloClaves ? ["-t", String(opciones.duracion)] : []),
        "-q:v",
        "4",
        "cuadro-%05d.jpg",
      ],
      { cwd: carpeta, timeout: opciones.esperaMs ?? ESPERA_DEL_VIDEO_MS },
    ).catch((error: unknown) => {
      throw seAcaboElTiempo(error) ? new FotogramasSinTiempo(error) : error
    })
    const archivos = (await readdir(carpeta)).filter((nombre) => nombre.startsWith("cuadro-")).sort()
    return Promise.all(
      archivos.map(async (archivo, indice) => ({
        segundo: indice * cada,
        jpeg: new Uint8Array(await readFile(join(carpeta, archivo))),
      })),
    )
  })
}

/**
 * At most `maximo` frames (two or more), spread over the time of the video and not over the list: what is on screen at
 * each even instant, once. A stretch that changes every second cannot push out the slides of the rest.
 */
export function repartir<T extends { segundo: number }>(
  fotogramas: readonly T[],
  { duracion, maximo }: { duracion: number; maximo: number },
): T[] {
  if (fotogramas.length <= maximo) return [...fotogramas]
  const elegidos = new Set<T>()
  for (let i = 0; i < maximo; i++) {
    const instante = (i * duracion) / (maximo - 1)
    const visible = fotogramas.findLast((f) => f.segundo <= instante)
    if (visible) elegidos.add(visible)
  }
  return [...elegidos]
}

export interface HashesDeFotograma {
  franja: string
  completo: string
}

function dHash(muestra: Uint8Array, desde: number): string {
  let hash = ""
  for (let fila = 0; fila < FILAS; fila++) {
    for (let columna = 0; columna < COLUMNAS - 1; columna++) {
      const izquierda = muestra[desde + fila * COLUMNAS + columna] ?? 0
      const derecha = muestra[desde + fila * COLUMNAS + columna + 1] ?? 0
      hash += izquierda > derecha ? "1" : "0"
    }
  }
  return hash
}

/** The two dHashes of a 9x16 gray sample: the bottom band in the first 72 bytes, the whole frame in the last 72. */
export function hashesDeMuestra(muestra: Uint8Array): HashesDeFotograma {
  if (muestra.length !== BYTES_DE_MUESTRA) {
    throw new Error(`La muestra de un fotograma debe tener ${BYTES_DE_MUESTRA} bytes y trae ${muestra.length}.`)
  }
  return { franja: dHash(muestra, 0), completo: dHash(muestra, BYTES_POR_HASH) }
}

/** Number of positions where two equal-length bit strings differ. */
export function distanciaHamming(a: string, b: string): number {
  let bits = 0
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) bits++
  return bits
}

// Band and whole frame, each shrunk to 9x8 gray and stacked: one ffmpeg pass gives both samples.
const FILTRO_DE_MUESTRA = [
  "split[a][b]",
  `[a]crop=iw:ih*${1 - FRACCION_FRANJA_INICIO}:0:ih*${FRACCION_FRANJA_INICIO},scale=${COLUMNAS}:${FILAS}:flags=area,format=gray[franja]`,
  `[b]scale=${COLUMNAS}:${FILAS}:flags=area,format=gray[completo]`,
  "[franja][completo]vstack",
].join(";")

async function muestraDe(ffmpeg: string, carpeta: string, indice: number, jpeg: Uint8Array): Promise<Uint8Array> {
  const archivo = join(carpeta, `cuadro-${indice}.jpg`)
  await writeFile(archivo, jpeg)
  const { stdout } = await ejecutar(
    ffmpeg,
    ["-hide_banner", "-v", "error", "-i", archivo, "-vf", FILTRO_DE_MUESTRA, "-frames:v", "1", "-f", "rawvideo", "-"],
    { encoding: "buffer", maxBuffer: SALIDA_MAXIMA_BYTES, timeout: ESPERA_FFMPEG_MS },
  )
  return new Uint8Array(stdout)
}

/** Drops each frame that looks like the previous kept one, in its subtitle band and as a whole. */
export async function deduplicarFotogramas(
  fotogramas: readonly Fotograma[],
  opciones: { ffmpeg?: string } = {},
): Promise<Fotograma[]> {
  if (fotogramas.length === 0) return []
  const ffmpeg = await elegirFfmpeg(opciones.ffmpeg)
  return enCarpetaTemporal(async (carpeta) => {
    const conservados: Fotograma[] = []
    let anterior: HashesDeFotograma | undefined
    for (const [indice, fotograma] of fotogramas.entries()) {
      const hashes = hashesDeMuestra(await muestraDe(ffmpeg, carpeta, indice, fotograma.jpeg))
      const repetido =
        anterior !== undefined &&
        distanciaHamming(hashes.franja, anterior.franja) <= UMBRAL_FRANJA &&
        distanciaHamming(hashes.completo, anterior.completo) <= UMBRAL_COMPLETO
      if (!repetido) {
        conservados.push(fotograma)
        anterior = hashes
      }
    }
    return conservados
  })
}

function normalizar(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, "")
    .replace(/\s+/g, " ")
    .trim()
}

function distanciaDeEdicion(a: string, b: string): number {
  let fila = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    const nueva = [i]
    for (let j = 1; j <= b.length; j++) {
      const costo = a[i - 1] === b[j - 1] ? 0 : 1
      nueva[j] = Math.min((fila[j] ?? 0) + 1, (nueva[j - 1] ?? 0) + 1, (fila[j - 1] ?? 0) + costo)
    }
    fila = nueva
  }
  return fila[b.length] ?? 0
}

function sonLaMismaLinea(a: string, b: string): boolean {
  const largo = Math.max(a.length, b.length)
  return largo === 0 || 1 - distanciaDeEdicion(a, b) / largo >= SIMILITUD_MINIMA_DE_LINEA
}

/** Merges consecutive readings of the same line into one span. An empty reading ends the span. */
export function unirLineasDePantalla(lecturas: readonly { segundo: number; texto: string }[]): LineaDePantalla[] {
  const lineas: LineaDePantalla[] = []
  let normalizadaActual: string | undefined
  for (const { segundo, texto } of lecturas) {
    const normalizada = normalizar(texto)
    if (normalizada === "") {
      normalizadaActual = undefined
      continue
    }
    const ultima = lineas.at(-1)
    if (ultima && normalizadaActual !== undefined && sonLaMismaLinea(normalizadaActual, normalizada)) {
      ultima.hasta = segundo
    } else {
      lineas.push({ desde: segundo, hasta: segundo, texto })
      normalizadaActual = normalizada
    }
  }
  return lineas
}
