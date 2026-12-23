// Not a client module: pages, the card control and the actions share these rules and words.
import { z } from "zod"
import { rutaDelTaller } from "@/lib/dominio/taller/seleccion"

export const RUTA_DE_COLECCIONES = "/biblioteca/colecciones"
export const LARGO_MAXIMO_DEL_NOMBRE = 120

export function rutaDeColeccion(id: string): string {
  return `${RUTA_DE_COLECCIONES}/${id}`
}

export const NombreDeColeccion = z.string().trim().min(1).max(LARGO_MAXIMO_DEL_NOMBRE)

/**
 * What a name field accepts as she types: trimmed, measured in characters (code points). A `maxLength` counts UTF-16
 * units and would cut a valid name of emoji.
 */
export function nombreDeColeccionValido(nombre: string): boolean {
  const largo = [...nombre.trim()].length
  return largo > 0 && largo <= LARGO_MAXIMO_DEL_NOMBRE
}

export interface ColeccionBreve {
  id: string
  nombre: string
}

export interface ResumenDeColeccion extends ColeccionBreve {
  actualizadaEn: string
  /** Ideas whose material is not on its way out. */
  ideas: number
}

export interface IdeaGuardada {
  afirmacionId: string
  texto: string
  materialId: string
  materialTitulo: string | null
  autorNombre: string | null
  temaId: string | null
  temaNombre: string | null
  temaPuente: ColeccionBreve | null
  oculta: boolean
  agregadaEn: string
}

export interface DetalleDeColeccion extends ColeccionBreve {
  actualizadaEn: string
  /** Newest first. */
  ideas: IdeaGuardada[]
}

export interface EstadoDeGuardado {
  autorConfirmado: boolean
  guardadaEn: ColeccionBreve[]
}

/** A saved connection opens the Taller with its bridge and its own topic, recorded as coming from the search. */
export function rutaParaCombinar(idea: { temaPuenteId: string | null; temaId: string | null }): string | null {
  if (idea.temaPuenteId === null || idea.temaId === null || idea.temaPuenteId === idea.temaId) return null
  return rutaDelTaller([idea.temaPuenteId, idea.temaId], { entrada: "buscador", ideaOrigen: null })
}

export function ideasEnPalabras(n: number): string {
  return n === 1 ? "1 idea" : `${n} ideas`
}

export const TEXTOS_DE_COLECCIONES = {
  colecciones: "Colecciones",
  guardarEnColeccion: "Guardar en colección",
  nuevaColeccion: "Nueva colección",
  nombreDeLaColeccion: "Nombre de la colección",
  largoMaximo: `Hasta ${LARGO_MAXIMO_DEL_NOMBRE} caracteres.`,
  guardar: "Guardar",
  guardadaEn: (nombre: string) => `Guardada en ${nombre}`,
  yaEstaba: "Ya estaba en esta colección",
  confirmaElAutor: "Confirma el autor para guardarla",
  autorPorConfirmar: "Confirma el autor antes de guardarla en una colección.",
  nombreRepetido: "Ya tienes una colección con ese nombre.",
  vacia: "Guarda ideas desde Buscar",
  quitar: "Quitar",
  renombrar: "Renombrar",
  borrar: "Borrar",
  cancelar: "Cancelar",
  preguntaDeBorrado: (nombre: string) => `¿Borrar “${nombre}”? Las ideas siguen en tu biblioteca.`,
  combinarEnElTaller: "Combinar en el Taller",
  noSePudoGuardar: "No se pudo guardar. Intenta de nuevo.",
} as const
