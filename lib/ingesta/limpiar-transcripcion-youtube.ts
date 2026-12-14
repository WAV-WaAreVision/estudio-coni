import type { Linea } from "@/lib/atribucion/json3"
import { finDeOracion } from "@/lib/dominio/oraciones"
import type { Parte } from "@/lib/ingesta/partes"

const CIERRE_DE_TARJETA = /^(?:\.\.\.|…)\s*(?:más|more)$/i
// A card is a short title plus its description: never more than a handful of lines.
const MAXIMO_LINEAS_DE_TARJETA = 6

const UNIDAD = "(?:horas?|hours?|minutos?|minutes?|segundos?|seconds?)"
const DURACION = `\\d+\\s*${UNIDAD}(?:(?:\\s*,\\s*|\\s+y\\s+|\\s+and\\s+|\\s*,\\s*and\\s+)\\d+\\s*${UNIDAD})*`
// "Mostrar transcripción" glues the clock (M:SS or H:MM:SS) to its spoken form ("0:000 segundos").
const PREFIJO_PEGADO = new RegExp(`^\\d+(?::\\d{2}){1,2}${DURACION}`, "i")
const SOLO_RELOJ = /^\d+(?::\d{2}){1,2}$/
const ETIQUETA_DE_SONIDO = /\[[\p{L}\s♪-]{1,30}\]/gu

function sinTarjetas(lineas: string[]): string[] {
  const resultado = [...lineas]
  for (let i = resultado.length - 1; i >= 0; i--) {
    if (!CIERRE_DE_TARJETA.test((resultado[i] ?? "").trim())) continue
    let inicio = i
    while (inicio > 0 && (resultado[inicio - 1] ?? "").trim() !== "") inicio--
    const largo = i - inicio + 1
    const esTarjeta = inicio > 0 && largo >= 3 && largo <= MAXIMO_LINEAS_DE_TARJETA
    resultado.splice(esTarjeta ? inicio : i, esTarjeta ? largo : 1)
    i = Math.min(i, resultado.length)
  }
  return resultado
}

function sinMarcaDeTiempo(linea: string): string {
  const recortada = linea.trim()
  if (SOLO_RELOJ.test(recortada)) return ""
  return recortada.replace(PREFIJO_PEGADO, "")
}

/** Turns the text copied from YouTube's "Mostrar transcripción" into plain flowing speech. */
export function limpiarTranscripcionDeYoutube(texto: string): string {
  return sinTarjetas(texto.split(/\r?\n/))
    .map(sinMarcaDeTiempo)
    .join(" ")
    .replace(ETIQUETA_DE_SONIDO, " ")
    .replace(/\s+/g, " ")
    .trim()
}

// A clock that opens a stretch: alone on its line or glued to its spoken duration, the two forms the cleaner strips.
const RELOJ_AL_INICIO = new RegExp(`^(\\d+(?::\\d{2}){1,2})(?:${DURACION}|$)`, "i")

function aSegundos(reloj: string): number {
  return reloj.split(":").reduce((total, parte) => total * 60 + Number(parte), 0)
}

const limpio = (lineas: string[]): string =>
  lineas.join(" ").replace(ETIQUETA_DE_SONIDO, " ").replace(/\s+/g, " ").trim()

// Like Scribe's segments: a stanza never runs 30 seconds past its first clock without a sentence end.
const ESTROFA_MAXIMA_SEGUNDOS = 30

const ultimaPalabra = (texto: string): string => texto.split(" ").at(-1) ?? ""

/** A subtitle line and the clock that opens it; text without a clock of its own goes with the one before. */
interface Subtitulo {
  segundo: number
  lineas: string[]
}

/**
 * The lines after each clock. A clock lower than the last one read does not open a subtitle: it is dropped like the
 * cleaner drops it, and the words after it stay with the subtitle before.
 */
