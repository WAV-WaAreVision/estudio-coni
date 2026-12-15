import type { Parte, PistaDeHablante } from "@/lib/ingesta/partes"

export type RolDeVoz = "expositor" | "moderador" | "publico" | "coni"
export type Certeza = "alta" | "media" | "baja"

/** What Claude says about one speaker of a material (change 5b-2). */
export interface VozPropuesta {
  /** The transcription provider's speaker id. */
  etiqueta: string
  rol: RolDeVoz
  nombre: string | null
  /** Where the speaker was introduced, and its second. */
  frase: string | null
  fraseSegundo: number | null
  certeza: Certeza
  /** An author from the list Claude was given, when it is the same person. */
  autorExistente: string | null
}

export type AutorDeVoz = { id: string } | { crear: string } | null

export interface VozAsignada {
  etiqueta: string
  rol: RolDeVoz
  nombrePropuesto: string
  /** The name was heard (or it is Coni); false for «Expositor N de …» and «Moderador de …», which name nobody. */
  nombreDeClaude: boolean
  frase: string | null
  fraseSegundo: number | null
  certeza: Certeza
  estado: "propuesta" | "confirmada"
  autor: AutorDeVoz
}

export interface ContextoDeVoces {
  coniId: string
  /** The event's name (change 5b-1), or null. */
  evento: string | null
  /** Speakers in order of first appearance. */
  ordenDeAparicion: readonly string[]
}

const NOMBRE_DE_CONI = "Constanza del Rosario"

/**
 * Which voices are settled without Coni: hers, the audience, and a sure voice with a name. Everything else waits for
 * her as a proposal. Voices come back in order of first appearance; one missing from the order goes last.
 */
export function asignarVoces(propuestas: readonly VozPropuesta[], contexto: ContextoDeVoces): VozAsignada[] {
  const posicion = (etiqueta: string) => {
    const indice = contexto.ordenDeAparicion.indexOf(etiqueta)
    return indice === -1 ? contexto.ordenDeAparicion.length : indice
  }
  const ordenadas = propuestas
    .map((voz, indice) => ({ voz, indice }))
    .sort((a, b) => posicion(a.voz.etiqueta) - posicion(b.voz.etiqueta) || a.indice - b.indice)
    .map(({ voz }) => voz)
  const deDonde = contexto.evento ?? "este material"
  let expositores = 0
  return ordenadas.map((voz) => {
    if (voz.rol === "expositor") expositores += 1
    const base = {
      etiqueta: voz.etiqueta,
      rol: voz.rol,
      frase: voz.frase,
      fraseSegundo: voz.fraseSegundo,
      certeza: voz.certeza,
    }
    if (voz.rol === "coni") {
      // Unsure, it waits for her like any voice; her author goes along as the suggestion «Confirmar» takes.
      return {
        ...base,
        nombrePropuesto: voz.nombre ?? NOMBRE_DE_CONI,
        nombreDeClaude: true,
        estado: voz.certeza === "alta" ? "confirmada" : "propuesta",
        autor: { id: contexto.coniId },
      }
    }
    // The audience never gets a name, even when Claude heard one.
    if (voz.rol === "publico") {
      return { ...base, nombrePropuesto: "Público", nombreDeClaude: false, estado: "confirmada", autor: null }
    }
    const sinNombre = voz.rol === "moderador" ? `Moderador de ${deDonde}` : `Expositor ${expositores} de ${deDonde}`
    const nombre = { nombrePropuesto: voz.nombre ?? sinNombre, nombreDeClaude: voz.nombre !== null }
    if (voz.certeza === "alta" && voz.autorExistente !== null) {
      return { ...base, ...nombre, estado: "confirmada", autor: { id: voz.autorExistente } }
    }
    if (voz.certeza === "alta" && voz.nombre !== null) {
      return { ...base, ...nombre, estado: "confirmada", autor: { crear: voz.nombre } }
    }
    return { ...base, ...nombre, estado: "propuesta", autor: null }
  })
}

/** Speakers of the voice track, each once, in order of first appearance. */
export function hablantesDistintos(partes: readonly Parte[]): string[] {
  const vistos = new Set<string>()
  for (const { ubicacion } of partes) {
    if ("hablante" in ubicacion && typeof ubicacion.hablante === "string") vistos.add(ubicacion.hablante)
  }
  return [...vistos]
}

