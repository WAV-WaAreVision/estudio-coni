import type { Parte } from "@/lib/ingesta/partes"

/** Fillers the auto-caption keeps and Gemini drops (or the other way round): they never count for a match. */
const MULETILLAS = new Set(["uh", "um", "uhhuh", "mm", "mmhmm", "mhm", "er", "ah"])
/** Two-word fillers, glued into one so they are dropped whole whether written with a hyphen or a space. */
const MULETILLAS_DOBLES = /\b(uh|mm)[\s\-\u2010\u2013\u2014]+(huh|hmm)\b/gu
/** Auto-captions have no hyphens: «self-harm» must stay two words, not become «selfharm». */
const SEPARADORES = /[-\u2010\u2013\u2014/]/gu

export interface Palabra {
  palabra: string
  segundo: number
  hasta: number
  hablante: string | null
}

/**
 * «a high a high» → «a high»: YouTube's captions repeat stutters that Gemini cleans, and vice versa.
 * The first occurrence stays, so a transcript word keeps the time and speaker it was first said with.
 */
function sinRepeticiones<T>(items: readonly T[], clave: (item: T) => string): T[] {
  const r: T[] = []
  const igual = (a: number, b: number) => clave(r[a]) === clave(r[b])
  for (const item of items) {
    r.push(item)
    const n = r.length
    if (n >= 2 && igual(n - 1, n - 2)) r.pop()
    else if (n >= 4 && igual(n - 1, n - 3) && igual(n - 2, n - 4)) r.splice(n - 2, 2)
  }
  return r
}

function palabrasSueltas(texto: string): string[] {
  return texto
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(MULETILLAS_DOBLES, "$1$2")
    .replace(SEPARADORES, " ")
    .replace(/[^\p{L}\p{N}\s]/gu, "")
    .split(/\s+/)
    .filter((p) => p !== "" && !MULETILLAS.has(p))
}

export function normalizar(texto: string): string[] {
  return sinRepeticiones(palabrasSueltas(texto), (p) => p)
}

/** Repeats are collapsed over the whole transcript, since a stutter can straddle two parts. */
export function palabrasDe(partes: readonly Parte[]): Palabra[] {
  const palabras = partes.flatMap((parte) => {
    const u = parte.ubicacion
    if (!("segundo" in u) || u.pista !== "voz") return []
    const hablante = u.hablante ?? null
    const hasta = u.hasta ?? u.segundo
    return palabrasSueltas(parte.texto).map((palabra) => ({ palabra, segundo: u.segundo, hasta, hablante }))
  })
  return sinRepeticiones(palabras, (p) => p.palabra)
}

export const UMBRAL_SEGURO = 0.8
export const UMBRAL_DUDOSO = 0.5
/** The best place must beat any other place by this much, or the cita could be either. */
export const MARGEN_MINIMO = 0.15
/** 19/20 - 16/20 is 0.1499999… in floating point; a margin of exactly 0.15 must still pass. */
const TOLERANCIA = 1e-9
/** Share of the matched words one speaker must hold. */
export const MAYORIA_DE_HABLANTE = 0.8
/** A window is the cita's length plus this share, for words Gemini heard that the caption lost. */
const HOLGURA = 0.3

export type Clase = "seguro" | "dudoso" | "sin_calce"

export interface Calce {
  clase: Clase
  puntaje: number
  segundoPuntaje: number
  etiqueta: string | null
  segundo: number | null
  hasta: number | null
}

const SIN_CALCE: Calce = {
  clase: "sin_calce",
  puntaje: 0,
  segundoPuntaje: 0,
  etiqueta: null,
  segundo: null,
  hasta: null,
}

const trigrama = (p: readonly string[], i: number) => `${p[i]} ${p[i + 1]} ${p[i + 2]}`

/** Indices of `ventana` that belong to a longest common subsequence with `cita`. */
function alineados(cita: readonly string[], ventana: readonly string[]): number[] {
  const n = cita.length
  const m = ventana.length
  const t: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0))
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      t[i][j] = cita[i] === ventana[j] ? t[i + 1][j + 1] + 1 : Math.max(t[i + 1][j], t[i][j + 1])
  const r: number[] = []
  for (let i = 0, j = 0; i < n && j < m; ) {
    if (cita[i] === ventana[j]) {
      r.push(j)
      i++
      j++
    } else if (t[i + 1][j] >= t[i][j + 1]) i++
    else j++
  }
  return r
}

/**
 * Window starts worth scoring: where a trigram of the cita appears, shifted back to where the cita would start.
 * A word inserted or lost moves the implied start of the trigrams after it, so a start counts every distinct
 * trigram of the cita whose implied start lies within the window's slack of it.
 */
