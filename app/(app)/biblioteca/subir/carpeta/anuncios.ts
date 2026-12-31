import type { Propuesta } from "@/lib/dominio/material-de-lote/propuesta"
import type { ArchivoRevisado } from "@/lib/navegador/revisar-carpeta"

// What a screen reader hears: a folder has hundreds of files, so progress is said by quarters and not one by one.
const cuarto = (hechos: number, total: number) => (total === 0 ? 0 : Math.floor((hechos * 4) / total) * 25)

const porCuartos = (inicio: string, nombre: string, hechos: number, total: number) => {
  const porciento = cuarto(hechos, total)
  // All done is not the end yet: how it ended has its own sentence.
  return porciento === 0 ? inicio : `${nombre}: ${Math.min(porciento, 75)}%.`
}

export const cuantosMateriales = (total: number) => (total === 1 ? "1 material" : `${total} materiales`)

export const anuncioDeRevision = (hechos: number, total: number): string =>
  porCuartos(
    `Revisando ${total === 1 ? "1 archivo" : `${total} archivos`} en tu dispositivo.`,
    "Revisión",
    hechos,
    total,
  )

const contar = (nombre: string, cuantos: number) => (cuantos > 0 ? [`${nombre}: ${cuantos}.`] : [])

export function anuncioDeRevisada({ listos, revisar, ya, fuera }: Propuesta<ArchivoRevisado>): string {
  const porRevisar = revisar.reduce((suma, { archivos }) => suma + archivos.length, 0)
  return [
    "Revisión lista.",
    `Listos para subir: ${listos.length}.`,
    ...contar("Por revisar", porRevisar),
    ...contar("Ya los subiste", ya.length),
    ...contar("No los voy a subir", fuera.length),
  ].join(" ")
}

export const anuncioDeSubida = (hechos: number, total: number): string =>
  porCuartos(`Subiendo ${cuantosMateriales(total)}.`, "Subida", hechos, total)

export function anuncioDeSubidaTerminada(cuenta: { total: number; faltan: number; fallidos: number }): string {
  const { total, faltan, fallidos } = cuenta
  return [
    `Terminó la subida: ${total - faltan} de ${cuantosMateriales(total)} en tu Biblioteca.`,
    ...contar("No se pudo subir", fallidos),
    ...contar("Por subir", faltan - fallidos),
  ].join(" ")
}