/** The second each speaker is first heard (change 5c), whole seconds. */
export function primerosSegundos(partes: readonly Parte[]): Map<string, number> {
  const primeros = new Map<string, number>()
  for (const { ubicacion } of partes) {
    if (!("hablante" in ubicacion) || typeof ubicacion.hablante !== "string" || !("segundo" in ubicacion)) continue
    const segundo = Math.floor(ubicacion.segundo)
    const antes = primeros.get(ubicacion.hablante)
    if (antes === undefined || segundo < antes) primeros.set(ubicacion.hablante, segundo)
  }
  return primeros
}

export type OrigenDelNombre = "dicho" | "pantalla" | "descripcion"

const palabras = (nombre: string) =>
  ` ${nombre
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLocaleLowerCase("es")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()} `

/** One name holds the other as whole words: «Dra. Vaile Wright» is «Vaile Wright». */
const mismaPersona = (a: string, b: string) => {
  const [x, y] = [palabras(a), palabras(b)]
  return x.trim() !== "" && y.trim() !== "" && (x.includes(y) || y.includes(x))
}

/**
 * Where a voice's proposed name came from: «dicho» when it comes with the phrase that introduced the voice (5c),
 * «pantalla» when Gemini read it on screen, for this voice or for no voice (5c), «descripcion» when it is written in
 * the video's description (#166); null for a placeholder or any other name.
 */
export function origenDelNombre(
  voz: Pick<VozAsignada, "etiqueta" | "nombrePropuesto" | "nombreDeClaude" | "frase">,
  pistas: readonly PistaDeHablante[],
  descripcion: string | null = null,
): OrigenDelNombre | null {
  if (!voz.nombreDeClaude) return null
  if (voz.frase !== null) return "dicho"
  const leido = pistas.some(
    (p) =>
      p.nombre !== null &&
      (p.etiqueta === null || p.etiqueta === voz.etiqueta) &&
      mismaPersona(p.nombre, voz.nombrePropuesto),
  )
  if (leido) return "pantalla"
  // A single word («Laura», «Stanford») is no name to vouch for: it shows up in any description.
  const nombreCompleto = palabras(voz.nombrePropuesto).trim().split(" ").length >= 2
  return descripcion !== null && nombreCompleto && mismaPersona(descripcion, voz.nombrePropuesto) ? "descripcion" : null
}

/** A voice as the material detail shows it (5b-2): the author's name once it has one, else the proposed name. */
export interface VozDelMaterial {
  id: string
  etiqueta: string
  rol: RolDeVoz
  nombre: string
  autorId: string | null
  /** Where she or he was introduced, with its second in the recording; null when nobody introduced the voice. */
  frase: string | null
  segundo: number | null
  estado: "propuesta" | "confirmada"
  afirmaciones: number
  /** The proposed name was heard: «Confirmar» may take it. A placeholder name needs her to choose. */
  nombreDeClaude: boolean
  /** Claude took it for the audience, so its claims were not saved: a person now needs a reprocess to get them. */
  ideasDescartadas: boolean
  /** Change 5c: heard with its phrase, or read on screen by Gemini; null for a placeholder or a name from elsewhere. */
  origenDelNombre: OrigenDelNombre | null
  /** Second the voice is first heard, to check a name read on screen against the video. */
  primerSegundo: number | null
  /** The name the run proposed; the origin only speaks of it, not of an author Coni chose later. */
  nombrePropuesto: string
}

/** The audience is never confirmed by her: it never counts as waiting. */
export const esPorConfirmar = (voz: Pick<VozDelMaterial, "estado" | "rol">) =>
  voz.estado === "propuesta" && voz.rol !== "publico"

export function textoDeVocesPorConfirmar(cuantas: number): string {
  return cuantas === 1 ? "1 voz por confirmar" : `${cuantas} voces por confirmar`
}

export const ROLES_ELEGIBLES: readonly RolDeVoz[] = ["expositor", "moderador", "publico", "coni"]

export const ETIQUETA_DE_ROL_DE_VOZ: Record<RolDeVoz, string> = {
  expositor: "Expone",
  moderador: "Modera",
  publico: "Público",
  coni: "Tú",
}

/** The minute a phrase was said, `mm:ss` (minutes past 59 keep counting: a talk is one recording). */
export function minutoDe(segundo: number): string {
  const total = Math.max(0, Math.round(segundo))
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`
}
