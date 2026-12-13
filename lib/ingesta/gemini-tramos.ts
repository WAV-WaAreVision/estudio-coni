import type { Parte, PistaDeHablante } from "@/lib/ingesta/partes"

// Change 5c: Gemini reads a YouTube video in overlapping windows and the result is checked against the real duration
// (the 2026-11-09 test saw a 45-minute request skip 41:30 to 44:50 without saying so).
export const SEGUNDOS_POR_VENTANA = 1200
export const SOLAPE_SEGUNDOS = 60
/** A silence up to this long is a pause; longer, Gemini probably skipped it. */
export const HUECO_MAXIMO_SEGUNDOS = 90
/** Past this share of the duration missing, the material fails instead of being saved with gaps. */
export const FALTANTE_MAXIMO = 0.25
export const RELLENO_DEL_HUECO_SEGUNDOS = 30
const TOLERANCIA_SEGUNDOS = 5

export type Ventana = { numero: number; desde: number; hasta: number }
export type Hueco = { desde: number; hasta: number }
/** One speaker turn as Gemini answers it; times in seconds of the whole video. `pista` is a one-line description. */
export type Segmento = {
  inicio: number
  fin: number
  hablante: string
  nombre: string | null
  pista: string | null
  texto: string
}

/** Windows of 20 minutes, each starting one minute before the previous one ends, the last clipped to the duration. */
export function ventanasDe(segundos: number): Ventana[] {
  if (!(segundos > 0)) throw new Error(`No hay ventanas para un video de ${segundos} segundos.`)
  const ventanas: Ventana[] = []
  let desde = 0
  for (;;) {
    const hasta = Math.min(desde + SEGUNDOS_POR_VENTANA, segundos)
    ventanas.push({ numero: ventanas.length + 1, desde, hasta })
    if (hasta >= segundos) return ventanas
    desde = hasta - SOLAPE_SEGUNDOS
  }
}

const porInicio = (a: Segmento, b: Segmento) => a.inicio - b.inicio

export type DeVentana = { ventana: Ventana; segmentos: readonly Segmento[] }

/**
 * Joins the windows in order of start, cutting each overlap at its middle (30 s before the earlier window ends): the
 * earlier window keeps what starts up to the cut, the later one what starts after it. A segment lasts 30 s at most, so
 * one that starts by the cut ends inside the earlier window, and one cut short by the window's end starts after the
 * cut, where the later window heard it whole.
 */
export function unirVentanas(porVentana: readonly DeVentana[]): Segmento[] {
  // A window that came back empty cuts nothing: its neighbour keeps what it heard, and the gap check sees the rest.
  const ordenadas = porVentana.filter((v) => v.segmentos.length > 0).sort((a, b) => a.ventana.desde - b.ventana.desde)
  const corte = (i: number) => {
    const actual = ordenadas[i]
    const siguiente = ordenadas[i + 1]
    return actual && siguiente ? (siguiente.ventana.desde + actual.ventana.hasta) / 2 : Number.POSITIVE_INFINITY
  }
  return ordenadas
    .flatMap(({ segmentos }, i) => {
      const desde = i === 0 ? Number.NEGATIVE_INFINITY : corte(i - 1)
      const hasta = corte(i)
      return segmentos.filter((s) => s.inicio > desde && s.inicio <= hasta)
    })
    .sort(porInicio)
}

/** Stretches longer than 90 s that no segment covers: before the first, between two, after the last. */
export function huecos(segmentos: readonly Segmento[], segundos: number): Hueco[] {
  const encontrados: Hueco[] = []
  let cubierto = 0
  for (const s of [...segmentos].sort(porInicio)) {
    if (s.inicio - cubierto > HUECO_MAXIMO_SEGUNDOS) encontrados.push({ desde: cubierto, hasta: s.inicio })
    cubierto = Math.max(cubierto, s.fin)
  }
  if (segundos - cubierto > HUECO_MAXIMO_SEGUNDOS) encontrados.push({ desde: cubierto, hasta: segundos })
  return encontrados
}

/** The share of the duration (0 to 1) the gaps take. */
export function faltante(gaps: readonly Hueco[], segundos: number): number {
  return gaps.reduce((suma, h) => suma + (h.hasta - h.desde), 0) / segundos
}

/**
 * The windows that ask again for a gap: 30 s of context on each side, within the video, split like `ventanasDe` when
 * longer than 20 minutes. Numbered from `primerNumero`.
 */
export function ventanasDeHueco(h: Hueco, segundos: number, primerNumero: number): Ventana[] {
  const desde = Math.max(0, h.desde - RELLENO_DEL_HUECO_SEGUNDOS)
  const hasta = Math.min(segundos, h.hasta + RELLENO_DEL_HUECO_SEGUNDOS)
  return ventanasDe(hasta - desde).map((v) => ({
    numero: primerNumero + v.numero - 1,
    desde: desde + v.desde,
    hasta: desde + v.hasta,
  }))
}

/**
 * Adds what a gap's windows heard inside the gap: the windows are joined like the regular ones (cut at the middle of
 * each overlap), and their padding was context, already covered by the neighbours.
 */
