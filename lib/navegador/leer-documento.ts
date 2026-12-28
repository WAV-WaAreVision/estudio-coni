import { MAXIMO_PAGINAS_PDF } from "@/lib/dominio/material-de-lote/paginas"

export interface Hoja {
  pagina: number | null
  texto: string
}

export type DocumentoLeido = { ok: true; hojas: Hoja[]; caracteres: number } | { ok: false; razon: string }

export const SIN_TEXTO = "No tiene texto: parece escaneado y la app no puede leerlo."
export const NO_SE_ABRE = "No pude abrirlo: puede estar dañado o tener contraseña."
export const MUY_LARGO = `Tiene más de ${MAXIMO_PAGINAS_PDF} páginas. Divídelo en partes.`
const A_SOLAS = "Súbelo solo, desde «Subir material»."
export const PESA_PARA_ABRIRLO = `Pesa más de 200 MB y no puedo revisarlo aquí. ${A_SOLAS}`
export const TARDO_EN_ABRIRSE = `Tardó demasiado en abrirse y no alcancé a revisarlo. ${A_SOLAS}`

/** Opening it takes several times its size in memory: a heavier one would kill the tab. */
const MAXIMO_PARA_ABRIR_BYTES = 200 * 1024 ** 2
const LIMITE_MS = 60_000

class Tardanza extends Error {}

async function hojasDePdf(bytes: Uint8Array, limite: Promise<never>): Promise<Hoja[] | "muy_largo"> {
  const { extractText, getResolvedPDFJS } = await import("unpdf")
  const { getDocument } = await getResolvedPDFJS()
  // Not `getDocumentProxy`: it hands over the document only once it opened, and one that hangs could not be closed.
  const carga = getDocument({ data: bytes, useSystemFonts: true })
  try {
    // Both steps are raced here, so a PDF that hangs is closed instead of staying in memory.
    const pdf = await Promise.race([carga.promise, limite])
    if (pdf.numPages > MAXIMO_PAGINAS_PDF) return "muy_largo"
    const { text } = await Promise.race([extractText(pdf, { mergePages: false }), limite])
    return text.map((texto, indice) => ({ pagina: indice + 1, texto }))
  } finally {
    await carga.destroy()
  }
}

async function hojasDeWord(bytes: ArrayBuffer): Promise<Hoja[]> {
  const { default: mammoth } = await import("mammoth")
  // The browser build of mammoth reads `arrayBuffer`; the server's (lib/ingesta/extraer.ts) reads `buffer`.
  const { value } = await mammoth.extractRawText({ arrayBuffer: bytes })
  return [{ pagina: null, texto: value }]
}

async function hojasDe(archivo: Blob, extension: string, limite: Promise<never>): Promise<Hoja[] | "muy_largo"> {
  const bytes = await archivo.arrayBuffer()
  if (extension === "pdf") return hojasDePdf(new Uint8Array(bytes), limite)
  if (extension === "docx") return hojasDeWord(bytes)
  return [{ pagina: null, texto: new TextDecoder("utf-8").decode(bytes) }]
}

/** Opens a PDF, Word or text file on her computer: nothing of it leaves the page. */
export async function leerDocumento(archivo: Blob, extension: string): Promise<DocumentoLeido> {
  if (archivo.size > MAXIMO_PARA_ABRIR_BYTES) return { ok: false, razon: PESA_PARA_ABRIRLO }
  let reloj: ReturnType<typeof setTimeout> | undefined
  const limite = new Promise<never>((_, fallar) => {
    reloj = setTimeout(() => fallar(new Tardanza()), LIMITE_MS)
  })
  let hojas: Hoja[] | "muy_largo"
  try {
    hojas = await Promise.race([hojasDe(archivo, extension, limite), limite])
  } catch (error) {
    if (error instanceof Tardanza) return { ok: false, razon: TARDO_EN_ABRIRSE }
    // Only the kind of failure: a parser's message can quote the document.
    console.error("No pude abrir un documento de la carpeta", error instanceof Error ? error.name : "desconocido")
    return { ok: false, razon: NO_SE_ABRE }
  } finally {
    clearTimeout(reloj)
  }
  if (hojas === "muy_largo") return { ok: false, razon: MUY_LARGO }
  const caracteres = hojas.reduce((suma, { texto }) => suma + texto.trim().length, 0)
  return caracteres === 0 ? { ok: false, razon: SIN_TEXTO } : { ok: true, hojas, caracteres }
}