function subtitulos(texto: string): { antesDelPrimerReloj: string[]; lista: Subtitulo[] } {
  const antesDelPrimerReloj: string[] = []
  const lista: Subtitulo[] = []
  for (const linea of sinTarjetas(texto.split(/\r?\n/))) {
    const recortada = linea.trim()
    const reloj = RELOJ_AL_INICIO.exec(recortada)
    const anterior = lista.at(-1)
    const segundo = reloj?.[1] === undefined ? null : aSegundos(reloj[1])
    if (reloj && segundo !== null && (anterior === undefined || segundo >= anterior.segundo)) {
      lista.push({ segundo, lineas: [recortada.slice(reloj[0].length)] })
      continue
    }
    ;(anterior?.lineas ?? antesDelPrimerReloj).push(reloj ? sinMarcaDeTiempo(recortada) : recortada)
  }
  return { antesDelPrimerReloj, lista }
}

/**
 * The caption lines of a transcript copied from YouTube's "Mostrar transcripción" (issue #166): one per clock, cleaned,
 * ending at the next line's clock (the last at its own). Empty subtitles (only a sound label) are dropped. The text
 * before the first clock comes apart: it has no minute.
 */
export function lineasDeTranscripcionDeYoutube(texto: string): { inicio: string; lineas: Linea[] } {
  const { antesDelPrimerReloj, lista } = subtitulos(texto)
  const dichos = lista.map((s) => ({ segundo: s.segundo, texto: limpio(s.lineas) })).filter((d) => d.texto !== "")
  const lineas = dichos.map((d, i): Linea => [d.segundo, dichos[i + 1]?.segundo ?? d.segundo, d.texto])
  return { inicio: limpio(antesDelPrimerReloj), lineas }
}

/**
 * Stanzas like Scribe's segments: one closes at a sentence end, before a clock 30 seconds or more after its first,
 * and (with speakers) where the speaker changes; it ends at the next stanza's clock. Each stanza carries its speaker.
 */
export function estrofasDeLineas(lineas: readonly Linea[], hablantes?: readonly (string | null)[]): Parte[] {
  const estrofas: { segundo: number; texto: string; hablante: string | null }[] = []
  let abierta: { segundo: number; dichos: string[]; hablante: string | null } | null = null
  const cerrar = () => {
    if (abierta)
      estrofas.push({ segundo: abierta.segundo, texto: abierta.dichos.join(" "), hablante: abierta.hablante })
    abierta = null
  }
  lineas.forEach(([segundo, , dicho], i) => {
    const hablante = hablantes?.[i] ?? null
    if (abierta !== null && (segundo - abierta.segundo >= ESTROFA_MAXIMA_SEGUNDOS || hablante !== abierta.hablante))
      cerrar()
    if (abierta === null) abierta = { segundo, dichos: [], hablante }
    abierta.dichos.push(dicho)
    if (finDeOracion(ultimaPalabra(dicho))) cerrar()
  })
  cerrar()
  return estrofas.map((estrofa, i): Parte => {
    const siguiente = estrofas[i + 1]?.segundo
    const hasta = siguiente !== undefined && siguiente > estrofa.segundo ? { hasta: siguiente } : {}
    const quien = estrofa.hablante === null ? {} : { hablante: estrofa.hablante }
    return { texto: estrofa.texto, ubicacion: { segundo: estrofa.segundo, ...hasta, ...quien, pista: "voz" } }
  })
}

/**
 * The parts of a transcript copied from YouTube's "Mostrar transcripción", so every claim keeps its minute (change
 * 5a): the stanzas of its lines. Text before the first clock is a part without minute; without any clock it is the
 * cleaned text as one part, exactly as before.
 */
export function partesDeTranscripcionDeYoutube(texto: string): Parte[] {
  const { inicio, lineas } = lineasDeTranscripcionDeYoutube(texto)
  if (lineas.length === 0) {
    const todo = limpiarTranscripcionDeYoutube(texto)
    return todo === "" ? [] : [{ texto: todo, ubicacion: { pagina: null } }]
  }
  const sinMinuto: Parte[] = inicio === "" ? [] : [{ texto: inicio, ubicacion: { pagina: null } }]
  return [...sinMinuto, ...estrofasDeLineas(lineas)]
}
