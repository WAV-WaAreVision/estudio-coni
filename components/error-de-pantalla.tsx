"use client"

import { type ReactNode, useEffect, useState } from "react"
import { avisarErrorDePantallaAccion } from "@/app/(app)/acciones-avisar"
import { Boton } from "@/components/ui/boton"
import { clasesDeBoton } from "@/components/ui/clases-de-boton"
import { LineaDeEstado } from "@/components/ui/linea-de-estado"
import { TEXTO_LE_AVISE } from "@/lib/dominio/avisar-a-federico"
import { TEXTOS_DE_SISTEMA } from "@/lib/dominio/pantallas-de-sistema"

/** What an error.tsx receives from Next 16.4: `retry` became stable in 16.3 and `unstable_retry` is no longer passed. */
export interface PropiedadesDeError {
  error: Error & { digest?: string }
  reset: () => void
  retry: () => void
}

interface Propiedades {
  error: Error & { digest?: string }
  titulo: ReactNode
  /** The line WAV reads in the console, next to the error. */
  registro: string
  reintentar: () => void
  /** What is safe despite the error, said under it (change 28a). */
  calma?: string
  /** «Ir a Inicio» under the retry (change 28a). */
  irAInicio?: boolean
}

// A screen that could not load says why in one sentence and offers the way forward (brandkit 9.6). "Intentar de
// nuevo" uses retry, which fetches the segment again: reset() alone re-renders the same failed server read.
export function ErrorDePantalla({ error, titulo, registro, reintentar, calma, irAInicio = false }: Propiedades) {
  // The error WAV's email went out for: a retry that fails again brings a new error, told (or not) on its own.
  const [avisadoDe, setAvisadoDe] = useState<Error | null>(null)
  const avisado = avisadoDe === error

  useEffect(() => {
    console.error(registro, error)
  }, [registro, error])

  // Issue 111: WAV hears about it without her doing anything; the screen says so only once the email went out. When it
  // cannot go out (often the same lost connection), she still has the retry and WAV still has the log above.
  useEffect(() => {
    let vigente = true
    avisarErrorDePantallaAccion(error.digest ? { registro, digest: error.digest } : { registro })
      .then((resultado) => {
        if (!resultado.ok) console.error("No pude avisarle a WAV de esta pantalla", resultado.error)
        else if (vigente) setAvisadoDe(error)
      })
      .catch((falla: unknown) => console.error("No pude avisarle a WAV de esta pantalla", falla))
    return () => {
      vigente = false
    }
  }, [registro, error])

  return (
    <div className="grid gap-4">
      <LineaDeEstado
        tipo="error"
        titulo={<strong className="font-semibold">{titulo}</strong>}
        tituloEnTinta
        detalle={
          avisado ? `${TEXTOS_DE_SISTEMA.puedeSerLaConexion} ${TEXTO_LE_AVISE}` : TEXTOS_DE_SISTEMA.puedeSerLaConexion
        }
      />
      {calma ? <p className="text-cuerpo">{calma}</p> : null}
      <Boton variante="secundario" onClick={reintentar}>
        {TEXTOS_DE_SISTEMA.intentarDeNuevo}
      </Boton>
      {irAInicio ? (
        // A full load, not a client navigation: whatever broke this screen does not come along to Inicio.
        <a href="/" className={clasesDeBoton({ variante: "callado" })}>
          {TEXTOS_DE_SISTEMA.irAInicio}
        </a>
      ) : null}
    </div>
  )
}
