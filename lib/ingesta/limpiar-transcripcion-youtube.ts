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

/**
 * The parts of a transcript copied from YouTube's "Mostrar transcripción", one per clock, so every claim keeps its
 * minute (change 5a). A part ends at the next clock when that one is later. Text before the first clock is a part
 * without minute; without any clock it is the cleaned text as one part, exactly as before.
 */
export function partesDeTranscripcionDeYoutube(texto: string): Parte[] {
  const antesDelPrimerReloj: string[] = []
  const tramos: { segundo: number; lineas: string[] }[] = []
  for (const linea of sinTarjetas(texto.split(/\r?\n/))) {
    const recortada = linea.trim()
    const reloj = RELOJ_AL_INICIO.exec(recortada)
    if (reloj?.[1]) {
      tramos.push({ segundo: aSegundos(reloj[1]), lineas: [recortada.slice(reloj[0].length)] })
      continue
    }
    ;(tramos.at(-1)?.lineas ?? antesDelPrimerReloj).push(recortada)
  }
  if (tramos.length === 0) {
    const todo = limpiarTranscripcionDeYoutube(texto)
    return todo === "" ? [] : [{ texto: todo, ubicacion: { pagina: null } }]
  }
  const inicio = limpio(antesDelPrimerReloj)
  const sinMinuto: Parte[] = inicio === "" ? [] : [{ texto: inicio, ubicacion: { pagina: null } }]
  return [
    ...sinMinuto,
    ...tramos.flatMap((t, i): Parte[] => {
      const dicho = limpio(t.lineas)
      if (dicho === "") return []
      const siguiente = tramos[i + 1]?.segundo
      const hasta = siguiente !== undefined && siguiente > t.segundo ? { hasta: siguiente } : {}
      return [{ texto: dicho, ubicacion: { segundo: t.segundo, ...hasta, pista: "voz" } }]
    }),
  ]
}
