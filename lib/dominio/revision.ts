import type { Lamina } from "@/lib/dominio/carrusel"
import { palabras } from "@/lib/dominio/estimaciones"
import { etiquetasDe, MAXIMO_DE_ETIQUETAS, MINIMO_DE_ETIQUETAS, sinEtiquetas } from "@/lib/dominio/etiquetas"

export const REGLAS_DETERMINISTAS = [
  "cierre",
  "simbolos",
  "aviso_avatar",
  "lineas_ayuda",
  "largo",
  "numeros",
  "copia_de_fuente",
  "nombra_autor",
  "etiqueta_desconocida",
  "muchas_etiquetas",
  "etiqueta_en_texto",
  "sugiere_consulta",
  "largo_linkedin",
  "largo_corto_linkedin",
  "hashtags_linkedin",
  "gancho_linkedin",
  "emojis_linkedin",
  "pregunta_linkedin",
  "enlace_linkedin",
  "contraste_linkedin",
  "bait_linkedin",
  "formato_linkedin",
  "trato_linkedin",
  "mencion_avatar",
  "largo_lamina",
  "largo_post_carrusel",
] as const
export type Regla = (typeof REGLAS_DETERMINISTAS)[number]
/** Rules only Claude can judge; they warn and never block (design table "Revisión automática"). */
export const REGLAS_CLAUDE = [
  "diagnostico",
  "caso_particular",
  "lenguaje_explicito",
  "cifra_sin_verificar",
  "tema_de_riesgo",
] as const
export type ReglaClaude = (typeof REGLAS_CLAUDE)[number]

/** Words in a row copied from a quote that make a finding (spec: 8 or more). */
export const LARGO_DE_COPIA = 8
const MINIMO_LETRAS_DE_NOMBRE = 4
const MINIMO_LETRAS_DE_APELLIDO = 5
const MENSAJE_COPIA = "Esta frase repite palabra por palabra una de las fuentes. Dila con tus palabras."
const MENSAJE_CONSULTA =
  "Esto sugiere que hablas de personas que atiendes. Dilo en general, sin que parezca una consulta real."
const MENSAJE_AUTOR = "Aquí aparece el nombre de una fuente. En el reel no se nombran autores: dilo sin nombrarla."
const MENSAJE_AUTOR_SIN_CITA =
  "Aquí aparece el nombre de una fuente que no citas. Nómbrala solo si es una de las fuentes citadas."

/** Third-party quotes and author names of the piece's backing; empty when it has none. */
export interface Ajeno {
  citas: readonly string[]
  autores: readonly string[]
  /** The authors of type persona: their surname alone also gives them away. */
  personas: readonly string[]
  /** Authors of the cited sources: the caption and the LinkedIn text may name them. */
  citadas: readonly string[]
  /** Titles of the cited works: the caption and the LinkedIn text may name them, the spoken script never. */
  titulosCitados: readonly string[]
}

/** The caption and the LinkedIn text cite their sources; any other backing author is still a finding. */
function sinCitadas(ajeno: Ajeno): { autores: string[]; personas: string[] } {
  const citada = (nombre: string) => ajeno.citadas.includes(nombre)
  return { autores: ajeno.autores.filter((a) => !citada(a)), personas: ajeno.personas.filter((p) => !citada(p)) }
}

interface Palabra {
  normal: string
  desde: number
  hasta: number
}

/** Letters and digits only, lowercase and without accents: "Está," and "esta" are the same word. */
function palabrasComparables(texto: string): Palabra[] {
  const palabras: Palabra[] = []
  for (const m of texto.matchAll(/[\p{L}\p{N}]+/gu)) {
    const desde = m.index
    if (desde === undefined) continue
    palabras.push({
      normal: m[0].normalize("NFD").replace(/\p{M}/gu, "").toLowerCase(),
      desde,
      hasta: desde + m[0].length,
    })
  }
  return palabras
}

const ventana = (palabras: readonly Palabra[], desde: number, largo: number) =>
  palabras
    .slice(desde, desde + largo)
    .map((p) => p.normal)
    .join(" ")

