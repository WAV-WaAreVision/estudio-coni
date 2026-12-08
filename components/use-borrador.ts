"use client"

import { type RefObject, useCallback, useEffect, useRef, useState } from "react"
import {
  type Borrador,
  type BorradorVigente,
  borradorVencido,
  borradorVigente,
  claveDeBorrador,
  ESPERA_DEL_BORRADOR_MS,
  leerBorrador,
  mismoTexto,
  PREFIJO_DEL_BORRADOR,
} from "@/lib/dominio/borrador"

export interface OpcionesDeBorrador {
  /** A stable name per field: "guion", "idea-propia-gancho". */
  campo: string
  /** The record the field belongs to; "nuevo" (or "nuevo-<red>") in a create form. */
  id: string
  /** The field's current value. */
  valor: string
  /** The saved value ("" in a create form). */
  guardado: string
  /** The box «Usarlo» fills: it gets the focus, the cursor at the end. */
  caja?: RefObject<HTMLTextAreaElement | null>
}

export interface BorradorDelCampo {
  /** What came back from an interruption, until she uses or discards it. */
  recuperado: BorradorVigente | null
  /** Hands the draft's text to the screen (which sets its field) and hides the notice. Never saves. */
  usar: () => string
  /** Forgets the draft and hides the notice. */
  descartar: () => void
  /** After a save that answered ok: the draft is gone. */
  limpiar: () => void
  /**
   * After a save that answered ok, for a box that stays editable while it saves: clears only if the box still holds
   * `enviado`. Otherwise what she typed meanwhile becomes the draft, on `guardadoAhora` (the field's saved value
   * after this save; `enviado` unless the field saves elsewhere). Says whether it cleared.
   */
  limpiarSiSigue: (enviado: string, guardadoAhora?: string) => boolean
}

/** Old drafts of any field go when any field mounts: a few keys, read once. */
function barrerBorradores(almacen: Storage, ahora: number): void {
  const viejas: string[] = []
  for (let indice = 0; indice < almacen.length; indice++) {
    const clave = almacen.key(indice)
    if (clave === null || !clave.startsWith(PREFIJO_DEL_BORRADOR)) continue
    const borrador = leerBorrador(almacen.getItem(clave))
    if (borrador === null || borradorVencido(borrador, ahora)) viejas.push(clave)
  }
  for (const clave of viejas) almacen.removeItem(clave)
}

