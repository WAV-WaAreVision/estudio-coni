import { textoDeRango } from "@/lib/dominio/material-de-lote/palabras"
import { dolares } from "@/lib/formato"
import { type Avance, type EstadoDeLote, type MotivoDePausaDeLote, siguienteTope } from "./estado"

export const PALABRA_DE_LOTE: Record<EstadoDeLote, string> = {
  subiendo: "Subiendo",
  procesando: "Procesando",
  pausado: "En pausa",
  terminado: "Terminada",
  cancelado: "Cancelada",
}

export const tituloDeCarpeta = (autor: string): string => `Carpeta de ${autor}`
export const PREGUNTA_REINTENTAR_LOTE =
  "Vuelvo a procesar los que fallaron desde donde quedaron. Puede costar un poco más; los listos no se tocan."
export const CANCELADA = "Carpeta cancelada."
export const RECUPERADA = "La recuperé. Está en pausa: toca Seguir cuando quieras."
export const SIN_AGRUPAR = "Un tema se forma cuando varias ideas hablan de lo mismo."

const minuscula = (texto: string) => texto.charAt(0).toLowerCase() + texto.slice(1)

/** Keeps each figure on one line with its currency. */
export const sinPartirMontos = (texto: string): string => texto.replaceAll("US$ ", "US$\u00a0")

export function textoDeGasto({ gastado, min, max }: { gastado: number; min: number; max: number }): string {
  return `${dolares(gastado)} gastados. Estimado: ${minuscula(textoDeRango({ min, max }))}.`
}

export function textoDePausa(pausa: {
  motivo: MotivoDePausaDeLote
  gastado: number
  max: number
  enProceso: number
}): string {
  if (pausa.motivo === "desvio")
    return [
      `Esta carpeta ya costó ${dolares(pausa.gastado)} y el máximo estimado era ${dolares(pausa.max)}.`,
      `Si sigo, te vuelvo a preguntar cuando pase de ${dolares(siguienteTope(pausa.gastado, pausa.max))}.`,
    ].join(" ")
  const terminando = pausa.enProceso > 0 ? " Termino el paso que ya empecé y no sigo." : ""
  return `En pausa.${terminando} Lo que ya pagaste queda guardado.`
}

export function preguntaDeCancelar({ listos, porBorrar }: { listos: number; porBorrar: number }): string {
  const seBorra =
    porBorrar === 0
      ? "Dejo de subir esta carpeta."
      : porBorrar === 1
        ? "Borro el material que no terminó y se pierde lo que ya costó."
        : `Borro los ${porBorrar} materiales que no terminaron y se pierde lo que ya costaron.`
  if (listos === 0) return seBorra
  const seQueda = listos === 1 ? "El que está listo se queda" : `Los ${listos} listos se quedan`
  return `${seBorra} ${seQueda} en tu Biblioteca.`
}

/** What of the folder is not in the list of materials: one line each, none when there is nothing to say. */
export function textoDeResumen(lote: {
  repetidos: number
  archivos: number
  sinSubir: number
  /** The tab closed before it could say how many were missing. */
  subidaCortada?: boolean
}): string[] {
  const lineas: string[] = []
  if (lote.repetidos > 0)
    lineas.push(
      `${lote.repetidos} de ${lote.repetidos + lote.archivos} ya ${lote.repetidos === 1 ? "estaba" : "estaban"} en tu Biblioteca.`,
    )
  if (lote.sinSubir > 0)
    lineas.push(lote.sinSubir === 1 ? "1 no se pudo subir." : `${lote.sinSubir} no se pudieron subir.`)
  if (lote.subidaCortada) lineas.push("La subida se cortó: puede que falten archivos.")
  return lineas
}

/** «12 de 40 listos» and, only when there are some, the rest: for the list and the Biblioteca's line. */
export function avanceEnPalabras({ listos, total, conProblemas }: Avance): string {
  const problemas = conProblemas > 0 ? ` · ${conProblemas} con problemas` : ""
  return `${listos} de ${total} ${total === 1 ? "listo" : "listos"}${problemas}`
}
