import type { Rango } from "./estimar"
import type { Repetido } from "./repetidos"

export const LEER_PANTALLA = "Tiene láminas o texto importante en pantalla"
export const AYUDA_DE_PANTALLA =
  "Si no lo marcas, solo transcribo lo que se dice. Si el video casi no tiene voz, leo la pantalla de todas formas."
export const SOLO_POR_EL_NOMBRE =
  "Los audios, videos e imágenes los reviso solo por su nombre: ahí cuento con tu declaración."
export const DEJA_ABIERTA = "Deja esta pantalla abierta hasta que termine."

const DIA = new Intl.DateTimeFormat("es-CL", { day: "numeric", month: "long", timeZone: "America/Santiago" })
const DOLARES = new Intl.NumberFormat("es-CL", { minimumFractionDigits: 2, maximumFractionDigits: 2 })

export function textoDeRepetido({ titulo, subido_en, estado }: Repetido): string {
  const nombre = titulo ? ` como «${titulo}»` : ""
  const fallo = estado === "fallido" ? ", pero no se pudo procesar. Puedes reintentarlo desde ahí" : ""
  return `Ya lo subiste el ${DIA.format(new Date(subido_en))}${nombre}${fallo}.`
}

/** Rounded outwards, so the real cost of a cheap folder never reads as nothing. */
export function textoDeRango({ min, max }: Rango): string {
  const desde = Math.floor(min * 100) / 100
  const hasta = Math.max(0.01, Math.ceil(max * 100) / 100)
  return desde === hasta
    ? `Cerca de US$ ${DOLARES.format(hasta)}`
    : `Entre US$ ${DOLARES.format(desde)} y US$ ${DOLARES.format(hasta)}`
}

export const textoDeVideoSinVoz = (usd: number): string =>
  `Si un video casi no tiene voz, leo su pantalla: puede sumar hasta US$ ${DOLARES.format(Math.ceil(usd * 100) / 100)}.`