function comienzos(cita: readonly string[], palabras: readonly Palabra[], largo: number): number[] {
  if (cita.length < 3) return palabras.map((_, i) => i).filter((i) => palabras[i].palabra === cita[0])
  const enCita = new Map<string, number[]>()
  for (let k = 0; k + 2 < cita.length; k++) enCita.set(trigrama(cita, k), [...(enCita.get(trigrama(cita, k)) ?? []), k])
  const texto = palabras.map((p) => p.palabra)
  const aciertos: { implicito: number; k: number }[] = []
  for (let i = 0; i + 2 < texto.length; i++)
    for (const k of enCita.get(trigrama(texto, i)) ?? []) aciertos.push({ implicito: i - k, k })
  aciertos.sort((a, b) => a.implicito - b.implicito)
  const atras = Math.floor((largo - cita.length) / 2)
  const minimo = cita.length >= 6 ? 2 : 1
  const enRango = new Map<number, number>()
  const sumar = (k: number, d: number) => {
    const n = (enRango.get(k) ?? 0) + d
    if (n === 0) enRango.delete(k)
    else enRango.set(k, n)
  }
  const inicios = new Set<number>()
  let desde = 0
  let hasta = 0
  for (const { implicito } of aciertos) {
    while (hasta < aciertos.length && aciertos[hasta].implicito <= implicito + atras) sumar(aciertos[hasta++].k, 1)
    while (aciertos[desde].implicito < implicito - atras) sumar(aciertos[desde++].k, -1)
    if (enRango.size >= minimo) inicios.add(Math.max(0, implicito - atras))
  }
  return [...inicios]
}

/**
 * The matched indices from the first to the last that sit next to another match. The LCS happily takes a lone
 * «and» or «the» from the window's slack, which belongs to the neighbouring segment and maybe another speaker;
 * it still counts for the score, but not for where the cita is or who said it.
 */
function nucleo(indices: readonly number[]): readonly number[] {
  const enRacha = (n: number) => indices[n - 1] === indices[n] - 1 || indices[n + 1] === indices[n] + 1
  const desde = indices.findIndex((_, n) => enRacha(n))
  if (desde === -1) return indices
  const hasta = indices.findLastIndex((_, n) => enRacha(n))
  return indices.slice(desde, hasta + 1)
}

export function calzar(textoDeCita: string, palabras: readonly Palabra[]): Calce {
  const cita = normalizar(textoDeCita)
  if (cita.length === 0) return SIN_CALCE
  const largo = Math.ceil(cita.length * (1 + HOLGURA))
  const puntuados = comienzos(cita, palabras, largo).map((inicio) => {
    const ventana = palabras.slice(inicio, inicio + largo)
    const indices = alineados(
      cita,
      ventana.map((p) => p.palabra),
    ).map((j) => inicio + j)
    return { inicio, indices, puntaje: indices.length / cita.length }
  })
  if (puntuados.length === 0) return SIN_CALCE
  puntuados.sort((a, b) => b.puntaje - a.puntaje || a.inicio - b.inicio)
  const mejor = puntuados[0]
  const otro = puntuados.find((p) => Math.abs(p.inicio - mejor.inicio) >= largo)
  const segundoPuntaje = otro?.puntaje ?? 0
  const centro = nucleo(mejor.indices)
  const primero = palabras[centro[0]]
  const ultimo = palabras[centro[centro.length - 1]]
  const porHablante = new Map<string | null, number>()
  for (const i of centro) porHablante.set(palabras[i].hablante, (porHablante.get(palabras[i].hablante) ?? 0) + 1)
  const [etiqueta, cuantas] = [...porHablante].sort((a, b) => b[1] - a[1])[0]
  const unaVoz = etiqueta !== null && cuantas / centro.length >= MAYORIA_DE_HABLANTE
  const redondo = (x: number) => Number(x.toFixed(3))
  const base = {
    puntaje: redondo(mejor.puntaje),
    segundoPuntaje: redondo(segundoPuntaje),
    etiqueta,
    segundo: primero.segundo,
    hasta: ultimo.hasta,
  }
  if (mejor.puntaje >= UMBRAL_SEGURO && mejor.puntaje - segundoPuntaje >= MARGEN_MINIMO - TOLERANCIA && unaVoz)
    return { clase: "seguro", ...base }
  if (mejor.puntaje >= UMBRAL_DUDOSO) return { clase: "dudoso", ...base }
  return SIN_CALCE
}
