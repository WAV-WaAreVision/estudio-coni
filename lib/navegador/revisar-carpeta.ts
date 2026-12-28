import type { Resultado } from "@/lib/acciones/resultado"
import { extensionDe } from "@/lib/dominio/biblioteca/subir"
import { carpetaDe, clasificarArchivo, nombreDe, type TipoEnLote } from "@/lib/dominio/material-de-lote/clasificar"
import type { Revisado } from "@/lib/dominio/material-de-lote/propuesta"
import type { Repetido } from "@/lib/dominio/material-de-lote/repetidos"
import { type SenalDePaciente, senalEnNombre, senalEnTexto } from "@/lib/dominio/material-de-lote/senales-de-paciente"
import type { DocumentoLeido } from "./leer-documento"

export interface ArchivoRevisado extends Revisado {
  archivo: File
}

export interface HerramientasDeRevision {
  huella: (archivo: Blob) => Promise<string>
  leer: (archivo: Blob, extension: string) => Promise<DocumentoLeido>
  duracion: (archivo: Blob, tipo: "audio" | "video") => Promise<number | null>
  repetidos: (huellas: string[]) => Promise<Resultado<{ repetidos: Repetido[] }>>
  alAvanzar: (hechos: number, total: number) => void
  /** Aborted when nobody waits for this review any more: it rejects instead of opening the files left. */
  cancelada?: AbortSignal
}

export const ESTA_DOS_VECES = "Está dos veces en la carpeta."
export const NO_PUDE_LEERLO = "No pude leerlo desde tu computador."
const HUELLAS_POR_CONSULTA = 500

/** An image's subfolder counts too: its name is what the material will be called. */
function senalPorNombre(ruta: string, tipo: TipoEnLote): SenalDePaciente | null {
  const senal = senalEnNombre(nombreDe(ruta))
  if (senal !== null || tipo !== "imagen") return senal
  return senalEnNombre(nombreDe(carpetaDe(ruta))) ? { tipo: "nombre_de_carpeta" } : null
}

const rutaDe = (archivo: File) => archivo.webkitRelativePath || archivo.name

/**
 * A path of its own for each file: it is what her answers go by. Files picked one by one, where the browser cannot open
 * a folder, only bring their name, and two can share it: the second reads «ficha (2).pdf».
 */
function rutasUnicas(archivos: readonly File[]): string[] {
  const usadas = new Set(archivos.map(rutaDe))
  const vistas = new Set<string>()
  return archivos.map((archivo) => {
    const ruta = rutaDe(archivo)
    if (!vistas.has(ruta)) {
      vistas.add(ruta)
      return ruta
    }
    const nombre = nombreDe(ruta)
    const punto = nombre.lastIndexOf(".") > 0 ? ruta.length - nombre.length + nombre.lastIndexOf(".") : ruta.length
    const numerada = (numero: number) => `${ruta.slice(0, punto)} (${numero})${ruta.slice(punto)}`
    let numero = 2
    while (usadas.has(numerada(numero))) numero++
    usadas.add(numerada(numero))
    return numerada(numero)
  })
}

async function revisarUno(archivo: File, h: HerramientasDeRevision): Promise<ArchivoRevisado> {
  const ruta = rutaDe(archivo)
  const nada = { huella: null, caracteres: null, segundos: null, senal: null, previo: null }
  const base = { archivo, ruta, tamano: archivo.size, ...nada }
  const clase = clasificarArchivo({ ruta, tamano: archivo.size })
  if (!clase.entra) return { ...base, tipo: null, fuera: clase.razon }
  const { tipo } = clase
  let senal = senalPorNombre(ruta, tipo)
  let caracteres: number | null = null
  if (tipo === "documento") {
    const leido = await h.leer(archivo, extensionDe(archivo.name))
    if (!leido.ok) return { ...base, tipo, fuera: leido.razon }
    caracteres = leido.caracteres
    senal = senalEnTexto(leido.hojas) ?? senal
  }
  const segundos = tipo === "audio" || tipo === "video" ? await h.duracion(archivo, tipo) : null
  try {
    return { ...base, tipo, fuera: null, caracteres, segundos, senal, huella: await h.huella(archivo) }
  } catch (error) {
    h.cancelada?.throwIfAborted()
    console.error("No pude calcular la huella de un archivo de la carpeta", error)
    return { ...base, tipo, fuera: NO_PUDE_LEERLO }
  }
}

/** Everything the review knows of each file, one at a time and all on her computer but the search of fingerprints. */
export async function revisarCarpeta(
  archivos: readonly File[],
  herramientas: HerramientasDeRevision,
): Promise<Resultado<{ archivos: ArchivoRevisado[] }>> {
  const revisados: ArchivoRevisado[] = []
  const vistas = new Set<string>()
  const conSenal = new Set<string>()
  const rutas = rutasUnicas(archivos)
  herramientas.alAvanzar(0, archivos.length)
  for (const [indice, archivo] of archivos.entries()) {
    herramientas.cancelada?.throwIfAborted()
    // Reviewed by the name it has; the number is only to tell it apart afterwards.
    const revisado = { ...(await revisarUno(archivo, herramientas)), ruta: rutas[indice] ?? rutaDe(archivo) }
    const { huella, senal } = revisado
    revisados.push(huella !== null && vistas.has(huella) ? { ...revisado, fuera: ESTA_DOS_VECES } : revisado)
    if (huella !== null) vistas.add(huella)
    if (huella !== null && senal !== null) conSenal.add(huella)
    herramientas.alAvanzar(indice + 1, archivos.length)
  }
  herramientas.cancelada?.throwIfAborted()
  const previos = new Map<string, Repetido>()
  const huellas = [...vistas]
  for (let desde = 0; desde < huellas.length; desde += HUELLAS_POR_CONSULTA) {
    const respuesta = await herramientas.repetidos(huellas.slice(desde, desde + HUELLAS_POR_CONSULTA))
    if (!respuesta.ok) return respuesta
    for (const repetido of respuesta.repetidos) if (repetido.huella) previos.set(repetido.huella, repetido)
  }
  return {
    ok: true,
    archivos: revisados.map((r) => {
      if (r.huella === null) return r
      // Only one copy goes in: it must not hide the signal of the one left out.
      const senal = r.senal ?? (conSenal.has(r.huella) ? { tipo: "nombre_de_copia" as const } : null)
      return { ...r, senal, previo: previos.get(r.huella) ?? null }
    }),
  }
}
