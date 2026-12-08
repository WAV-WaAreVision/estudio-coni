"use client"

import { catchError, type ErrorInfo } from "next/error"
import { useEffect } from "react"

export const SIN_SUGERENCIAS = "No pude cargar las sugerencias de esta semana. Igual puedes elegir tus temas."

/** The panel's own boundary: one calm line where the suggestions would go, and the error in the console for WAV. */
function SinSugerencias(_props: Record<string, unknown>, { error }: ErrorInfo) {
  useEffect(() => {
    console.error("Las sugerencias del Taller no pudieron cargar", error)
  }, [error])
  return <p className="text-cuerpo text-apagado">{SIN_SUGERENCIAS}</p>
}

export const IslaDeSugerencias = catchError(SinSugerencias)
