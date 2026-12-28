/** Why a document or a file name may be about a patient. Never carries the text found: only the kind and the place. */
export type SenalDePaciente =
  | { tipo: "rut"; pagina: number | null }
  | { tipo: "termino"; termino: string; pagina: number | null }
  | { tipo: "nombre_de_archivo" }
  /** The subfolder of an image, whose name becomes the title of its material. */
  | { tipo: "nombre_de_carpeta" }
  /** The same content is in the folder again, under a name that has the signal. */
  | { tipo: "nombre_de_copia" }

const CERCANIA = 300
// Glued to words or underscores, and with any of the hyphens or the minus sign that Word writes.
const RUT = /(?<![\d.])(\d{1,2}(?:\.\d{3}){2}|\d{7,8})\s?[-\u2010-\u2015\u2212]\s?([\dkK])(?!\d)/g
const TERMINOS = ["ficha clinica", "anamnesis", "epicrisis", "motivo de consulta", "informe psicologico"]
const EN_EL_NOMBRE = [...TERMINOS, "paciente"]
// A document wraps its lines wherever it likes.
const PATRONES = TERMINOS.map((termino) => ({ termino, patron: new RegExp(termino.replaceAll(" ", "\\s+"), "g") }))

// Same length as the original, so a position found in one is the position in the other.
const sinTildes = (texto: string) =>
  [...texto]
    .map((letra) => letra.normalize("NFD").charAt(0) || letra)
    .join("")
    .toLowerCase()

/** Module 11: the check digit a Chilean RUT carries, so a phone or a page range does not count as one. */
export function rutValido(cuerpo: string, digito: string): boolean {
  let suma = 0
  let factor = 2
  for (const cifra of [...cuerpo.replace(/\D/g, "")].reverse()) {
    suma += Number(cifra) * factor
    factor = factor === 7 ? 2 : factor + 1
  }
  const resto = 11 - (suma % 11)
  const esperado = resto === 11 ? "0" : resto === 10 ? "k" : String(resto)
  return digito.toLowerCase() === esperado
}

const tieneRut = (texto: string) =>
  [...texto.matchAll(RUT)].some(([, cuerpo = "", digito = ""]) => rutValido(cuerpo, digito))

const MES = "(?:enero|febrero|marzo|abril|mayo|junio|julio|agosto|sep?tiembre|octubre|noviembre|diciembre)"
const FECHA = `(?:\\d{1,2}[/.-]\\d{1,2}[/.-]\\d{2,4}|\\d{1,2}\\s+(?:de\\s+)?${MES}(?:\\s+(?:del?\\s+)?\\d{4})?)`
const ROTULO_DE_NACIMIENTO = "(?:fecha\\s+(?:de\\s+)?nac(?:imiento|\\.)?|\\bf\\.\\s?nac\\.?)"