/** Each maximal run of `LARGO_DE_COPIA` or more words of `texto` whose every window appears in a quote, as written in `texto`. */
export function tramosCopiados(texto: string, citas: readonly string[]): string[] {
  const n = LARGO_DE_COPIA
  const claves = new Set<string>()
  for (const cita of citas) {
    const p = palabrasComparables(cita)
    for (let i = 0; i + n <= p.length; i++) claves.add(ventana(p, i, n))
  }
  if (claves.size === 0) return []
  const palabras = palabrasComparables(texto)
  const tramos: string[] = []
  let i = 0
  while (i + n <= palabras.length) {
    if (!claves.has(ventana(palabras, i, n))) {
      i++
      continue
    }
    let fin = i + n
    while (fin < palabras.length && claves.has(ventana(palabras, fin - n + 1, n))) fin++
    const primera = palabras[i]
    const ultima = palabras[fin - 1]
    if (primera && ultima) tramos.push(texto.slice(primera.desde, ultima.hasta))
    i = fin
  }
  return [...new Set(tramos)]
}

/** Author names of the backing that appear whole in `texto`, as written there. Short names are skipped: too many false hits. */
export function autoresNombrados(
  texto: string,
  autores: readonly string[],
  personas: readonly string[] = [],
): string[] {
  const palabras = palabrasComparables(texto)
  const encontrados: string[] = []
  const cubiertas = new Set<number>()
  for (const autor of autores) {
    const nombre = palabrasComparables(autor)
    if (nombre.length === 0) continue
    if (nombre.reduce((suma, p) => suma + p.normal.length, 0) < MINIMO_LETRAS_DE_NOMBRE) continue
    const buscado = nombre.map((p) => p.normal).join(" ")
    for (let i = 0; i + nombre.length <= palabras.length; i++) {
      if (ventana(palabras, i, nombre.length) !== buscado) continue
      const primera = palabras[i]
      const ultima = palabras[i + nombre.length - 1]
      if (!primera || !ultima) continue
      encontrados.push(texto.slice(primera.desde, ultima.hasta))
      for (let k = i; k < i + nombre.length; k++) cubiertas.add(k)
    }
  }
  for (const persona of personas) {
    const apellido = palabrasComparables(persona).at(-1)
    if (!apellido || apellido.normal.length < MINIMO_LETRAS_DE_APELLIDO) continue
    palabras.forEach((palabra, k) => {
      if (cubiertas.has(k) || palabra.normal !== apellido.normal) return
      encontrados.push(texto.slice(palabra.desde, palabra.hasta))
    })
  }
  return [...new Set(encontrados)]
}

export interface Hallazgo {
  regla: Regla | ReglaClaude
  tipo: "bloquea" | "advierte"
  mensaje: string
  frase?: string
  /** Where the finding lives when it is not the script or the caption: the screen shows it under that field. */
  campo?: "linkedin"
}

/** An alert of an idea in the bank (`**verificar dato:** ...`), one entry per type. */
export interface Alerta {
  tipo: string
  texto: string
}

export const CIERRE = "Soy Constanza del Rosario."
/** The closing before A8. Scripts written with it (drafts pending at the change) still pass the check; none is written with it anymore. */
export const CIERRE_ANTERIOR = "Soy Coni del Rosario."
export const AVISO_AVATAR = "Video hecho con mi avatar digital."
/** The notice of the LinkedIn text: fixed, and it says the content was reviewed and approved by her (not "written"). */
export const AVISO_AVATAR_LINKEDIN =
  "Este video lo narra mi avatar digital, creado con IA a partir de mi imagen y mi voz. El contenido lo revisé y aprobé yo."
export const LINEAS_AYUDA =
  "Líneas de ayuda en Chile: Fono 1455 (violencia de género, de 08:00 a 00:00 todos los días) y *4141 (prevención del suicidio, gratis, confidencial, 24 horas)."
/** The numbers a risky topic must carry in its text (Coni, 2026-11-01). */
const NUMEROS_DE_AYUDA = ["1455", "*4141"] as const
const NUMEROS_DE_AYUDA_EN_PALABRAS = NUMEROS_DE_AYUDA.join(" y ")
const tieneLineasDeAyuda = (texto: string) => NUMEROS_DE_AYUDA.every((numero) => texto.includes(numero))
export const TIPO_ALERTA_LINEAS_AYUDA = "líneas de ayuda"
/** The types of alert an idea can carry, spelled as the bank writes them. */
export const TIPOS_DE_ALERTA = ["verificar dato", TIPO_ALERTA_LINEAS_AYUDA, "no es terapia", "nota"] as const

