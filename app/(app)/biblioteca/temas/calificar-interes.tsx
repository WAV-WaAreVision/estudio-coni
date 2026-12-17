"use client"

import { useRouter } from "next/navigation"
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, useTransition } from "react"
import { Chip } from "@/components/chip"
import { Aviso } from "@/components/ui/aviso"
import { ERROR_GENERICO, ERROR_SESION_VENCIDA, type Resultado } from "@/lib/acciones/resultado"
import { ZONA_DE_LA_BIBLIOTECA } from "@/lib/dominio/biblioteca/fechas"
import {
  anuncioDeInteres,
  type Calificacion,
  etiquetaDeInteres,
  lineaDeCalificacion,
  NIVELES_DE_INTERES,
  type NivelDeInteres,
  type NivelGuardado,
  NO_PUDE_GUARDAR_LA_CALIFICACION,
  NOMBRE_DE_NIVEL,
  QUITASTE_TU_CALIFICACION,
  siguienteNivel,
  TEMA_NO_DISPONIBLE,
} from "@/lib/dominio/interes"
import { type Adivinanza, lineaDeAdivinanza } from "@/lib/dominio/interes-adivinado"
import type { Red } from "@/lib/dominio/pilares"
import { RUTA_DE_INGRESO } from "@/lib/sesion/rutas"
import { calificarTemaAccion } from "../acciones"
import { type AvisoDeInteres, useAvisosDeInteres } from "./avisos-de-interes"
import { LineaDeAdivinanza } from "./linea-de-adivinanza"

interface Propiedades {
  temaId: string
  red: Red
  calificacion: Calificacion | null
  /** The small line «Lo calificaste el 16-12» / «Sin calificar» (topic page and side panel). */
  conFecha?: boolean
  /** In a table row: the topic's name joins the group's label, so each row's group is told apart. */
  nombreDelTema?: string
  /** Change 3b: the guess for an unrated topic, shown under the buttons until she rates. */
  adivinanza?: Adivinanza | null
  /** Also «Sin adivinar» (side panel and topic page). */
  adivinanzaCompleta?: boolean
  /** Change 3b: «preguntas» on the weekly page; elsewhere the action's default («temas»). */
  origen?: "preguntas"
}

interface Mostrado {
  nivel: NivelDeInteres | null
  creadaEn: string | null
}

const desde = (calificacion: Calificacion | null): Mostrado => ({
  nivel: calificacion?.nivel ?? null,
  creadaEn: calificacion?.creadaEn ?? null,
})

/**
 * Change 3a: «Alto», «Medio», «Bajo» for one topic in one network. Optimistic: the mark moves at once and goes back if
 * the server refuses. The marked button removes the rating, with «Deshacer» in the toast. Inside `AvisosDeInteres` (the
 * Temas list) the toast is the list's; elsewhere it is this control's own. Callers key it by topic and network, so a
 * reused control never carries one topic's state to another.
 */
