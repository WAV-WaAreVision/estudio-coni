import { AVISO_AVATAR } from "@/lib/dominio/revision"

/** The event a material was presented at (5b-1 `fuentes`), when WAV assigned one (change 5d-2). */
export interface Evento {
  nombre: string
  anio: number | null
}

/** Where a claim comes from: its author and, when WAV loaded them, the work's title and year, and its event. */
export interface Fuente {
  autor: string
  titulo: string | null
  anio: number | null
  /** Absent when the material has no event, and on backings stored before 5d-2. */
  evento?: Evento
}

/** A claim as far as its source goes; `fuente` is absent on backings stored before sources existed. */
export interface ApoyoConFuente {
  deConi: boolean
  /** The author is a person: an event names its person speakers only. */
  esPersona?: boolean
  fuente?: Fuente | null
}

/** An event cited once, with its person speakers in order of first appearance; none when only an institution speaks. */
export interface EventoCitado {
  nombre: string
  anio: number | null
  personas: string[]
}

/** What the line and the writer cite: a work, or an event with its speakers. */
export type FuenteCitada = Fuente | EventoCitado

export const esEventoCitado = (fuente: FuenteCitada): fuente is EventoCitado => "personas" in fuente

export const DE_CONI = "De Coni"
/** How many sources the line names before "y N más", and how many the texts may cite. */
export const FUENTES_NOMBRADAS = 2

const claveDeObra = (f: Fuente) => `obra:${JSON.stringify([f.autor, f.titulo, f.anio])}`
const claveDeEvento = (e: Evento) => `evento:${JSON.stringify([e.nombre, e.anio])}`

/** Third-party sources, once each, in the order of the claims: an event's claims make one source. */
export function fuentesAjenas(apoyos: readonly ApoyoConFuente[]): FuenteCitada[] {
  const vistas = new Map<string, FuenteCitada>()
  for (const apoyo of apoyos) {
    const fuente = apoyo.fuente
    if (apoyo.deConi || !fuente) continue
    if (fuente.evento === undefined) {
      const clave = claveDeObra(fuente)
      if (!vistas.has(clave)) vistas.set(clave, { autor: fuente.autor, titulo: fuente.titulo, anio: fuente.anio })
      continue
    }
    const clave = claveDeEvento(fuente.evento)
    const visto = vistas.get(clave)
    // The event's year, else the material's (never guessed): the first claim's material year, on purpose.
    const grupo: EventoCitado =
      visto !== undefined && esEventoCitado(visto)
        ? visto
        : { nombre: fuente.evento.nombre, anio: fuente.evento.anio ?? fuente.anio, personas: [] }
    if (apoyo.esPersona === true && !grupo.personas.includes(fuente.autor)) grupo.personas.push(fuente.autor)
    vistas.set(clave, grupo)
  }
  return [...vistas.values()]
}

export function fuentesCitadas(apoyos: readonly ApoyoConFuente[]): FuenteCitada[] {
  return fuentesAjenas(apoyos).slice(0, FUENTES_NOMBRADAS)
}

function describirEvento({ nombre, anio, personas }: EventoCitado): string {
  const evento = anio === null ? nombre : `${nombre} (${anio})`
  if (personas.length === 0) return evento
  const quienes =
    personas.length === 1
      ? personas[0]
      : personas.length === 2
        ? `${personas[0]} y ${personas[1]}`
        : `${personas[0]}, ${personas[1]} y ${personas.length - 2} más`
  return `${quienes}, en el ${evento}`
}

export function describirFuente(fuente: FuenteCitada): string {
  if (esEventoCitado(fuente)) return describirEvento(fuente)
  const { autor, titulo, anio } = fuente
  if (titulo === null) return autor
  return anio === null ? `${autor} · ${titulo}` : `${autor} · ${titulo} (${anio})`
}

/** The line Coni reads under a hook or a script (spec decision 7, amendment 9). */
export function lineaDeFuente(apoyos: readonly ApoyoConFuente[]): string | null {
  if (apoyos.length === 0) return null
  const ajenas = fuentesAjenas(apoyos)
  // A piece stored before sources existed has no `fuente`: its frozen, signed backing shows no line, on purpose.
  if (ajenas.length === 0) return apoyos.every((a) => a.deConi) ? DE_CONI : null
  const nombradas = ajenas.slice(0, FUENTES_NOMBRADAS).map(describirFuente).join("; ")
  if (ajenas.length === 1) return `Fuente: ${nombradas}`
  const resto = ajenas.length - FUENTES_NOMBRADAS
  return `Fuentes: ${nombradas}${resto > 0 ? ` y ${resto} más` : ""}`
}

/** The caption carries the line right before the avatar notice, which must stay last (amendment 8). */
export function conLineaDeFuente(texto: string, linea: string | null): string {
  if (linea === null || linea === DE_CONI || texto.includes(linea)) return texto
  const aviso = texto.lastIndexOf(AVISO_AVATAR)
  if (aviso < 0) return `${texto.trimEnd()}\n\n${linea}`
  // Its own paragraph however the writer separated the notice (same line, one break or a blank line).
  const antes = texto.slice(0, aviso).trimEnd()
  return `${antes === "" ? "" : `${antes}\n\n`}${linea}\n\n${texto.slice(aviso)}`
}
