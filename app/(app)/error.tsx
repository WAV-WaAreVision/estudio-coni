"use client"

import { ErrorDePantalla, type PropiedadesDeError } from "@/components/error-de-pantalla"
import { TEXTOS_DE_SISTEMA } from "@/lib/dominio/pantallas-de-sistema"

// Any app screen outside the Biblioteca that could not load (change 28a: it says what is safe and the way to Inicio).
export default function ErrorDeLaApp({ error, retry }: PropiedadesDeError) {
  return (
    <ErrorDePantalla
      error={error}
      titulo={TEXTOS_DE_SISTEMA.pantallaFallida}
      registro="Una pantalla no pudo cargar"
      reintentar={retry}
      calma={TEXTOS_DE_SISTEMA.nadaPerdido}
      irAInicio
    />
  )
}
