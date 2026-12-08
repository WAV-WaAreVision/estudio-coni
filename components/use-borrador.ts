"use client"

import { useCallback, useEffect, useRef } from "react"
import { type Borrador, claveDeBorrador, ESPERA_DEL_BORRADOR_MS, mismoTexto } from "@/lib/dominio/borrador"

export interface OpcionesDeBorrador {
  /** A stable name per field: "guion", "idea-propia-gancho". */
  campo: string
  /** The record the field belongs to; "nuevo" (or "nuevo-<red>") in a create form. */
  id: string
  /** The field's current value. */
  valor: string
  /** The saved value ("" in a create form). */
  guardado: string
}

export interface BorradorDelCampo {
  /** After a save that answered ok: the draft is gone. */
  limpiar: () => void
}

/** Spec 28d: what she types in a long field survives an interruption, on this device, for 7 days. */
export function useBorrador({ campo, id, valor, guardado }: OpcionesDeBorrador): BorradorDelCampo {
  const clave = claveDeBorrador(campo, id)
  const valorActual = useRef(valor)
  const guardadoActual = useRef(guardado)
  const ultimoValor = useRef(valor)
  const base = useRef<string | null>(null)
  const temporizador = useRef<ReturnType<typeof setTimeout> | null>(null)

  // First, so the effects below and the timer read this render's values.
  useEffect(() => {
    valorActual.current = valor
    guardadoActual.current = guardado
  })

  const cancelar = useCallback(() => {
    if (temporizador.current === null) return
    clearTimeout(temporizador.current)
    temporizador.current = null
  }, [])

  const escribir = useCallback(() => {
    cancelar()
    const texto = valorActual.current
    const guardadoAhora = guardadoActual.current
    if (mismoTexto(texto, guardadoAhora)) {
      base.current = null
      window.localStorage.removeItem(clave)
      return
    }
    base.current ??= guardadoAhora
    const borrador: Borrador = { texto, en: Date.now(), base: base.current }
    window.localStorage.setItem(clave, JSON.stringify(borrador))
  }, [clave, cancelar])

  // Only a change she makes writes: the first render is what the screen brought.
  useEffect(() => {
    if (valor === ultimoValor.current) return
    ultimoValor.current = valor
    cancelar()
    temporizador.current = setTimeout(escribir, ESPERA_DEL_BORRADOR_MS)
  }, [valor, cancelar, escribir])

  // Leaving the page, the app or the screen must not lose the last second.
  useEffect(() => {
    const yaMismo = () => {
      if (temporizador.current !== null) escribir()
    }
    const alCambiarDeVista = () => {
      if (document.visibilityState === "hidden") yaMismo()
    }
    window.addEventListener("pagehide", yaMismo)
    document.addEventListener("visibilitychange", alCambiarDeVista)
    return () => {
      window.removeEventListener("pagehide", yaMismo)
      document.removeEventListener("visibilitychange", alCambiarDeVista)
      yaMismo()
    }
  }, [escribir])

  const limpiar = useCallback(() => {
    cancelar()
    base.current = null
    window.localStorage.removeItem(clave)
  }, [clave, cancelar])

  return { limpiar }
}