// A bare date or email is in any paper: both need their label. A phone needs one unless it is written as a mobile.
const DATOS_SUELTOS = [
  new RegExp(`${ROTULO_DE_NACIMIENTO}\\s*:?\\s*${FECHA}`, "i"),
  /(?<!\d)9\s\d{4}\s\d{4}(?!\d)/,
  /(?<!\d)(?:\+\s?\(?56\)?|\(\+?56\)|56(?=[\s-]?9))[\s-]{0,2}[29](?:[\s-]?\d){8}(?!\d)/,
  /\b(?:tel[ée]fonos?|fono|celular|cel|tel)(?!\p{L})\.?(?:\s*(?:de\s+contacto|m[óo]vil|fijo))?\s*:?\s*[+(]{0,2}\d(?:[\s()-]{0,2}\d){7,11}/iu,
  /\b(?:correo(?:\s+electr[óo]nico)?|e-?mail|mail)\s*:?\s*[\w.+-]+@[\w-]+\.[\w.]+/i,
]

const ROTULO_DE_NOMBRE = /\b(?:nombres?(?:\s+y\s+apellidos?(?:\(s\))?|\s+completo)?|paciente)\s*:/giu
// The label is any case; the name needs its capital, or «nombre: el nombre del autor» would count.
const NOMBRE = /^(?:(?:de|del|la|los|las|y)\s+){0,2}(\p{Lu}(?:\p{L}+|\.|(?=\s+\p{Lu})))/u
/** The first word of the labels of a form: what follows an empty «Nombre:» in a blank template. */
const CAMPOS = (
  "edad fecha rut run sexo genero direccion domicilio comuna ciudad lugar telefono fono celular correo email mail " +
  "ocupacion profesion escolaridad curso colegio nacionalidad prevision isapre estado motivo derivado diagnostico " +
  "apellido apellidos nombre paciente apoderado terapeuta ficha institucion cargo firma observaciones titulo cedula " +
  "psicologa psicologo"
).split(" ")
/** What follows a label, or starts an answer in a transcript, and is nobody's name. */
const NO_ES_NOMBRE = new Set([
  ...CAMPOS,
  ..."el la lo los las un una yo me mi no si es pues bueno este esta cuando porque que se estoy tengo".split(" "),
])

/** Rut is also a first name: it is one when a surname follows it. */
function esPersonaLlamadaRut(valor: string) {
  const apellido = /^rut[^\S\n]+(\p{L}{2,})/iu.exec(valor)?.[1]
  if (!apellido || !/^\p{Lu}/u.test(apellido)) return false
  const plano = sinTildes(apellido)
  return plano !== "del" && !NO_ES_NOMBRE.has(plano)
}

function esRotuloVacio(valor: string) {
  if (!/^[^\n:]{0,60}:/.test(valor) || esPersonaLlamadaRut(valor)) return false
  const primera = /^\p{L}+/u.exec(valor)?.[0] ?? ""
  return CAMPOS.includes(sinTildes(primera)) || /^n[°º]/i.test(valor)
}

function tieneNombre(texto: string): boolean {
  for (const rotulo of texto.matchAll(ROTULO_DE_NOMBRE)) {
    const resto = texto.slice(rotulo.index + rotulo[0].length)
    const valor = resto.trimStart()
    const enOtraLinea = resto.slice(0, resto.length - valor.length).includes("\n")
    if (enOtraLinea && esRotuloVacio(valor)) continue
    const nombre = NOMBRE.exec(valor)?.[1]
    if (nombre && (esPersonaLlamadaRut(valor) || !NO_ES_NOMBRE.has(sinTildes(nombre)))) return true
  }
  return false
}

const tieneDatosDePersona = (texto: string) => DATOS_SUELTOS.some((dato) => dato.test(texto)) || tieneNombre(texto)

/** The first signal of the document, page by page; null when there is none. A help, never a guarantee. */
export function senalEnTexto(paginas: readonly { pagina: number | null; texto: string }[]): SenalDePaciente | null {
  for (const { pagina, texto } of paginas) {
    // Some PDFs carry each accent as a character of its own.
    const compuesto = texto.normalize("NFC")
    if (tieneRut(compuesto)) return { tipo: "rut", pagina }
    const letras = [...compuesto]
    const plano = sinTildes(compuesto)
    for (const { termino, patron } of PATRONES) {
      for (const { index, 0: hallado } of plano.matchAll(patron)) {
        const cerca = letras.slice(Math.max(0, index - CERCANIA), index + hallado.length + CERCANIA).join("")
        if (tieneDatosDePersona(cerca)) return { tipo: "termino", termino, pagina }
      }
    }
  }
  return null
}

export function senalEnNombre(nombre: string): SenalDePaciente | null {
  const plano = sinTildes(nombre.normalize("NFC")).replace(/[\s._-]+/g, " ")
  // A dot that is not between two digits separates words, so «ficha.12345678-5» still shows its RUT.
  return tieneRut(nombre.replace(/(?<!\d)\.|\.(?!\d)/g, " ")) || EN_EL_NOMBRE.some((termino) => plano.includes(termino))
    ? { tipo: "nombre_de_archivo" }
    : null
}

const NOMBRE_DE_TERMINO: Record<string, string> = {
  "ficha clinica": "ficha clínica",
  "informe psicologico": "informe psicológico",
}

export function textoDeSenal(senal: SenalDePaciente): string {
  if (senal.tipo === "nombre_de_archivo") return "El nombre del archivo parece de un paciente."
  if (senal.tipo === "nombre_de_carpeta") return "El nombre de su carpeta parece de un paciente."
  if (senal.tipo === "nombre_de_copia") return "Tiene una copia en la carpeta con un nombre que parece de un paciente."
  const donde = senal.pagina === null ? "" : ` en la página ${senal.pagina}`
  if (senal.tipo === "rut") return `Tiene un RUT${donde}.`
  return `Dice «${NOMBRE_DE_TERMINO[senal.termino] ?? senal.termino}» junto a los datos de una persona${donde}.`
}
