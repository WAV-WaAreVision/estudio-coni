import { ANTES, DESPUES, SUGIERE_CONSULTA } from "@/lib/dominio/revision"
import {
  type Enfoque,
  FORMATOS_DEL_TALLER,
  type FormatoDelTaller,
  REDES_DEL_TALLER,
  type RedDelTaller,
} from "./seleccion"

export const MAXIMO_DE_OPCIONES = 6
const EVIDENCIA_FUERTE = new Set(["estudio", "guia_consenso", "clinica"])
const PALABRAS_COPIADAS = 8

/** A candidate claim of the combination's topics (`motor_afirmaciones_de_tema`). */
export interface CandidataDeTaller {
  id: string
  autor: string
  texto: string
  cita: string
  evidencia: string
}

export interface PilarDelTaller {
  slug: string
  /** Null for the legacy pillars, valid in both networks. */
  red: RedDelTaller | null
}

/** What Claude proposed, after parsing. `red`, `formato` and `pilar` are checked here, not by the schema. */
export interface OpcionPropuesta {
  enfoque: Enfoque
  red: string
  formato: string
  pilar: string
  gancho: string
  desarrollo: string
  respaldo: readonly { afirmacionId: string; aporte: string }[]
}

export type NivelDeEvidencia = "alto" | "medio" | "debil"

/** The shape `guardar_opciones_taller` stores (migration 20261208000300). */
export interface OpcionRevisada {
  orden: number
  enfoque: Enfoque
  red: RedDelTaller | null
  formato: FormatoDelTaller | null
  pilar: string | null
  nivelEvidencia: NivelDeEvidencia | null
  advertencias: string[]
  gancho: string
  desarrollo: string
  respaldo: { afirmacionId: string; aporte: string }[]
  visible: boolean
  motivoRechazo: string | null
}

/** Plain words: `lineaDeRechazadas` shows them to Coni. */
export const MOTIVO = {
  incompleta: "venía incompleta",
  textoEnInstagram: "proponía un texto sin video ni láminas para Instagram",
  pilarDeOtraRed: "usaba un pilar de otra red",
  sinRespaldo: "no se apoyaba en ninguna afirmación de tus temas",
  pocosAutores: "se apoyaba en una sola persona",
  pacientes: "hablaba de pacientes",
  cifra: "traía una cifra que no está en tus fuentes",
  credito: "nombraba a una persona sin citarla",
  copia: "copiaba una frase textual de una fuente",
  enfoqueRepetido: "repetía el enfoque de otra opción",
  sobra: "sobraba: ya había seis",
} as const

// The scripts' review only warns, so it keeps the shared pattern narrow; an option is blocked, so it also stops a
// patient group in the third person («los pacientes», «sus consultantes»). No `g` flag: `test` keeps no state.
const PACIENTES = [
  new RegExp(SUGIERE_CONSULTA.source, "iu"),
  new RegExp(`${ANTES}(?:mi|mis|una|un|la|el)\\s+pacientes?${DESPUES}`, "iu"),
  new RegExp(`${ANTES}(?:los|las|sus|tus|nuestr[oa]s|con)\\s+(?:pacientes|consultantes)${DESPUES}`, "iu"),
]
// A number with thousands grouped by a point or a space («1.000», «1 000») or with decimals by either mark.
const NUMERO = "\\d{1,3}(?:[. \\u00A0\\u202F]\\d{3})+(?:,\\d+)?|\\d+(?:[.,]\\d+)?"
const MILES = /^\d{1,3}(?:[. \u00A0\u202F]\d{3})+(?:,\d+)?$/u
const PROPORCION = new RegExp(`${ANTES}(${NUMERO})\\s+de\\s+cada\\s+(${NUMERO})${DESPUES}`, "giu")
const CIFRA = new RegExp(`${ANTES}(${NUMERO})${DESPUES}(\\s*%)?`, "gu")

