/** Why a document or a file name may be about a patient. Never carries the text found: only the kind and the place. */
export type SenalDePaciente =
  | { tipo: "rut"; pagina: number | null }
  | { tipo: "termino"; termino: string; pagina: number | null }
  | { tipo: "nombre_de_archivo" }

const CERCANIA = 300
const RUT = /\b(\d{1,2}(?:\.\d{3}){2}|\d{7,8})\s?-\s?([\dkK])\b/g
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

// The label is any case; the name after it needs its capital, or «nombre: el nombre del autor» would count.
const DATOS_DE_PERSONA = [
  /\b(?:[Nn]ombre|NOMBRE|[Pp]aciente|PACIENTE)(?:\s+completo|\s+COMPLETO)?\s*:\s*\p{Lu}\p{L}+\s+\p{Lu}\p{L}+/u,
  /\b(?:fecha\s+de\s+nacimiento|f\. ?nac\.?)\s*:?\s*\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}/i,
  /\+?56\s?9\s?\d{4}\s?\d{4}\b/,
  /[\w.+-]+@[\w-]+\.[\w.]+/,
]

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
        if (DATOS_DE_PERSONA.some((dato) => dato.test(cerca))) return { tipo: "termino", termino, pagina }
      }
    }
  }
  return null
}

export function senalEnNombre(nombre: string): SenalDePaciente | null {
  const plano = sinTildes(nombre.normalize("NFC")).replace(/[\s_-]+/g, " ")
  return tieneRut(nombre) || EN_EL_NOMBRE.some((termino) => plano.includes(termino))
    ? { tipo: "nombre_de_archivo" }
    : null
}

const NOMBRE_DE_TERMINO: Record<string, string> = {
  "ficha clinica": "ficha clínica",
  "informe psicologico": "informe psicológico",
}

export function textoDeSenal(senal: SenalDePaciente): string {
  if (senal.tipo === "nombre_de_archivo") return "El nombre del archivo parece de un paciente."
  const donde = senal.pagina === null ? "" : ` en la página ${senal.pagina}`
  if (senal.tipo === "rut") return `Tiene un RUT${donde}.`
  return `Dice «${NOMBRE_DE_TERMINO[senal.termino] ?? senal.termino}» junto a los datos de una persona${donde}.`
}
