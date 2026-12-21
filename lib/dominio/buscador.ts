import { z } from "zod"
import { type CatalogoDeEtiquetas, NOMBRE_DE_CAMPO, type ValorDeCatalogo } from "./biblioteca/etiquetas-de-afirmacion"
import { idDeIdea } from "./biblioteca/ideas"
import { aCuatroDecimales, MINIMO_USD } from "./estimados"
import { NOMBRE_DE_RED, type PilarDeRed, REDES, type Red } from "./pilares"

// Change 1-A (#28), «Buscar». Spec: docs/superpowers/specs/2026-12-21-buscar-1a-design.md.

export const RUTA_DE_BUSCAR = "/biblioteca/buscar"
/** Spec decision 8: provisional, a code constant until 1c brings versioned parameters. */
export const UMBRAL_DE_SIMILITUD = 0.45
export const MAXIMO_DE_RESULTADOS = 20
export const LARGO_MAXIMO_DE_FRASE = 300

export const VIAS = ["palabra", "significado", "ambas"] as const
export type Via = (typeof VIAS)[number]

export const MOTIVOS_DE_MODO = ["limite", "proveedor", "sin_llave"] as const
export type MotivoDeModo = (typeof MOTIVOS_DE_MODO)[number]

export const TEXTOS_DEL_BUSCADOR = {
  pregunta: "¿Qué buscas?",
  ejemplo: "Escribe una idea, un nombre o una sigla",
  boton: "Buscar",
  pruebaCon: "Prueba con:",
  buscando: "Buscando en tu biblioteca…",
  titulo: "Lo más cercano",
  vacio: "No encontré nada suficientemente parecido. Prueba con otras palabras.",
  error: "No pude buscar. Inténtalo de nuevo en un rato.",
  limiteAntes: "Llegaste al límite del mes: busco solo por palabras. Puedes subirlo en ",
  limiteEnlace: "Presupuesto",
  soloPalabras: "Hoy busco solo por palabras: el buscador por significado no responde.",
  nombre: "Parece el nombre de una persona: busco igual, pero no guardo lo que escribiste.",
  temas: "Temas:",
  oculta: "Oculta",
  verOcultas: "Ver ocultas",
  verEnElMaterial: "Ver en el material",
  sinAutor: "autor por confirmar",
  sinTema: "sin tema aún",
  sinTitulo: "Material sin título",
  filtros: "Filtros",
  cualquiera: "Cualquiera",
} as const

export const EJEMPLOS_DE_BUSQUEDA = [
  "soledad en personas mayores",
  "por qué fracasa la adopción de IA en equipos",
  "OMS salud mental",
  "sentir que no merezco mi cargo",
] as const

export const RUTA_DE_PRESUPUESTO = "/ajustes/presupuesto"

// The lists of change 6 are versioned data (versiones_de_vocabulario): only the shape of a value is checked here and
// in SQL; an unknown value finds nothing.
const VALOR_DE_LISTA = z.string().regex(/^[a-z0-9_]{1,60}$/)

export const FiltrosDeBusqueda = z.strictObject({
  red: z.enum(REDES).optional(),
  pilar_id: z.uuid().optional(),
  autor_id: z.uuid().optional(),
  tipo: VALOR_DE_LISTA.optional(),
  evidencia: VALOR_DE_LISTA.optional(),
  publico: VALOR_DE_LISTA.optional(),
  dolor: VALOR_DE_LISTA.optional(),
  emocion: VALOR_DE_LISTA.optional(),
  gancho: VALOR_DE_LISTA.optional(),
})
export type FiltrosDeBusqueda = z.infer<typeof FiltrosDeBusqueda>

export const CLAVES_DE_FILTRO = [
  "red",
  "pilar_id",
  "autor_id",
  "tipo",
  "evidencia",
  "publico",
  "dolor",
  "emocion",
  "gancho",
] as const satisfies readonly (keyof FiltrosDeBusqueda)[]
export type ClaveDeFiltro = (typeof CLAVES_DE_FILTRO)[number]

export const ETIQUETAS_DE_FILTRO: Record<ClaveDeFiltro, string> = {
  red: "Red",
  pilar_id: "Pilar",
  autor_id: "Autor",
  tipo: NOMBRE_DE_CAMPO.tipo,
  evidencia: NOMBRE_DE_CAMPO.evidencia,
  publico: NOMBRE_DE_CAMPO.publico,
  dolor: "Dolor",
  emocion: NOMBRE_DE_CAMPO.emocion,
  gancho: NOMBRE_DE_CAMPO.tipo_de_gancho,
}