const esRed = (valor: string): valor is RedDelTaller => (REDES_DEL_TALLER as readonly string[]).includes(valor)
const esFormato = (valor: string): valor is FormatoDelTaller =>
  (FORMATOS_DEL_TALLER as readonly string[]).includes(valor)

function palabras(texto: string): string[] {
  return texto
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter(Boolean)
}

function tramos(texto: string): Set<string> {
  const lista = palabras(texto)
  const salida = new Set<string>()
  for (let i = 0; i + PALABRAS_COPIADAS <= lista.length; i++)
    salida.add(lista.slice(i, i + PALABRAS_COPIADAS).join(" "))
  return salida
}

function valorDe(numero: string): string {
  const sinMiles = MILES.test(numero) ? numero.replace(/[. \u00A0\u202F]/gu, "") : numero
  return String(Number(sinMiles.replace(",", ".")))
}

/** Every figure in `texto` as a comparable key: «1.000» and «1000» are one, «10%» and «10» are two, «1 de cada 5» is «1/5». */
function cifras(texto: string): { clave: string; esPalabra: boolean }[] {
  const salida: { clave: string; esPalabra: boolean }[] = []
  const resto = texto.replace(PROPORCION, (_todo, parte: string, total: string) => {
    salida.push({ clave: `${valorDe(parte)}/${valorDe(total)}`, esPalabra: false })
    return " "
  })
  for (const [, numero = "", porcentaje] of resto.matchAll(CIFRA)) {
    const valor = valorDe(numero)
    salida.push({
      clave: porcentaje ? `${valor}%` : valor,
      esPalabra: !porcentaje && /^\d$/.test(numero),
    })
  }
  return salida
}

/** A one-digit count («3 señales») is wording; any other number, decimal, percentage or ratio must come from a source. */
function cifrasSinFuente(texto: string, fuentes: string): boolean {
  const deFuentes = new Set(cifras(fuentes).map((c) => c.clave))
  return cifras(texto).some((c) => !c.esPalabra && !deFuentes.has(c.clave))
}

const sinTildes = (texto: string) => texto.normalize("NFD").replace(/\p{M}/gu, "")

/** The surname keeps its capital, so «Ánimo» the author is not «ánimo» the word; accents are ignored either way. */
function nombraSinCitar(
  texto: string,
  citados: ReadonlySet<string>,
  candidatas: readonly CandidataDeTaller[],
): boolean {
  const plano = sinTildes(texto)
  const enMinuscula = plano.toLowerCase()
  for (const autor of new Set(candidatas.map((c) => c.autor))) {
    if (citados.has(autor)) continue
    const nombre = sinTildes(autor.trim())
    const apellido = nombre.split(/\s+/).at(-1) ?? ""
    if (enMinuscula.includes(nombre.toLowerCase())) return true
    if (
      apellido.length >= 4 &&
      new RegExp(`${ANTES}${apellido.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}${DESPUES}`, "u").test(plano)
    ) {
      return true
    }
  }
  return false
}

/** Two strong claims make «alto», one «medio»; the authors floor is a separate rule and a warning. */
function nivelDe(citadas: readonly CandidataDeTaller[]): NivelDeEvidencia {
  const fuertes = citadas.filter((c) => EVIDENCIA_FUERTE.has(c.evidencia)).length
  if (fuertes >= 2) return "alto"
  return fuertes === 1 ? "medio" : "debil"
}

/**
 * Every option Claude wrote, in order, either visible or rejected with the first rule it breaks. The floor of authors
 * is two, or one when the topics have a single author (spec amendment 6). Nothing is dropped: a rejected option is
 * stored with its reason for 21b and for debugging.
 */
