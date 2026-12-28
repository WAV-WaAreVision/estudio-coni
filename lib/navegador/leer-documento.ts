import { MAXIMO_PAGINAS_PDF } from "@/lib/dominio/material-de-lote/paginas"

export interface Hoja {
  pagina: number | null
  texto: string
}

export type DocumentoLeido = { ok: true; hojas: Hoja[]; caracteres: number } | { ok: false; razon: string }

export const SIN_TEXTO = "No tiene texto: parece escaneado y la app no puede leerlo."
export const NO_SE_ABRE = "No pude abrirlo: puede estar dañado o tener contraseña."
export const MUY_LARGO = `Tiene más de ${MAXIMO_PAGINAS_PDF} páginas. Divídelo en partes.`

async function hojasDePdf(bytes: Uint8Array): Promise<Hoja[] | "muy_largo"> {
  const { extractText, getDocumentProxy } = await import("unpdf")
  const pdf = await getDocumentProxy(bytes)
  try {
    if (pdf.numPages > MAXIMO_PAGINAS_PDF) return "muy_largo"
    const { text } = await extractText(pdf, { mergePages: false })
    return text.map((texto, indice) => ({ pagina: indice + 1, texto }))
  } finally {
    await pdf.loadingTask.destroy()
  }
}

async function hojasDeWord(bytes: ArrayBuffer): Promise<Hoja[]> {
  const { default: mammoth } = await import("mammoth")
  // The browser build of mammoth reads `arrayBuffer`; the server's (lib/ingesta/extraer.ts) reads `buffer`.
  const { value } = await mammoth.extractRawText({ arrayBuffer: bytes })
  return [{ pagina: null, texto: value }]
}

/** Opens a PDF, Word or text file on her computer: nothing of it leaves the page. */
export async function leerDocumento(archivo: Blob, extension: string): Promise<DocumentoLeido> {
  let hojas: Hoja[] | "muy_largo"
  try {
    const bytes = await archivo.arrayBuffer()
    hojas =
      extension === "pdf"
        ? await hojasDePdf(new Uint8Array(bytes))
        : extension === "docx"
          ? await hojasDeWord(bytes)
          : [{ pagina: null, texto: new TextDecoder("utf-8").decode(bytes) }]
  } catch (error) {
    // Only the kind of failure: a parser's message can quote the document.
    console.error("No pude abrir un documento de la carpeta", error instanceof Error ? error.name : "desconocido")
    return { ok: false, razon: NO_SE_ABRE }
  }
  if (hojas === "muy_largo") return { ok: false, razon: MUY_LARGO }
  const caracteres = hojas.reduce((suma, { texto }) => suma + texto.trim().length, 0)
  return caracteres === 0 ? { ok: false, razon: SIN_TEXTO } : { ok: true, hojas, caracteres }
}
