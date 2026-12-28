import { ZONA_DE_LA_BIBLIOTECA } from "@/lib/dominio/biblioteca/fechas"
import { diaLocal } from "@/lib/dominio/fechas"
import type { Rango } from "./estimar"
import type { Repetido } from "./repetidos"

export const LEER_PANTALLA = "Tiene láminas o texto importante en pantalla"
export const AYUDA_DE_PANTALLA =
  "Si no lo marcas, solo transcribo lo que se dice. Si el video casi no tiene voz, leo la pantalla de todas formas."
export const SOLO_POR_EL_NOMBRE =
  "Los audios, videos e imágenes los reviso solo por su nombre: ahí cuento con tu declaración."
export const DEJA_ABIERTA = "Deja esta pantalla abierta hasta que termine."
export const SALIR_MIENTRAS_SUBE =
  "La carpeta todavía se está subiendo. Si sales, sigue subiendo mientras no cierres esta pestaña, pero no vas a ver si algo falla. ¿Quieres salir?"

const DOLARES = new Intl.NumberFormat("es-CL", { minimumFractionDigits: 2, maximumFractionDigits: 2 })

const anioDe = (instante: number) => diaLocal(instante, ZONA_DE_LA_BIBLIOTECA).slice(0, 4)

function diaDeSubida(instante: number, hoy: Date): string {
  return new Intl.DateTimeFormat("es-CL", {
    timeZone: ZONA_DE_LA_BIBLIOTECA,
    day: "numeric",
    month: "long",
    ...(anioDe(instante) === anioDe(hoy.getTime()) ? {} : { year: "numeric" }),
  }).format(instante)
}

export function textoDeRepetido({ titulo, subido_en, estado }: Repetido, hoy: Date): string {
  const nombre = titulo ? ` como «${titulo}»` : ""
  const fallo = estado === "fallido" ? ", pero no se pudo procesar. Puedes reintentarlo desde ahí" : ""
  return `Ya lo subiste el ${diaDeSubida(Date.parse(subido_en), hoy)}${nombre}${fallo}.`
}

const LISTA = new Intl.ListFormat("es", { type: "conjunction" })
const NOMBRES_A_LA_VISTA = 10

/** Which photos of the ones she picked were already there. */
export function textoDeFotosRepetidas(repetidas: readonly string[], total: number): string {
  if (repetidas.length === total) return `Ya subiste estas ${total} fotos.`
  const visibles = repetidas.slice(0, NOMBRES_A_LA_VISTA)
  const resto = repetidas.length - visibles.length
  const nombres = LISTA.format(resto > 0 ? [...visibles, `${resto} más`] : visibles)
  return `Ya subiste ${repetidas.length} de estas ${total} fotos: ${nombres}.`
}

/** A group of photos that did not go up because some were already there. */
export function textoDeFotosEnParte(estaban: number, total: number): string {
  const nuevas = total - estaban
  return [
    `${estaban} de estas ${total} fotos ya ${estaban === 1 ? "estaba" : "estaban"} en tu Biblioteca.`,
    nuevas === 1 ? "Falta subir la nueva." : `Falta subir las ${nuevas} nuevas.`,
  ].join(" ")
}

// Cents of a float carry noise (0.07 * 100 is 7.000000000000001) that would move floor and ceil a whole cent.
const enCentavos = (usd: number) => Math.round(usd * 1e6) / 1e4

/** Rounded outwards, so the real cost of a cheap folder never reads as nothing. */
export function textoDeRango({ min, max }: Rango): string {
  const desde = Math.floor(enCentavos(min)) / 100
  const hasta = Math.max(0.01, Math.ceil(enCentavos(max)) / 100)
  return desde === hasta
    ? `Cerca de US$ ${DOLARES.format(hasta)}`
    : `Entre US$ ${DOLARES.format(desde)} y US$ ${DOLARES.format(hasta)}`
}

/** A maximum, rounded up to the cent. */
export const hastaDolares = (usd: number): string => `hasta US$ ${DOLARES.format(Math.ceil(enCentavos(usd)) / 100)}`

export const textoDeVideoSinVoz = (usd: number): string =>
  `Si un video casi no tiene voz, leo su pantalla: puede sumar ${hastaDolares(usd)}.`