export function revisarOpciones(
  propuestas: readonly OpcionPropuesta[],
  entrada: { candidatas: readonly CandidataDeTaller[]; pilares: readonly PilarDelTaller[] },
): OpcionRevisada[] {
  const porId = new Map(entrada.candidatas.map((c) => [c.id, c]))
  const minimoAutores = Math.min(2, new Set(entrada.candidatas.map((c) => c.autor)).size)
  const pilarPorSlug = new Map(entrada.pilares.map((p) => [p.slug, p]))
  const tramosDeFuentes = new Set(entrada.candidatas.flatMap((c) => [...tramos(c.texto), ...tramos(c.cita)]))
  const enfoquesUsados = new Set<Enfoque>()
  let visibles = 0

  return propuestas.map((propuesta, indice) => {
    const gancho = propuesta.gancho.trim()
    const desarrollo = propuesta.desarrollo.trim()
    const red = esRed(propuesta.red) ? propuesta.red : null
    const formato = esFormato(propuesta.formato) ? propuesta.formato : null
    const pilar = pilarPorSlug.get(propuesta.pilar) ?? null
    const vistas = new Set<string>()
    const respaldo = propuesta.respaldo.filter((r) => {
      if (!porId.has(r.afirmacionId) || vistas.has(r.afirmacionId)) return false
      vistas.add(r.afirmacionId)
      return true
    })
    const citadas = respaldo.flatMap((r) => {
      const candidata = porId.get(r.afirmacionId)
      return candidata ? [candidata] : []
    })
    const autoresCitados = new Set(citadas.map((c) => c.autor))
    const texto = `${gancho}\n${desarrollo}`

    const motivo = (() => {
      if (!gancho || !desarrollo || !red || !formato || !pilar) return MOTIVO.incompleta
      if (red === "instagram" && formato === "texto") return MOTIVO.textoEnInstagram
      if (pilar.red !== null && pilar.red !== red) return MOTIVO.pilarDeOtraRed
      if (citadas.length === 0) return MOTIVO.sinRespaldo
      if (autoresCitados.size < minimoAutores) return MOTIVO.pocosAutores
      if (PACIENTES.some((patron) => patron.test(texto))) return MOTIVO.pacientes
      if (cifrasSinFuente(texto, citadas.map((c) => `${c.texto} ${c.cita}`).join(" "))) return MOTIVO.cifra
      if (nombraSinCitar(texto, autoresCitados, entrada.candidatas)) return MOTIVO.credito
      if ([...tramos(texto)].some((t) => tramosDeFuentes.has(t))) return MOTIVO.copia
      if (propuesta.enfoque !== "otro" && enfoquesUsados.has(propuesta.enfoque)) return MOTIVO.enfoqueRepetido
      if (visibles >= MAXIMO_DE_OPCIONES) return MOTIVO.sobra
      return null
    })()

    const base = {
      orden: indice + 1,
      enfoque: propuesta.enfoque,
      red,
      formato,
      pilar: pilar?.slug ?? null,
      gancho,
      desarrollo,
      respaldo,
    }
    if (motivo !== null) {
      return {
        ...base,
        gancho: gancho || "(sin gancho)",
        nivelEvidencia: null,
        advertencias: [],
        visible: false,
        motivoRechazo: motivo,
      }
    }
    enfoquesUsados.add(propuesta.enfoque)
    visibles += 1
    const nivelEvidencia = nivelDe(citadas)
    const advertencias = [
      ...(autoresCitados.size === 1 ? ["Una sola persona la respalda."] : []),
      ...(nivelEvidencia === "debil" ? ["Ninguna afirmación tiene evidencia fuerte."] : []),
    ]
    return { ...base, nivelEvidencia, advertencias, visible: true, motivoRechazo: null }
  })
}

/** «Dejé fuera 2 opciones: …», or null when every option made it. */
export function lineaDeRechazadas(
  opciones: readonly Pick<OpcionRevisada, "visible" | "motivoRechazo">[],
): string | null {
  const rechazadas = opciones.filter((o) => !o.visible)
  if (rechazadas.length === 0) return null
  const motivos = [...new Set(rechazadas.map((o) => o.motivoRechazo ?? MOTIVO.incompleta))]
  if (rechazadas.length === 1) return `Dejé fuera 1 opción porque ${motivos[0]}.`
  return `Dejé fuera ${rechazadas.length} opciones: ${motivos.join("; ")}.`
}
