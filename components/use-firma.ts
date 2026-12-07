"use client"

import { useRouter } from "next/navigation"
import { useEffect, useRef, useState, useTransition } from "react"
import { ERROR_SESION_VENCIDA, type Resultado } from "@/lib/acciones/resultado"
import { firmarConReintento, textoDeReintento } from "@/lib/dominio/firma-con-reintento"

const esperarDeVerdad = (ms: number) => new Promise<void>((listo) => setTimeout(listo, ms))

/**
 * The signing screens' `useAccion` (change 28b): the same pending state, error and sign-in on an ended session, plus
 * the retries of a signature whose request got no answer. While it retries the bar announces it (`anuncio`) and the
 * thumb stays at the end; after the last retry `caida` opens the dropped block. `esperar` is for tests.
 */
export function useFirma({ esperar = esperarDeVerdad }: { esperar?: (ms: number) => Promise<void> } = {}) {
  const router = useRouter()
  const [pendiente, empezar] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [anuncio, setAnuncio] = useState("")
  const [caida, setCaida] = useState(false)
  const ultima = useRef<(() => void) | null>(null)
  // Aborted when the screen goes away (she tapped «Volver» during a wait): no more tries, and an answer that still
  // comes neither navigates nor touches state, so it cannot pull her back to this piece or to sign in.
  const vida = useRef<AbortController | null>(null)
  useEffect(() => {
    const controlador = new AbortController()
    vida.current = controlador
    return () => controlador.abort()
  }, [])

  function firmar<T extends object>(
    accion: () => Promise<Resultado<T>>,
    alFirmar: (resultado: { ok: true } & T) => void,
  ) {
    const intentar = () => {
      setError(null)
      setCaida(false)
      setAnuncio("")
      const senal = vida.current?.signal
      empezar(async () => {
        const salida = await firmarConReintento(
          accion,
          (reintento) => setAnuncio(textoDeReintento(reintento)),
          esperar,
          senal,
        )
        if (salida.tipo === "cancelada" || senal?.aborted) return
        setAnuncio("")
        if (salida.tipo === "caida") {
          setCaida(true)
          return
        }
        const { resultado } = salida
        if (!resultado.ok) {
          if (resultado.error === ERROR_SESION_VENCIDA) router.push("/ingreso")
          else setError(resultado.error)
          return
        }
        alFirmar(resultado)
      })
    }
    ultima.current = intentar
    intentar()
  }

  return {
    pendiente,
    error,
    anuncio,
    caida,
    firmar,
    /** «Reintentar ahora»: the same signature, with its retries again. */
    reintentar: () => ultima.current?.(),
    /** «Volver a la pieza»: closes the block; the track is back, so sliding signs again. */
    cerrarCaida: () => setCaida(false),
  }
}

export type Firma = ReturnType<typeof useFirma>