export const EntradaDeBusqueda = z.object({
  frase: z.string().trim().min(1).max(LARGO_MAXIMO_DE_FRASE),
  filtros: FiltrosDeBusqueda,
  verOcultas: z.boolean(),
})
export type EntradaDeBusqueda = z.infer<typeof EntradaDeBusqueda>

/** The key of a cached phrase: no edge spaces, single spaces, lower case, no accents. */
export function normalizarFrase(frase: string): string {
  return frase
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .trim()
    .replace(/\s+/g, " ")
}

// A capitalised word: «Pérez», «Jean-Paul», «O'Higgins», «McDonald», «MacArthur». All-caps acronyms never match.
const PALABRA_DE_NOMBRE = /^(?:Ma?c(?=\p{Lu})|\p{Lu}['’](?=\p{Lu}))?\p{Lu}\p{Ll}+(?:[-'’]\p{Lu}?\p{Ll}+)*$/u
const BORDES = /^[^\p{L}]+|[^\p{L}]+$/gu

const palabrasDe = (texto: string): string[] =>
  normalizarFrase(texto)
    .split(" ")
    .map((palabra) => palabra.replace(BORDES, ""))
    .filter((palabra) => palabra !== "")

/** True when `tramo` (normalised words) appears word for word, in order, inside `nombre`. */
function estaDentro(tramo: readonly string[], nombre: readonly string[]): boolean {
  for (let inicio = 0; inicio + tramo.length <= nombre.length; inicio++) {
    if (tramo.every((palabra, i) => nombre[inicio + i] === palabra)) return true
  }
  return false
}

/** Cuts every span of two or more words that belongs to a known name out of a capitalised run. */
function sinNombresConocidos(tramo: readonly string[], conocidos: readonly string[][]): string[][] {
  const restos: string[][] = [[]]
  let i = 0
  while (i < tramo.length) {
    let largo = 0
    for (let fin = tramo.length; fin >= i + 2 && largo === 0; fin--) {
      const tramito = tramo.slice(i, fin)
      if (conocidos.some((nombre) => estaDentro(tramito, nombre))) largo = fin - i
    }
    if (largo > 0) {
      restos.push([])
      i += largo
    } else {
      restos.at(-1)?.push(tramo[i] ?? "")
      i += 1
    }
  }
  return restos
}

/**
 * Decision 6 (A4): two or more capitalised words in a row that are not a Biblioteca author's name or alias. One
 * capitalised word (the start of a sentence) and all-caps acronyms do not count. Known names are cut out of a run
 * first, so «Según Brené Brown» is not a person when Brené Brown is an author. An unknown title-case pair is flagged
 * even when it is a topic («Depresión Postparto»): not keeping a phrase costs less than keeping a name.
 */
export function pareceNombre(frase: string, autores: readonly { nombre: string; alias: readonly string[] }[]): boolean {
  const conocidos = autores.flatMap((autor) => [autor.nombre, ...autor.alias]).map(palabrasDe)
  const tramos: string[][] = [[]]
  for (const cruda of frase.split(/\s+/)) {
    const palabra = cruda.replace(BORDES, "")
    if (PALABRA_DE_NOMBRE.test(palabra)) tramos.at(-1)?.push(normalizarFrase(palabra))
    else tramos.push([])
  }
  return tramos
    .filter((tramo) => tramo.length >= 2)
    .flatMap((tramo) => sinNombresConocidos(tramo, conocidos))
    .some((resto) => resto.length >= 2)
}

export interface Candidato {
  afirmacionId: string
  via: Via
  similitud: number | null
  /** Its place in the fused order of `buscar_ideas`, from 1. */
  puestoSinReranker: number
}

/** One score of the reranker; `indice` is the candidate's position in the list sent to it. */
export interface PuntajeDeReranker {
  indice: number
  puntaje: number
}

export type ConReranker<T extends Candidato> = T & { puntajeReranker: number | null }
export type EnElRegistro<T extends Candidato> = ConReranker<T> & { puesto: number; bajoUmbral: boolean }

/** Orders by the reranker's score; without scores (it failed or was not called) the fused order stays. */
export function conReranker<T extends Candidato>(
  candidatos: readonly T[],
  puntajes: readonly PuntajeDeReranker[] | null,
): ConReranker<T>[] {
  const porIndice = new Map((puntajes ?? []).map(({ indice, puntaje }) => [indice, puntaje]))
  const conPuntaje = candidatos.map((candidato, indice) => ({
    ...candidato,
    puntajeReranker: porIndice.get(indice) ?? null,
  }))
  if (puntajes === null) return conPuntaje
  // Scores are between 0 and 1: -1 puts a candidate the reranker left out at the end.
  return conPuntaje.toSorted(
    (a, b) => (b.puntajeReranker ?? -1) - (a.puntajeReranker ?? -1) || a.puestoSinReranker - b.puestoSinReranker,
  )
}

