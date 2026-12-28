import type { Rol } from "@/lib/dominio/biblioteca/modelo"
import { agrupar, type MaterialPropuesto, nombrarCarpetas, SIN_CARPETA } from "./agrupar"
import { type ArchivoDeCarpeta, carpetaDe, type TipoEnLote } from "./clasificar"
import type { Medida } from "./estimar"
import type { Repetido } from "./repetidos"
import { type SenalDePaciente, senalEnNombre } from "./senales-de-paciente"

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

/** What waits for one answer of hers: a file, or the held images of one subfolder together. */
export interface Retenido<A extends Revisado> {
  id: string
  /** The path of the file, or of the subfolder when it holds more than one image. */
  titulo: string
  senales: SenalDePaciente[]
  archivos: A[]
}

export interface Propuesta<A extends Revisado> {
  listos: MaterialListo<A>[]
  ya: A[]
  revisar: Retenido<A>[]
  fuera: A[]
}

/** Images also carry the signal of the title they will share, which may take the name of the folder above. */
function conSenalDelTitulo<A extends Revisado>(archivos: readonly A[], nombrar: (carpeta: string) => string): A[] {
  const senales = new Map<string, SenalDePaciente | null>()
  const senalDelTitulo = (carpeta: string) => {
    const vista = senales.get(carpeta)
    if (vista !== undefined) return vista
    const senal: SenalDePaciente | null = senalEnNombre(nombrar(carpeta).replaceAll("/", " "))
      ? { tipo: "nombre_de_carpeta" }
      : null
    senales.set(carpeta, senal)
    return senal
  }
  return archivos.map((archivo) =>
    archivo.senal === null && archivo.tipo === "imagen"
      ? { ...archivo, senal: senalDelTitulo(carpetaDe(archivo.ruta)) }
      : archivo,
  )
}

function retener<A extends Revisado>(archivos: readonly A[]): Retenido<A>[] {
  const porId = new Map<string, A[]>()
  for (const archivo of archivos) {
    const id = archivo.tipo === "imagen" ? `${carpetaDe(archivo.ruta)}/#` : archivo.ruta
    porId.set(id, [...(porId.get(id) ?? []), archivo])
  }
  return [...porId].map(([id, juntos]) => {
    const [primero] = juntos
    const senales = new Map(juntos.flatMap(({ senal }) => (senal ? [[senal.tipo, senal] as const] : [])))
    const ruta = primero?.ruta ?? id
    return {
      id,
      titulo: juntos.length > 1 ? carpetaDe(ruta) || SIN_CARPETA : ruta,
      senales: [...senales.values()],
      archivos: juntos,
    }
  })
}

/** The four groups of the screen. The patient signal goes first: «Subir igual» never skips it. */
export function proponer<A extends Revisado>(
  archivos: readonly A[],
  base: Respuestas,
  { subirIgual, noEsPaciente, cambios }: Decisiones,
): Propuesta<A> {
  const ya: A[] = []
  const dudosos: A[] = []
  const fuera: A[] = []
  const entran: Listo<A>[] = []
  // Of every image that could go up, held or not: a title must not change with her answers after it was checked.
  const nombrar = nombrarCarpetas(
    new Set(archivos.filter((a) => a.fuera === null && a.tipo === "imagen").map(({ ruta }) => carpetaDe(ruta))),
  )
  for (const archivo of conSenalDelTitulo(archivos, nombrar)) {
    const { tipo } = archivo
    if (archivo.fuera !== null || tipo === null) fuera.push(archivo)
    else if (archivo.senal !== null && !noEsPaciente.has(archivo.ruta)) dudosos.push(archivo)
    else if (archivo.previo !== null && !subirIgual.has(archivo.ruta)) ya.push(archivo)
    else entran.push({ ...archivo, tipo })
  }
  const listos = agrupar(entran, nombrar).map((material) => ({
    ...material,
    ...base,
    ...cambios.get(material.id),
    subirIgual: material.archivos.some(({ previo }) => previo !== null),
    avisoRevisado: material.archivos.some(({ senal }) => senal !== null),
  }))
  return { listos, ya, revisar: retener(dudosos), fuera }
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
