import { EXTENSIONES_POR_TIPO, extensionDe, TAMANO_MAXIMO_BYTES } from "@/lib/dominio/biblioteca/subir"

export type TipoEnLote = "documento" | "audio" | "video" | "imagen"

/** A picked file with its path inside the folder («charla/fotos/1.jpg»); a loose file's path is its name. */
export interface ArchivoDeCarpeta {
  ruta: string
  tamano: number
}

const BASURA = new Set(["thumbs.db", "desktop.ini", "icon\r"])

export const VACIO = "Está vacío."
export const NO_LO_LEO = "La app no lee este tipo de archivo."
export const MUY_PESADO = "Pesa más de 2 GB. Divídelo en partes."
export const DEL_SISTEMA = "Es un archivo del sistema."

export const nombreDe = (ruta: string) => ruta.slice(ruta.lastIndexOf("/") + 1)
export const carpetaDe = (ruta: string) => (ruta.includes("/") ? ruta.slice(0, ruta.lastIndexOf("/")) : "")

/** What can be decided without opening the file. */
export function clasificarArchivo(
  archivo: ArchivoDeCarpeta,
): { entra: true; tipo: TipoEnLote } | { entra: false; razon: string } {
  const nombre = nombreDe(archivo.ruta)
  if (BASURA.has(nombre.toLowerCase()) || archivo.ruta.split("/").some((parte) => parte.startsWith("."))) {
    return { entra: false, razon: DEL_SISTEMA }
  }
  if (archivo.tamano === 0) return { entra: false, razon: VACIO }
  const extension = extensionDe(nombre)
  const tipos = Object.keys(EXTENSIONES_POR_TIPO) as TipoEnLote[]
  const tipo = tipos.find((candidato) => EXTENSIONES_POR_TIPO[candidato].includes(extension))
  if (!tipo) return { entra: false, razon: NO_LO_LEO }
  if (archivo.tamano > TAMANO_MAXIMO_BYTES) return { entra: false, razon: MUY_PESADO }
  return { entra: true, tipo }
}
