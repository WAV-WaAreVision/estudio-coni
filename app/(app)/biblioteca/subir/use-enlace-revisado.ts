"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import type { Revision } from "@/lib/acciones/enlace-de-audio"
import type { Resultado } from "@/lib/acciones/resultado"
import { revisarEnlaceAccion } from "../acciones"
import { pedir } from "./pedir"

/** She may still be typing the address. */
export const ESPERA_ANTES_DE_REVISAR_MS = 500

export type Respuesta = Resultado<{ revision: Revision }>

/** Looks at the link she pasted once she stops typing (change 8b); `null` when there is none to look at. */
export function useEnlaceRevisado(enlace: string | null) {
  const [visto, setVisto] = useState<{ enlace: string; respuesta: Respuesta | null } | null>(null)
  const enVuelo = useRef<{ enlace: string; respuesta: Promise<Respuesta> } | null>(null)

  const revisar = useCallback((cual: string): Promise<Respuesta> => {
    if (enVuelo.current?.enlace === cual) return enVuelo.current.respuesta
    const respuesta = pedir(() => revisarEnlaceAccion(cual)).then((llegada) => {
      // She pasted another link meanwhile: what this one is no longer matters.
      if (enVuelo.current?.enlace !== cual) return llegada
      // A failure is asked again on the next Subir.
      if (!llegada.ok) enVuelo.current = null
      setVisto({ enlace: cual, respuesta: llegada })
      return llegada
    })
    enVuelo.current = { enlace: cual, respuesta }
    setVisto({ enlace: cual, respuesta: null })
    return respuesta
  }, [])

  useEffect(() => {
    if (enlace === null) return
    const espera = setTimeout(() => void revisar(enlace), ESPERA_ANTES_DE_REVISAR_MS)
    return () => clearTimeout(espera)
  }, [enlace, revisar])

  const actual = enlace !== null && visto?.enlace === enlace ? visto : null
  return { revisando: actual !== null && actual.respuesta === null, respuesta: actual?.respuesta ?? null, revisar }
}
