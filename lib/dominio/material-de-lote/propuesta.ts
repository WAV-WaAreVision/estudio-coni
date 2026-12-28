import type { Rol } from "@/lib/dominio/biblioteca/modelo"
import { agrupar, type MaterialPropuesto } from "./agrupar"
import type { ArchivoDeCarpeta, TipoEnLote } from "./clasificar"
import type { Medida } from "./estimar"
import type { Repetido } from "./repetidos"
import type { SenalDePaciente } from "./senales-de-paciente"

/** One file of the folder after its review. */
export interface Revisado extends ArchivoDeCarpeta {
  tipo: TipoEnLote | null
  /** Why it does not go up; null when it can. */
  fuera: string | null
  huella: string | null
  caracteres: number | null
  segundos: number | null
  senal: SenalDePaciente | null
  previo: Repetido | null
}

export interface Respuestas {
  autorId: string
  fuenteId: string | null
  rol: Rol
  leerPantalla: boolean
}

export interface Decisiones {
  /** Paths she let in although they were already there. */
  subirIgual: ReadonlySet<string>
  /** Paths she opened and said are not about a patient. */
  noEsPaciente: ReadonlySet<string>
  /** What she changed on some materials, by their id; the rest keep the folder's answers. */
  cambios: ReadonlyMap<string, Partial<Respuestas>>
}

type Listo<A> = A & { tipo: TipoEnLote }
export type MaterialListo<A extends Revisado> = MaterialPropuesto<Listo<A>> &
  Respuestas & { subirIgual: boolean; avisoRevisado: boolean }

export interface Propuesta<A extends Revisado> {
  listos: MaterialListo<A>[]
  ya: A[]
  revisar: A[]
  fuera: A[]
}

/** The four groups of the screen. The patient signal goes first: «Subir igual» never skips it. */
export function proponer<A extends Revisado>(
  archivos: readonly A[],
  base: Respuestas,
  { subirIgual, noEsPaciente, cambios }: Decisiones,
): Propuesta<A> {
  const propuesta: Propuesta<A> = { listos: [], ya: [], revisar: [], fuera: [] }
  const entran: Listo<A>[] = []
  for (const archivo of archivos) {
    const { tipo } = archivo
    if (archivo.fuera !== null || tipo === null) propuesta.fuera.push(archivo)
    else if (archivo.senal !== null && !noEsPaciente.has(archivo.ruta)) propuesta.revisar.push(archivo)
    else if (archivo.previo !== null && !subirIgual.has(archivo.ruta)) propuesta.ya.push(archivo)
    else entran.push({ ...archivo, tipo })
  }
  propuesta.listos = agrupar(entran).map((material) => ({
    ...material,
    ...base,
    ...cambios.get(material.id),
    subirIgual: material.archivos.some(({ previo }) => previo !== null),
    avisoRevisado: material.archivos.some(({ senal }) => senal !== null),
  }))
  return propuesta
}

export function medidaDe(material: MaterialListo<Revisado>): Medida {
  const [primero] = material.archivos
  return {
    tipo: material.tipo,
    rol: material.rol,
    leerPantalla: material.leerPantalla,
    caracteres: primero?.caracteres ?? null,
    segundos: primero?.segundos ?? null,
    bytes: material.archivos.reduce((suma, { tamano }) => suma + tamano, 0),
    imagenes: material.tipo === "imagen" ? material.archivos.length : 0,
  }
}
