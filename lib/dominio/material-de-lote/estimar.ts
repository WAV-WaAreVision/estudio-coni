import type { Rol } from "@/lib/dominio/biblioteca/modelo"
import type { TipoEnLote } from "./clasificar"

export interface Rango {
  min: number
  max: number
}

/** Prices the server works out from its own estimators, so the browser never carries a model's price. */
export interface Tarifas {
  transcripcionPorHora: number
  /** Reading up to 20 images or screens. */
  porGrupoDeImagenes: number
  /** One claims request, from the lowest to the highest real charge. */
  porTramo: Rango
  /** The card of a strategy material. */
  ficha: Rango
  /** Naming the speakers: nothing with one voice. */
  vocesMaximo: number
}

/** What the browser could measure of one material; `null` when it could not. */
export interface Medida {
  tipo: TipoEnLote
  rol: Rol
  caracteres: number | null
  segundos: number | null
  bytes: number
  imagenes: number
  leerPantalla: boolean
}

export type Parte = "audio" | "documentos" | "imagenes"
export type Estimado = Rango & {
  desglose: Record<Parte, Rango>
  sinDuracion: number
  /** What the dearest unmarked video would add if it turned out to have no speech; nobody knows before listening. */
  pantallaSiNoHabla: number
}

const CARACTERES_POR_TRAMO = 12_000
/** About 150 words a minute. */
export const CARACTERES_POR_HORA = 60_000
const CARACTERES_POR_IMAGEN = 1_000
const IMAGENES_POR_GRUPO = 20
export const PANTALLAS_POR_VIDEO = 200
// Without a duration: from a heavy video (10 Mb/s) to a light audio (64 kb/s).
const BYTES_POR_HORA_MAXIMO = 4_500_000_000
const BYTES_POR_HORA_MINIMO = 28_800_000
const HORAS_MAXIMAS_SIN_DURACION = 4

const CERO: Rango = { min: 0, max: 0 }
const mas = (a: Rango, b: Rango): Rango => ({ min: a.min + b.min, max: a.max + b.max })
const por = (rango: Rango, veces: Rango): Rango => ({ min: rango.min * veces.min, max: rango.max * veces.max })
const fijo = (valor: number): Rango => ({ min: valor, max: valor })

function ideas(tarifas: Tarifas, rol: Rol, caracteres: Rango): Rango {
  if (rol === "estrategia") return tarifas.ficha
  const tramos = (total: number) => Math.max(1, Math.ceil(total / CARACTERES_POR_TRAMO))
  return por(tarifas.porTramo, { min: tramos(caracteres.min), max: tramos(caracteres.max) })
}

function horasDe(medida: Medida): Rango {
  if (medida.segundos !== null) return fijo(medida.segundos / 3600)
  return {
    min: medida.bytes / BYTES_POR_HORA_MAXIMO,
    max: Math.min(HORAS_MAXIMAS_SIN_DURACION, medida.bytes / BYTES_POR_HORA_MINIMO),
  }
}

function costoDe(tarifas: Tarifas, medida: Medida): Rango {
  if (medida.tipo === "documento") return ideas(tarifas, medida.rol, fijo(medida.caracteres ?? 0))
  if (medida.tipo === "imagen") {
    const lectura = fijo(Math.ceil(medida.imagenes / IMAGENES_POR_GRUPO) * tarifas.porGrupoDeImagenes)
    return mas(lectura, ideas(tarifas, medida.rol, { min: 0, max: medida.imagenes * CARACTERES_POR_IMAGEN }))
  }
  const horas = horasDe(medida)
  const voz = mas(por(fijo(tarifas.transcripcionPorHora), horas), { min: 0, max: tarifas.vocesMaximo })
  const texto = ideas(tarifas, medida.rol, por(fijo(CARACTERES_POR_HORA), horas))
  const pantalla = medida.leerPantalla ? pantallasDe(tarifas, medida) : 0
  return mas(mas(voz, texto), { min: Math.min(pantalla, tarifas.porGrupoDeImagenes), max: pantalla })
}

/** The most the screen of a video costs: one frame a second, up to the cap. */
function pantallasDe(tarifas: Tarifas, { tipo, segundos }: Medida): number {
  if (tipo !== "video") return 0
  const pantallas = Math.min(PANTALLAS_POR_VIDEO, Math.max(1, segundos ?? PANTALLAS_POR_VIDEO))
  return Math.ceil(pantallas / IMAGENES_POR_GRUPO) * tarifas.porGrupoDeImagenes
}

const PARTE_DE: Record<TipoEnLote, Parte> = {
  audio: "audio",
  video: "audio",
  documento: "documentos",
  imagen: "imagenes",
}

export function estimarLote(tarifas: Tarifas, medidas: readonly Medida[]): Estimado {
  const desglose: Record<Parte, Rango> = { audio: CERO, documentos: CERO, imagenes: CERO }
  for (const medida of medidas) {
    const parte = PARTE_DE[medida.tipo]
    desglose[parte] = mas(desglose[parte], costoDe(tarifas, medida))
  }
  const total = mas(mas(desglose.audio, desglose.documentos), desglose.imagenes)
  const sinDuracion = medidas.filter(
    ({ tipo, segundos }) => (tipo === "audio" || tipo === "video") && segundos === null,
  ).length
  const pantallaSiNoHabla = Math.max(
    0,
    ...medidas.filter(({ leerPantalla }) => !leerPantalla).map((medida) => pantallasDe(tarifas, medida)),
  )
  return { ...total, desglose, sinDuracion, pantallaSiNoHabla }
}