/**
 * Decision 8: a claim found only by meaning below the threshold is not shown; one a word found always is. The log
 * keeps every candidate with its final place and the mark.
 */
export function loMasCercano<T extends Candidato>(
  ordenados: readonly ConReranker<T>[],
): { mostrados: EnElRegistro<T>[]; registro: EnElRegistro<T>[] } {
  const registro = ordenados.map((ordenado, i) => ({
    ...ordenado,
    puesto: i + 1,
    bajoUmbral: ordenado.via === "significado" && (ordenado.similitud ?? 0) < UMBRAL_DE_SIMILITUD,
  }))
  return { mostrados: registro.filter((r) => !r.bajoUmbral).slice(0, MAXIMO_DE_RESULTADOS), registro }
}

const ETIQUETA_DE_VIA: Record<Via, string> = {
  palabra: "Por palabra",
  significado: "Por significado",
  ambas: "Por palabra y significado",
}

export const etiquetaDeVia = (via: Via): string => ETIQUETA_DE_VIA[via]

/** What a search cost in USD at the precision of `gastos`; zero means nothing paid was called. */
export function costoDeBusqueda(costoEmbedUsd: number, costoRerankUsd: number): number {
  const total = costoEmbedUsd + costoRerankUsd
  return total > 0 ? Math.max(MINIMO_USD, aCuatroDecimales(total)) : 0
}

export const hrefDeBusqueda = (frase: string): string => `${RUTA_DE_BUSCAR}?q=${encodeURIComponent(frase)}`

export const hrefDeIdeaEnMaterial = (materialId: string, afirmacionId: string): string =>
  `/biblioteca/materiales/${materialId}#${idDeIdea(afirmacionId)}`

/** The form's selects: "" is «Cualquiera». */
export type ValoresDeFiltros = Record<ClaveDeFiltro, string>

export const FILTROS_VACIOS: ValoresDeFiltros = {
  red: "",
  pilar_id: "",
  autor_id: "",
  tipo: "",
  evidencia: "",
  publico: "",
  dolor: "",
  emocion: "",
  gancho: "",
}

export function filtrosDeFormulario(valores: ValoresDeFiltros): FiltrosDeBusqueda {
  return FiltrosDeBusqueda.parse(Object.fromEntries(Object.entries(valores).filter(([, valor]) => valor !== "")))
}

export interface OpcionDeFiltro {
  valor: string
  etiqueta: string
}

export interface OpcionesDeFiltros {
  pilares: (OpcionDeFiltro & { red: Red })[]
  autores: OpcionDeFiltro[]
  tipo: OpcionDeFiltro[]
  evidencia: OpcionDeFiltro[]
  publico: OpcionDeFiltro[]
  dolor: OpcionDeFiltro[]
  emocion: OpcionDeFiltro[]
  gancho: OpcionDeFiltro[]
}

const vigentes = (valores: readonly ValorDeCatalogo[]): OpcionDeFiltro[] =>
  valores.filter((v) => v.activo).map(({ valor, etiqueta }) => ({ valor, etiqueta }))

/** Público and dolor have one list per network: the filter offers both, each value once. */
function deAmbasRedes(porRed: Record<Red, ValorDeCatalogo[]>): OpcionDeFiltro[] {
  const opciones = new Map<string, OpcionDeFiltro>()
  for (const red of REDES) {
    for (const opcion of vigentes(porRed[red])) {
      if (!opciones.has(opcion.valor)) opciones.set(opcion.valor, opcion)
    }
  }
  return [...opciones.values()]
}

export function opcionesDeFiltros(
  catalogo: CatalogoDeEtiquetas,
  pilares: readonly PilarDeRed[],
  autores: readonly { id: string; nombre: string }[],
): OpcionesDeFiltros {
  return {
    pilares: pilares.map(({ id, nombreCorto, red }) => ({
      valor: id,
      etiqueta: `${nombreCorto} (${NOMBRE_DE_RED[red]})`,
      red,
    })),
    autores: autores.map(({ id, nombre }) => ({ valor: id, etiqueta: nombre })),
    tipo: vigentes(catalogo.tipo),
    evidencia: vigentes(catalogo.evidencia),
    publico: deAmbasRedes(catalogo.publico),
    dolor: deAmbasRedes(catalogo.dolor),
    emocion: vigentes(catalogo.emocion),
    gancho: vigentes(catalogo.gancho),
  }
}