export const MINIMO_PALABRAS = 75
export const MAXIMO_PALABRAS = 150
/** A script of 150 words fits in well under this; it bounds what can be sent to the model and the voice. */
export const MAXIMO_DEL_GUION = 2000
// The voice reads the script aloud: anything that is not speech goes in the caption. Tone marks are removed before
// this check (`sinEtiquetas`); any other bracket is still a symbol. `{`, `}` and `\` also reach the ASS subtitles,
// where they would be read as override codes.
const SIMBOLO = /[\p{Extended_Pictographic}#@*_~^=<>{}[\]\\|/%$&+]/u
const NUMERO = /\d+/

export function pideLineasDeAyuda(alertas: readonly Alerta[]): boolean {
  return alertas.some((alerta) => alerta.tipo === TIPO_ALERTA_LINEAS_AYUDA)
}

export function revisarGuion(entrada: {
  guion: string
  texto: string
  esAvatar: boolean
  requiereLineasAyuda: boolean
  ajeno: Ajeno
}): Hallazgo[] {
  const { guion, texto, esAvatar, requiereLineasAyuda, ajeno } = entrada
  // Every rule about what is said reads the spoken text: a tone mark is not a symbol, a word or part of a quote.
  const hablado = sinEtiquetas(guion)
  const hallazgos: Hallazgo[] = []

  const cerrado = hablado.trim()
  if (!cerrado.endsWith(CIERRE) && !cerrado.endsWith(CIERRE_ANTERIOR)) {
    hallazgos.push({
      regla: "cierre",
      tipo: "bloquea",
      mensaje: `El guion tiene que terminar con «${CIERRE}»`,
    })
  }

  const simbolo = SIMBOLO.exec(hablado)
  if (simbolo) {
    hallazgos.push({
      regla: "simbolos",
      tipo: "bloquea",
      mensaje: "Sin emojis, hashtags ni símbolos en el guion: van solo en la publicación.",
      frase: simbolo[0],
    })
  }

  if (esAvatar && !texto.includes(AVISO_AVATAR)) {
    hallazgos.push({
      regla: "aviso_avatar",
      tipo: "bloquea",
      mensaje: `El texto de la publicación tiene que avisar que es un avatar digital: «${AVISO_AVATAR}»`,
    })
  }

  if (requiereLineasAyuda && !tieneLineasDeAyuda(texto)) {
    hallazgos.push({
      regla: "lineas_ayuda",
      tipo: "bloquea",
      mensaje: `Este tema pide las líneas de ayuda de Chile en el texto de la publicación: ${NUMEROS_DE_AYUDA_EN_PALABRAS}.`,
    })
  }

  const cantidad = palabras(hablado).length
  if (cantidad < MINIMO_PALABRAS || cantidad > MAXIMO_PALABRAS) {
    hallazgos.push({
      regla: "largo",
      tipo: "advierte",
      mensaje: `El guion tiene ${cantidad} palabras. Lo ideal es entre ${MINIMO_PALABRAS} y ${MAXIMO_PALABRAS}.`,
    })
  }

  const numero = NUMERO.exec(hablado)
  if (numero) {
    hallazgos.push({
      regla: "numeros",
      tipo: "advierte",
      mensaje: "Escribe los números con palabras (tres señales, no 3 señales).",
      frase: numero[0],
    })
  }

  const marcas = etiquetasDe(guion)
  for (const frase of new Set(marcas.filter((marca) => !marca.conocida).map((marca) => marca.escrita))) {
    hallazgos.push({
      regla: "etiqueta_desconocida",
      tipo: "advierte",
      mensaje: `Esta marca de tono no la conozco: ${frase}. Usa una de la lista o bórrala.`,
      frase,
    })
  }
  if (marcas.length > MAXIMO_DE_ETIQUETAS) {
    hallazgos.push({
      regla: "muchas_etiquetas",
      tipo: "advierte",
      mensaje: `El guion tiene ${marcas.length} marcas de tono. Con ${MINIMO_DE_ETIQUETAS} a ${MAXIMO_DE_ETIQUETAS} la voz suena natural; con más suena actuada.`,
    })
  }
  // The caption is published as written: a known mark there would reach Instagram. Any other bracket keeps meaning
  // what it always did in a caption (nothing), so only the closed list blocks.
  for (const frase of new Set(
    etiquetasDe(texto)
      .filter((marca) => marca.conocida)
      .map((marca) => marca.escrita),
  )) {
    hallazgos.push({
      regla: "etiqueta_en_texto",
      tipo: "bloquea",
      mensaje: "Las marcas de tono van solo en el guion. Bórrala del texto de la publicación.",
      frase,
    })
  }

  // One finding per phrase even when the script and the caption share it: the screen keys and ticks findings by
  // rule, phrase and message, so two equal findings would be one checkbox for two warnings.
  const campos = [hablado, texto]
  for (const frase of new Set(campos.flatMap((campo) => tramosCopiados(campo, ajeno.citas)))) {
    hallazgos.push({ regla: "copia_de_fuente", tipo: "advierte", mensaje: MENSAJE_COPIA, frase })
  }
  // The spoken script never names a source; the caption may name the cited ones.
  const enElGuion = new Set([
    ...autoresNombrados(hablado, ajeno.autores, ajeno.personas),
    ...autoresNombrados(hablado, ajeno.titulosCitados),
  ])
  for (const frase of enElGuion) {
    hallazgos.push({ regla: "nombra_autor", tipo: "advierte", mensaje: MENSAJE_AUTOR, frase })
  }
  const citables = sinCitadas(ajeno)
  for (const frase of new Set(autoresNombrados(texto, citables.autores, citables.personas))) {
    if (enElGuion.has(frase)) continue
    hallazgos.push({ regla: "nombra_autor", tipo: "advierte", mensaje: MENSAJE_AUTOR_SIN_CITA, frase })
  }
  for (const frase of new Set(campos.flatMap((campo) => distintos(campo, [SUGIERE_CONSULTA])))) {
    hallazgos.push({ regla: "sugiere_consulta", tipo: "advierte", mensaje: MENSAJE_CONSULTA, frase })
  }

  return hallazgos
}

/** LinkedIn takes 3000 characters per post: past it the post is refused. */
export const MAXIMO_TEXTO_LINKEDIN = 3000
/** Below this the post is short for the feed; the ideal is 1.300 to 2.500 (research on LinkedIn, 2026). */
export const MINIMO_TEXTO_LINKEDIN = 1000
export const MAXIMO_HASHTAGS_LINKEDIN = 3
export const MAXIMO_EMOJIS_LINKEDIN = 3
/** What shows before «ver más» on a phone. */
export const MAXIMO_GANCHO_LINKEDIN = 140
const MAXIMO_LINEAS_DE_GANCHO = 2

// `\b` only knows ASCII letters, so "está" or "podís" would never end at a boundary: these look at letters instead.
export const ANTES = "(?<![\\p{L}\\p{N}_])"
export const DESPUES = "(?![\\p{L}\\p{N}_])"
const patron = (fuente: string, banderas = "giu") => new RegExp(fuente, banderas)

// A hashtag starts a word: a number sign inside a word or standing alone is not one.
// Phrases that make a consultation or a patient the source of what Coni says. The editorial line forbids patient
// anecdotes, and implying one counts. Third person only: the second-person invitations ("me cuentas", "me escribes")
// are not anecdotes, and the trailing boundary keeps "consultar" and "consultas médicas" out.
export const SUGIERE_CONSULTA = patron(
  `${ANTES}(?:me\\s+(?:cuentan|contaron|dicen|dijo|dijeron|escriben|escribieron)|en\\s+(?:mi\\s+)?consulta|mis\\s+(?:pacientes|consultantes)|una?\\s+(?:paciente|consultante)|me\\s+ha\\s+tocado\\s+(?:ver|acompañar))${DESPUES}`,
)

const HASHTAG = /(^|\s)#[\p{L}\p{N}_]+/gu
// A keycap (a digit or # or *, the optional emoji selector and the keycap mark) or the ten keycap.
const KEYCAP = /[0-9#*]\uFE0F?\u20E3|\u{1F51F}/gu
const EMOJI = /(?![©®™])\p{Extended_Pictographic}/gu
const ENLACE = patron(`(?:https?://|www\\.)\\S+|${ANTES}[\\p{L}\\p{N}-]+\\.(?:com|cl|org|net|io|co)/\\S*`)

// LinkedIn lowers the reach of the "no es X, es Y" construction (it reads as machine writing). These catch its usual
// shapes and mark the draft to be rewritten; a second reading can tell a false hit.
const CONTRASTE = [
  patron(`${ANTES}no es${DESPUES}[^.?!\\n]{0,60}[,.;:]\\s*(?:es|sino)${DESPUES}`),
  patron(`${ANTES}no se trata de${DESPUES}[^.?!\\n]{0,80}${ANTES}sino${DESPUES}`),
  patron(`${ANTES}el problema no es${DESPUES}|${ANTES}no es el problema${DESPUES}`),
  patron(`${ANTES}no\\s+(?:es|son|está|se\\s+\\p{L}+)${DESPUES}[^.?!\\n]{0,40}:\\s*(?:es|son|está|se)${DESPUES}`),
]
// Asking for a reaction in exchange for nothing is the bait LinkedIn lowers; a real question is not. The keyword to
// comment is the only case-sensitive one: it is written in capitals.
const BAIT = [
  patron(`${ANTES}[Cc]omenta\\s+["“«']?[A-ZÁÉÍÓÚ]{2,}["”»']?`, "gu"),
  patron(`${ANTES}(?:dale|deja tu|dame un) like${DESPUES}`),
  patron(`${ANTES}reacciona con${DESPUES}`),
  // Only the imperative: "ponerle una etiqueta a tu pareja" is about labels, not about tagging people.
  patron(`(?<=^|[.!?¡¿\\n]\\s*)etiqueta a${DESPUES}`),
  patron(`${ANTES}etiqueta a (?:alguien|quien|tu\\s+amig\\p{L}*|un\\p{L}*\\s+amig\\p{L}*)${DESPUES}`),
  patron(`${ANTES}comparte (?:si|sí|esto si|esto sí)${DESPUES}`),
  patron(`${ANTES}vota con (?:una |tu )?reacci[oó]n${DESPUES}`),
]
const LETRAS_ESTILIZADAS = /[\u{1D400}-\u{1D7FF}]+/u
const RAYA_LARGA = /[\u2013\u2014]/u
const VOSEO = patron(`${ANTES}(?:podís|sabís|cachai|querís|tenís)${DESPUES}`)
const USTED = patron(`${ANTES}usted${DESPUES}`)

function distintos(texto: string, patrones: readonly RegExp[]): string[] {
  return [...new Set(patrones.flatMap((p) => [...texto.matchAll(p)].map((m) => m[0])))]
}

/**
 * The LinkedIn text is published as written, like the caption: the same blocking rules (the avatar notice, here the
 * fixed LinkedIn one; help lines; tone marks) and warnings (copied phrases, named authors), plus LinkedIn's own limit
 * (3000 characters blocks) and the rules of the research on writing for LinkedIn, which only warn: length, hook,
 * hashtags, emojis, one closing question, no links, no contrast formula, no engagement bait, plain letters and tú.
 * Every finding carries `campo: "linkedin"` so the screen shows it under that field.
 */
export function revisarTextoLinkedin(entrada: {
  texto: string
  esAvatar: boolean
  requiereLineasAyuda: boolean
  ajeno: Ajeno
}): Hallazgo[] {
  const { texto, esAvatar, requiereLineasAyuda, ajeno } = entrada
  const hallazgos: Hallazgo[] = []
  const advierte = (regla: Regla, mensaje: string, frase?: string) =>
    hallazgos.push({ regla, tipo: "advierte", mensaje, ...(frase === undefined ? {} : { frase }) })

  if (esAvatar && !texto.includes(AVISO_AVATAR_LINKEDIN)) {
    hallazgos.push({
      regla: "aviso_avatar",
      tipo: "bloquea",
      mensaje: `El texto para LinkedIn tiene que avisar que es un avatar digital: «${AVISO_AVATAR_LINKEDIN}»`,
    })
  }

  if (requiereLineasAyuda && !tieneLineasDeAyuda(texto)) {
    hallazgos.push({
      regla: "lineas_ayuda",
      tipo: "bloquea",
      mensaje: `Este tema pide las líneas de ayuda de Chile también en el texto para LinkedIn: ${NUMEROS_DE_AYUDA_EN_PALABRAS}.`,
    })
  }

  const largo = [...texto].length
  if (largo > MAXIMO_TEXTO_LINKEDIN) {
    hallazgos.push({
      regla: "largo_linkedin",
      tipo: "bloquea",
      mensaje: "LinkedIn acepta hasta 3.000 caracteres. Acorta un poco el texto.",
    })
  }

  for (const frase of new Set(
    etiquetasDe(texto)
      .filter((marca) => marca.conocida)
      .map((marca) => marca.escrita),
  )) {
    hallazgos.push({
      regla: "etiqueta_en_texto",
      tipo: "bloquea",
      mensaje: "Las marcas de tono van solo en el guion. Bórrala del texto para LinkedIn.",
      frase,
    })
  }

  if (largo < MINIMO_TEXTO_LINKEDIN) {
    advierte(
      "largo_corto_linkedin",
      `El texto tiene ${largo.toLocaleString("es-CL")} caracteres. Lo ideal en LinkedIn es de 1.300 a 2.500.`,
    )
  }

  const gancho = texto.trim().split(/\n\s*\n/)[0] ?? ""
  if ([...gancho].length > MAXIMO_GANCHO_LINKEDIN || gancho.split("\n").length > MAXIMO_LINEAS_DE_GANCHO) {
    advierte(
      "gancho_linkedin",
      `El gancho, el primer párrafo, tiene que caber en ${MAXIMO_GANCHO_LINKEDIN} caracteres y dos líneas: es lo único que se ve antes de «ver más».`,
    )
  }

  const hashtags = texto.match(HASHTAG)?.length ?? 0
  if (hashtags > MAXIMO_HASHTAGS_LINKEDIN) {
    advierte(
      "hashtags_linkedin",
      `En LinkedIn van como máximo ${MAXIMO_HASHTAGS_LINKEDIN} hashtags. Tiene ${hashtags}.`,
    )
  }

  const keycap = texto.match(KEYCAP)?.[0]
  if (keycap) {
    hallazgos.push({
      regla: "formato_linkedin",
      tipo: "bloquea",
      mensaje: "En LinkedIn las listas van con números normales («1.») o en prosa, sin emojis numerados.",
      frase: keycap,
    })
  }

  // 🔟 is a pictograph too: without the keycaps it is not counted twice.
  const emojis = texto.replace(KEYCAP, "").match(EMOJI)?.length ?? 0
  if (requiereLineasAyuda ? emojis > 0 : emojis > MAXIMO_EMOJIS_LINKEDIN) {
    advierte(
      "emojis_linkedin",
      requiereLineasAyuda
        ? "En un tema delicado no uses emojis en LinkedIn."
        : `En LinkedIn van como máximo ${MAXIMO_EMOJIS_LINKEDIN} emojis, y solo para ordenar. Tiene ${emojis}.`,
    )
  }

  // A question mark inside a link is part of the address, not a question.
  const preguntas = texto.replace(ENLACE, " ").match(/\?/g)?.length ?? 0
  if (preguntas === 0) {
    advierte("pregunta_linkedin", "Cierra con una pregunta específica que invite a contar la experiencia.")
  } else if (preguntas > 1) {
    advierte("pregunta_linkedin", `Deja una sola pregunta al final. Tiene ${preguntas}.`)
  }

  for (const frase of distintos(texto, [ENLACE])) {
    advierte("enlace_linkedin", "Sin enlaces en el texto: en LinkedIn bajan el alcance. Ponlos en Destacados.", frase)
  }

  for (const frase of distintos(texto, CONTRASTE)) {
    advierte(
      "contraste_linkedin",
      "Esta fórmula («no es X, es Y») suena a texto hecho por una IA y LinkedIn la castiga. Dilo directo.",
      frase,
    )
  }

  for (const frase of distintos(texto, BAIT)) {
    advierte(
      "bait_linkedin",
      "LinkedIn castiga pedir comentarios, likes o etiquetas a cambio de nada. Haz una pregunta de verdad.",
      frase,
    )
  }

  const estilizada = LETRAS_ESTILIZADAS.exec(texto)
  if (estilizada) {
    advierte(
      "formato_linkedin",
      "Las letras en negrita o cursiva de Unicode no las leen los lectores de pantalla ni el buscador. Escríbelo con letras normales.",
      estilizada[0],
    )
  }
  const raya = RAYA_LARGA.exec(texto)
  if (raya) {
    advierte("formato_linkedin", "Sin rayas largas en el texto. Usa coma, punto o dos puntos.", raya[0])
  }

  for (const frase of distintos(texto, [VOSEO])) {
    advierte("trato_linkedin", `Escribe de tú, sin voseo: «${frase}» no va en este texto.`, frase)
  }
  for (const frase of distintos(texto, [USTED])) {
    advierte("trato_linkedin", "Escribe de tú, no de usted.", frase)
  }

  for (const frase of new Set(tramosCopiados(texto, ajeno.citas))) {
    hallazgos.push({ regla: "copia_de_fuente", tipo: "advierte", mensaje: MENSAJE_COPIA, frase })
  }
  const citables = sinCitadas(ajeno)
  for (const frase of new Set(autoresNombrados(texto, citables.autores, citables.personas))) {
    hallazgos.push({ regla: "nombra_autor", tipo: "advierte", mensaje: MENSAJE_AUTOR_SIN_CITA, frase })
  }
  for (const frase of distintos(texto, [SUGIERE_CONSULTA])) {
    hallazgos.push({ regla: "sugiere_consulta", tipo: "advierte", mensaje: MENSAJE_CONSULTA, frase })
  }

  return hallazgos.map((hallazgo) => ({ ...hallazgo, campo: "linkedin" as const }))
}

const comparable = (texto: string) => texto.replace(/\s+/g, " ").trim().toLowerCase()

/**
 * Claude judges the script, the caption and the LinkedIn text in one go and quotes a phrase. A phrase that only appears
 * in the LinkedIn text belongs to that field: it shows under it, and goes when that text is edited. A phrase found
 * elsewhere too, or nowhere, stays as it always was.
 */
export function etiquetarJuiciosDeClaude(
  juicios: readonly Hallazgo[],
  textos: { guion: string; texto: string; textoLinkedin: string | null },
): Hallazgo[] {
  const { textoLinkedin } = textos
  if (textoLinkedin === null) return [...juicios]
  const delGuionYElTexto = [sinEtiquetas(textos.guion), textos.texto].map(comparable)
  const delLinkedin = comparable(textoLinkedin)
  return juicios.map((juicio) => {
    const frase = juicio.frase === undefined ? "" : comparable(juicio.frase)
    if (frase === "" || !delLinkedin.includes(frase)) return juicio
    return delGuionYElTexto.some((campo) => campo.includes(frase)) ? juicio : { ...juicio, campo: "linkedin" as const }
  })
}

/** The LinkedIn text of a piece that may not have one yet (a piece from before LinkedIn has none): no text, no findings. */
export function revisarLinkedinSiHay(
  texto: string | null,
  resto: { esAvatar: boolean; requiereLineasAyuda: boolean; ajeno: Ajeno },
): Hallazgo[] {
  return texto === null ? [] : revisarTextoLinkedin({ texto, ...resto })
}

/** The findings of the script and the caption: what gate 1 shows. The LinkedIn ones are for gate 2. */
export function sinLinkedin(hallazgos: readonly Hallazgo[]): Hallazgo[] {
  return hallazgos.filter((hallazgo) => hallazgo.campo !== "linkedin")
}

/**
 * The findings that count for an approval. Gate 1 is about the script and the caption; at gate 2 the LinkedIn findings
 * count only when LinkedIn is among the destinations being approved.
 */
export function hallazgosDeLaAprobacion(
  hallazgos: readonly Hallazgo[],
  { linkedin }: { linkedin: boolean },
): Hallazgo[] {
  return linkedin ? [...hallazgos] : sinLinkedin(hallazgos)
}

export function bloquea(hallazgos: readonly Hallazgo[]): boolean {
  return hallazgos.some((hallazgo) => hallazgo.tipo === "bloquea")
}

/** An alert type as the bank writes it («verificar dato») shown as a sentence-case label. */
export function etiquetaDeAlerta(tipo: string): string {
  return tipo.charAt(0).toUpperCase() + tipo.slice(1)
}

/** The carousel's post (design 2026-10-26, D3): shorter than a reel's LinkedIn text. */
export const MINIMO_TEXTO_POST_CARRUSEL = 600
export const MAXIMO_TEXTO_POST_CARRUSEL = 1300
/** What fits a 1080 x 1350 slide at a readable size (plan D1); part 2 measures the real overflow. */
export const LARGO_DE_LAMINA = { portada: 90, idea: 220, cierre: 140 } as const

const AVATAR = patron(`${ANTES}avatar(?:es)?${DESPUES}`)
// The template's serif has no emoji glyphs, and a handle or a hashtag on a slide links nowhere.
const SIMBOLO_DE_LAMINA = /[\p{Extended_Pictographic}#@]/gu
const MENSAJE_AUTOR_EN_LAMINA =
  "Aquí aparece el nombre de una fuente. En las láminas no se nombran autores: la fuente va sola al final."

/**
 * A LinkedIn carousel (design 2026-10-26, D3; plan amendment 7): designed text Coni signs with her name, no avatar
 * anywhere (C11). The post follows LinkedIn's rules without the avatar notice and with the carousel's own length; the
 * slides carry no avatar, symbols or tone marks, stay short for the template, and never copy, name or imply a source.
 */
export function revisarCarrusel(entrada: {
  laminas: readonly Lamina[]
  textoPost: string
  requiereLineasAyuda: boolean
  ajeno: Ajeno
}): Hallazgo[] {
  const { laminas, textoPost, requiereLineasAyuda, ajeno } = entrada
  const textos = laminas.map((lamina) => lamina.texto)
  const enTodas = (buscar: (texto: string) => readonly string[]) => [...new Set(textos.flatMap(buscar))]
  const hallazgos: Hallazgo[] = []

  laminas.forEach((lamina, indice) => {
    const maximo = LARGO_DE_LAMINA[lamina.tipo]
    const largo = [...lamina.texto].length
    if (largo > maximo) {
      hallazgos.push({
        regla: "largo_lamina",
        tipo: "advierte",
        mensaje: `La lámina ${indice + 1} tiene ${largo} caracteres. Cabe bien hasta ${maximo}.`,
      })
    }
  })
  for (const frase of enTodas((texto) => distintos(texto, [AVATAR]))) {
    hallazgos.push({
      regla: "mencion_avatar",
      tipo: "bloquea",
      mensaje: "El carrusel lo firmas tú y no lleva avatar: quita la mención de la lámina.",
      frase,
    })
  }
  for (const frase of enTodas((texto) => distintos(texto, [SIMBOLO_DE_LAMINA]))) {
    hallazgos.push({
      regla: "simbolos",
      tipo: "bloquea",
      mensaje: "Sin emojis, hashtags ni arrobas en las láminas: van solo en el texto de la publicación.",
      frase,
    })
  }
  for (const frase of enTodas((texto) =>
    etiquetasDe(texto)
      .filter((marca) => marca.conocida)
      .map((marca) => marca.escrita),
  )) {
    hallazgos.push({
      regla: "etiqueta_en_texto",
      tipo: "bloquea",
      mensaje: "Las marcas de tono no van en las láminas. Bórrala.",
      frase,
    })
  }
  for (const frase of enTodas((texto) => tramosCopiados(texto, ajeno.citas))) {
    hallazgos.push({ regla: "copia_de_fuente", tipo: "advierte", mensaje: MENSAJE_COPIA, frase })
  }
  for (const frase of enTodas((texto) => autoresNombrados(texto, ajeno.autores, ajeno.personas))) {
    hallazgos.push({ regla: "nombra_autor", tipo: "advierte", mensaje: MENSAJE_AUTOR_EN_LAMINA, frase })
  }
  for (const frase of enTodas((texto) => distintos(texto, [SUGIERE_CONSULTA]))) {
    hallazgos.push({ regla: "sugiere_consulta", tipo: "advierte", mensaje: MENSAJE_CONSULTA, frase })
  }

  // The post: LinkedIn's rules without the avatar notice, and the carousel's length instead of the reel text's.
  const delPost = revisarTextoLinkedin({ texto: textoPost, esAvatar: false, requiereLineasAyuda, ajeno }).filter(
    (hallazgo) => hallazgo.regla !== "largo_corto_linkedin",
  )
  const largo = [...textoPost].length
  if (largo < MINIMO_TEXTO_POST_CARRUSEL || largo > MAXIMO_TEXTO_POST_CARRUSEL) {
    delPost.push({
      regla: "largo_post_carrusel",
      tipo: "advierte",
      mensaje: `El texto tiene ${largo.toLocaleString("es-CL")} caracteres. Para un carrusel lo ideal es de 600 a 1.300.`,
      campo: "linkedin",
    })
  }
  for (const frase of distintos(textoPost, [AVATAR])) {
    delPost.push({
      regla: "mencion_avatar",
      tipo: "bloquea",
      mensaje: "El carrusel lo firmas tú y no lleva avatar: quita la mención del texto.",
      frase,
      campo: "linkedin",
    })
  }
  return [...hallazgos, ...delPost]
}