export function unirHueco(segmentos: readonly Segmento[], h: Hueco, porVentana: readonly DeVentana[]): Segmento[] {
  const nuevos = unirVentanas(porVentana).filter((s) => s.inicio >= h.desde && s.inicio < h.hasta)
  return [...segmentos, ...nuevos].sort(porInicio)
}

/** True when a segment falls more than 5 s outside its window: Gemini answered times of another reference. */
export function fueraDeVentana(segmentos: readonly Segmento[], v: Ventana): boolean {
  return segmentos.some((s) => s.inicio < v.desde - TOLERANCIA_SEGUNDOS || s.fin > v.hasta + TOLERANCIA_SEGUNDOS)
}

/** Voice parts in the shape of change 5a, so the 5b-2 voices step reads them like ElevenLabs' segments. */
export function aPartes(segmentos: readonly Segmento[]): Parte[] {
  return segmentos
    .map((s) => ({ ...s, texto: s.texto.trim() }))
    .filter((s) => s.texto !== "")
    .map((s) => ({
      texto: s.texto,
      ubicacion: { segundo: s.inicio, hasta: s.fin, hablante: s.hablante, pista: "voz" as const },
    }))
}

const conTexto = (texto: string | null) => (texto?.trim() ? texto.trim() : null)

/** Per speaker, in order of appearance: the name Gemini gave it most often and its first hint, for the voices step. */
export function pistasDeHablantes(segmentos: readonly Segmento[]): (PistaDeHablante & { etiqueta: string })[] {
  const porHablante = new Map<string, { nombres: Map<string, number>; pista: string | null }>()
  for (const s of segmentos) {
    const datos = porHablante.get(s.hablante) ?? { nombres: new Map<string, number>(), pista: null }
    porHablante.set(s.hablante, datos)
    const nombre = conTexto(s.nombre)
    if (nombre) datos.nombres.set(nombre, (datos.nombres.get(nombre) ?? 0) + 1)
    datos.pista ??= conTexto(s.pista)
  }
  return [...porHablante].map(([etiqueta, { nombres, pista }]) => ({
    etiqueta,
    nombre: [...nombres].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null,
    pista,
  }))
}

/**
 * What a window is told about a label used before: its name and hint, when it was heard and a sample of what it said.
 * Built only from the stored windows, so the request (and its fingerprint) is the same on every retry.
 */
export type VozConocida = {
  hablante: string
  nombre: string | null
  pista: string | null
  desde: number
  hasta: number
  muestra: string
}

const LARGO_DE_MUESTRA = 200

function muestraDe(textos: readonly string[]): string {
  const todo = textos
    .map((t) => t.trim())
    .filter(Boolean)
    .join(" ")
  if (todo.length <= LARGO_DE_MUESTRA) return todo
  const corte = todo.slice(0, LARGO_DE_MUESTRA)
  return `${corte.slice(0, corte.lastIndexOf(" "))}…`
}

/** Every label heard so far, in order of appearance (change 5c, after the staging test: a host merged with a panelist). */
export function vocesConocidasDe(segmentos: readonly Segmento[]): VozConocida[] {
  return pistasDeHablantes(segmentos).map(({ etiqueta, nombre, pista }) => {
    const suyos = segmentos.filter((s) => s.hablante === etiqueta)
    return {
      hablante: etiqueta,
      nombre,
      pista,
      desde: Math.min(...suyos.map((s) => s.inicio)),
      hasta: Math.max(...suyos.map((s) => s.fin)),
      muestra: muestraDe(suyos.map((s) => s.texto)),
    }
  })
}

/** A person's name written on screen in one window (change 5c); «hablante» only when Gemini could tell whose it is. */
export type NombreEnPantalla = { nombre: string; rol: string | null; hablante: string | null }

const mismoNombre = (a: string, b: string) => a.trim().toLocaleLowerCase("es") === b.trim().toLocaleLowerCase("es")

/**
 * The hints for the voices step: each label's own hint, named from the screen when Gemini tied a name to it and heard
 * none, then every other name on screen with no label, once.
 */
export function pistasDelVideo(
  segmentos: readonly Segmento[],
  enPantalla: readonly NombreEnPantalla[],
): PistaDeHablante[] {
  const porEtiqueta = pistasDeHablantes(segmentos)
  const sueltos: PistaDeHablante[] = []
  const yaNombrado = (nombre: string) =>
    porEtiqueta.some((p) => p.nombre !== null && mismoNombre(p.nombre, nombre)) ||
    sueltos.some((p) => p.nombre !== null && mismoNombre(p.nombre, nombre))
  for (const { nombre, rol, hablante } of enPantalla) {
    if (nombre.trim() === "" || yaNombrado(nombre)) continue
    const suya = porEtiqueta.find((p) => p.etiqueta === hablante && p.nombre === null)
    if (suya) {
      suya.nombre = nombre
      suya.pista ??= rol
    } else sueltos.push({ etiqueta: null, nombre, pista: rol })
  }
  return [...porEtiqueta, ...sueltos]
}