/** Spec 28d: what she types in a long field survives an interruption, on this device, for 7 days. */
export function useBorrador({ campo, id, valor, guardado, caja }: OpcionesDeBorrador): BorradorDelCampo {
  const clave = claveDeBorrador(campo, id)
  const [recuperado, setRecuperado] = useState<BorradorVigente | null>(null)
  const [enfocar, setEnfocar] = useState(false)
  const valorActual = useRef(valor)
  const guardadoActual = useRef(guardado)
  const ultimoValor = useRef(valor)
  const base = useRef<string | null>(null)
  const leido = useRef<Borrador | null>(null)
  // While the notice shows she has not decided: the wait does not overwrite what came back. Leaving does (below).
  const decidiendo = useRef(false)
  // What the box showed when the notice appeared: leaving with only that is not new work.
  const valorAlAvisar = useRef<string | null>(null)
  const temporizador = useRef<ReturnType<typeof setTimeout> | null>(null)
  const avisado = useRef(false)

  // Storage is a convenience: a private window, a full quota or blocked site data must never break the field. The
  // failure is logged once per mount and the field goes on without drafts.
  const conAlmacen = useCallback(function conAlmacen<T>(trabajo: (almacen: Storage) => T, siFalla: T): T {
    try {
      return trabajo(window.localStorage)
    } catch (error) {
      if (!avisado.current) {
        avisado.current = true
        console.error("No pude usar el borrador de este dispositivo", error)
      }
      return siFalla
    }
  }, [])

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
    if (decidiendo.current) return
    const texto = valorActual.current
    const guardadoAhora = guardadoActual.current
    if (mismoTexto(texto, guardadoAhora)) {
      base.current = null
      conAlmacen((almacen) => almacen.removeItem(clave), undefined)
      return
    }
    base.current ??= guardadoAhora
    const borrador: Borrador = { texto, en: Date.now(), base: base.current }
    conAlmacen((almacen) => almacen.setItem(clave, JSON.stringify(borrador)), undefined)
  }, [clave, cancelar, conAlmacen])

  // Her latest work wins: leaving while the notice shows keeps what she typed since, on the read draft's base. The
  // notice stays as it is in this mount (she still decides on what she saw).
  const guardarMientrasDecide = useCallback(() => {
    const borradorLeido = leido.current
    if (!decidiendo.current || borradorLeido === null) return
    const texto = valorActual.current
    if (mismoTexto(texto, guardadoActual.current)) return
    if (valorAlAvisar.current !== null && mismoTexto(texto, valorAlAvisar.current)) return
    const borrador: Borrador = { texto, en: Date.now(), base: borradorLeido.base }
    conAlmacen((almacen) => almacen.setItem(clave, JSON.stringify(borrador)), undefined)
  }, [clave, conAlmacen])

  // Once per field: what an interruption left. Not on every render: she decides once.
  useEffect(() => {
    decidiendo.current = false
    leido.current = null
    base.current = null
    const ahora = Date.now()
    conAlmacen((almacen) => barrerBorradores(almacen, ahora), undefined)
    const crudo = conAlmacen((almacen) => almacen.getItem(clave), null)
    const borrador = leerBorrador(crudo)
    const vigente = borradorVigente(borrador, guardadoActual.current, ahora)
    if (vigente !== null && borrador !== null) {
      leido.current = borrador
      decidiendo.current = true
      valorAlAvisar.current = valorActual.current
      setRecuperado(vigente)
      return
    }
    setRecuperado(null)
    if (crudo !== null) conAlmacen((almacen) => almacen.removeItem(clave), undefined)
  }, [clave, conAlmacen])

  // Only a change she makes writes: the first render is what the screen brought.
  useEffect(() => {
    if (valor === ultimoValor.current) return
    ultimoValor.current = valor
    if (decidiendo.current) return
    cancelar()
    temporizador.current = setTimeout(escribir, ESPERA_DEL_BORRADOR_MS)
  }, [valor, cancelar, escribir])

  // Leaving the page, the app or the screen must not lose the last second.
  useEffect(() => {
    const yaMismo = () => {
      if (decidiendo.current) guardarMientrasDecide()
      else if (temporizador.current !== null) escribir()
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
  }, [escribir, guardarMientrasDecide])

  // After the commit that put the text in the box (the box may mount in that same commit).
  useEffect(() => {
    if (!enfocar) return
    setEnfocar(false)
    const elemento = caja?.current
    if (!elemento) return
    elemento.focus()
    elemento.setSelectionRange(elemento.value.length, elemento.value.length)
  }, [enfocar, caja])

  const usar = useCallback(() => {
    const texto = leido.current?.texto ?? ""
    // The draft keeps the saved text she started from: a later write must still say it is from an older text.
    base.current = leido.current?.base ?? null
    leido.current = null
    decidiendo.current = false
    setRecuperado(null)
    setEnfocar(true)
    return texto
  }, [])

  const descartar = useCallback(() => {
    leido.current = null
    base.current = null
    decidiendo.current = false
    setRecuperado(null)
    // What she typed while the notice showed is now the draft (or nothing, if it is the saved text).
    escribir()
  }, [escribir])

  const limpiar = useCallback(() => {
    cancelar()
    leido.current = null
    base.current = null
    decidiendo.current = false
    setRecuperado(null)
    conAlmacen((almacen) => almacen.removeItem(clave), undefined)
  }, [clave, cancelar, conAlmacen])

  const limpiarSiSigue = useCallback(
    (enviado: string, guardadoAhora: string = enviado) => {
      if (valorActual.current === enviado) {
        limpiar()
        return true
      }
      // Leaving while deciding already keeps her latest work: the notice stays hers to answer.
      if (decidiendo.current) return false
      // Written now, not on the timer: `guardado` may reach this hook only after revalidation, and the draft must
      // not say it is from an older text when it sits on top of what she just saved.
      cancelar()
      base.current = guardadoAhora
      const borrador: Borrador = { texto: valorActual.current, en: Date.now(), base: guardadoAhora }
      conAlmacen((almacen) => almacen.setItem(clave, JSON.stringify(borrador)), undefined)
      return false
    },
    [clave, cancelar, conAlmacen, limpiar],
  )

  return { recuperado, usar, descartar, limpiar, limpiarSiSigue }
}