export function CalificarInteres({
  temaId,
  red,
  calificacion,
  conFecha = false,
  nombreDelTema,
  adivinanza = null,
  adivinanzaCompleta = false,
  origen,
}: Propiedades) {
  const router = useRouter()
  const [, empezar] = useTransition()
  const [mostrado, setMostrado] = useState<Mostrado>(() => desde(calificacion))
  const host = useAvisosDeInteres()
  const [aviso, setAviso] = useState<AvisoDeInteres | null>(null)
  const [anuncio, setAnuncio] = useState("")
  // What the server last accepted: a refusal goes back here.
  const confirmado = useRef<Mostrado>(desde(calificacion))
  // Each tap is numbered: an answer to an older one never overrides what a newer one did on screen.
  const vez = useRef(0)
  const vezConfirmada = useRef(0)
  const pendientes = useRef(0)
  const cerrarAviso = useCallback(() => setAviso(null), [])
  const raiz = useRef<HTMLDivElement>(null)
  // A layout cleanup runs while the row is still in the document: if her focus is in it, the list takes it over.
  useLayoutEffect(() => {
    const nodo = raiz.current
    return () => {
      if (host && nodo?.contains(document.activeElement)) host.soltoElFoco()
    }
  }, [host])
  const nivelDelServidor = calificacion?.nivel ?? null
  const fechaDelServidor = calificacion?.creadaEn ?? null

  // The server's rating wins once none of her taps is on its way (another tab, a merge, the refresh after saving).
  useEffect(() => {
    if (pendientes.current > 0) return
    const delServidor = { nivel: nivelDelServidor, creadaEn: fechaDelServidor }
    confirmado.current = delServidor
    setMostrado(delServidor)
  }, [nivelDelServidor, fechaDelServidor])

  function guardar(nivel: NivelGuardado, alGuardar?: (anterior: NivelDeInteres | null) => void) {
    const anterior = mostrado.nivel
    const esta = ++vez.current
    pendientes.current += 1
    const nuevo: Mostrado =
      nivel === "sin" ? { nivel: null, creadaEn: null } : { nivel, creadaEn: new Date().toISOString() }
    setMostrado(nuevo)
    if (host) host.olvidar({ temaId, red })
    else setAviso(null)
    anunciar(anuncioDeInteres(red, nuevo.nivel))
    empezar(async () => {
      let resultado: Resultado
      try {
        resultado = await calificarTemaAccion({ temaId, red, nivel, ...(origen ? { origen } : {}) })
      } catch (fallo) {
        // A rejected action (the network, the server) must roll the mark back, not freeze it or break the screen.
        console.error("No pude guardar la calificación", fallo)
        resultado = { ok: false, error: ERROR_GENERICO }
      } finally {
        pendientes.current -= 1
      }
      if (resultado.ok && esta > vezConfirmada.current) {
        vezConfirmada.current = esta
        confirmado.current = nuevo
      }
      if (esta !== vez.current) return
      if (resultado.ok) {
        alGuardar?.(anterior)
        return
      }
      setMostrado(confirmado.current)
      anunciar(anuncioDeInteres(red, confirmado.current.nivel))
      if (resultado.error === ERROR_SESION_VENCIDA) {
        router.push(RUTA_DE_INGRESO)
        return
      }
      avisar({ texto: resultado.error === TEMA_NO_DISPONIBLE ? TEMA_NO_DISPONIBLE : NO_PUDE_GUARDAR_LA_CALIFICACION })
    })
  }

  // Under the list's host only its region speaks: one announcement, which outlives a row the filter drops.
  function anunciar(texto: string) {
    if (host) host.anunciar(texto)
    else setAnuncio(texto)
  }

  function avisar(nuevo: AvisoDeInteres) {
    if (host) host.avisar(nuevo)
    else setAviso(nuevo)
  }

  function tocar(nivel: NivelDeInteres) {
    const siguiente = siguienteNivel(mostrado.nivel, nivel)
    guardar(siguiente, (anterior) => {
      if (siguiente === "sin" && anterior !== null) {
        avisar({ texto: QUITASTE_TU_CALIFICACION, deshacer: { temaId, red, nivel: anterior } })
      }
    })
  }

  const deshacer = aviso?.deshacer
  const idDeLaAdivinanza = useId()
  const conAdivinanza = mostrado.nivel === null && adivinanza !== null
  // The group is described by the guess's line while it shows, so it is heard with the buttons.
  const describeElGrupo = conAdivinanza && lineaDeAdivinanza(adivinanza, red, { completa: adivinanzaCompleta }) !== null
  return (
    <div ref={raiz} className="grid gap-1.5">
      <fieldset
        aria-label={nombreDelTema ? `${etiquetaDeInteres(red)}: ${nombreDelTema}` : etiquetaDeInteres(red)}
        aria-describedby={describeElGrupo ? idDeLaAdivinanza : undefined}
        className="m-0 grid min-w-0 grid-cols-3 gap-2 border-0 p-0"
      >
        {NIVELES_DE_INTERES.map((nivel) => (
          <Chip
            key={nivel}
            presionado={mostrado.nivel === nivel}
            conCheck={false}
            onClick={() => tocar(nivel)}
            className="w-full px-2"
          >
            {NOMBRE_DE_NIVEL[nivel]}
          </Chip>
        ))}
      </fieldset>
      {conAdivinanza ? (
        <LineaDeAdivinanza id={idDeLaAdivinanza} adivinanza={adivinanza} red={red} completa={adivinanzaCompleta} />
      ) : null}
      {conFecha ? (
        <p className="text-meta text-apagado">{lineaDeCalificacion(mostrado.creadaEn, ZONA_DE_LA_BIBLIOTECA)}</p>
      ) : null}
      {host ? null : (
        <p className="sr-only" aria-live="polite">
          {anuncio}
        </p>
      )}
      {aviso ? (
        <Aviso
          mensaje={aviso.texto}
          alCerrar={cerrarAviso}
          enfocarDeshacer={deshacer !== undefined}
          alDeshacer={deshacer ? () => guardar(deshacer.nivel) : undefined}
        />
      ) : null}
    </div>
  )
}
