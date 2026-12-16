"use client"

import { useEffect, useId, useRef, useState } from "react"
import { urlDelFragmentoAccion } from "@/app/(app)/biblioteca/acciones"
import { Boton } from "@/components/ui/boton"
import { clasesDeBoton } from "@/components/ui/clases-de-boton"
import { LineaDeError } from "@/components/ui/linea-de-error"
import { useAccion } from "@/components/use-accion"
import { enlaceAlSegundo } from "@/lib/dominio/biblioteca/youtube"
import {
  etiquetaDelMomento,
  finDelFragmento,
  type Momento,
  type MomentoParaEscuchar,
  TITULO_DE_ESCUCHAR,
} from "@/lib/dominio/escuchar"
import { cn } from "@/lib/utils"

// A row that starts tells the others, so one row plays at a time across the page.
const EMPIEZA = "conidolly:escuchar"

/** Change 5d-1: under the source line, one row per claim of the backing that can be heard. */
export function EscucharAntesDeFirmar({ momentos, className }: { momentos: readonly Momento[]; className?: string }) {
  const id = useId()
  if (momentos.length === 0) return null
  return (
    <section aria-labelledby={id} className={cn("grid gap-2", className)}>
      <h3 id={id} className="text-meta font-semibold text-tinta">
        {TITULO_DE_ESCUCHAR}
      </h3>
      <ul className="grid gap-1.5">
        {momentos.map((momento) => (
          <li key={momento.afirmacionId}>
            <FilaParaEscuchar clave={momento.afirmacionId} momento={momento} />
          </li>
        ))}
      </ul>
    </section>
  )
}

/** One moment: YouTube opens at the second in a new tab; a file plays inside the app, sound only. */
export function FilaParaEscuchar({ clave, momento }: { clave: string; momento: MomentoParaEscuchar }) {
  const etiqueta = etiquetaDelMomento(momento)
  if (momento.origen.tipo === "youtube") {
    const enlace = enlaceAlSegundo(momento.origen.enlace, momento.desde)
    if (enlace === null) return null
    return (
      <a
        href={enlace}
        target="_blank"
        rel="noopener noreferrer"
        className={clasesDeBoton({ variante: "callado", tamano: "chico" })}
      >
        {etiqueta}
      </a>
    )
  }
  return (
    <FragmentoDeArchivo
      clave={clave}
      materialId={momento.origen.materialId}
      desde={momento.desde}
      fin={finDelFragmento(momento)}
      etiqueta={etiqueta}
    />
  )
}

function FragmentoDeArchivo({
  clave,
  materialId,
  desde,
  fin,
  etiqueta,
}: {
  clave: string
  materialId: string
  desde: number
  fin: number
  etiqueta: string
}) {
  const audio = useRef<HTMLAudioElement>(null)
  const [controles, setControles] = useState(false)
  const pedido = useAccion()

  useEffect(() => {
    function alEmpezarOtra(evento: Event) {
      const elemento = audio.current
      // A row that never started has nothing to stop.
      if (evento instanceof CustomEvent && evento.detail !== clave && elemento?.hasAttribute("src")) elemento.pause()
    }
    window.addEventListener(EMPIEZA, alEmpezarOtra)
    return () => window.removeEventListener(EMPIEZA, alEmpezarOtra)
  }, [clave])

  // Leaving the screen stops the fragment and drops its signed file, so nothing keeps playing or downloading.
  useEffect(() => {
    const elemento = audio.current
    return () => {
      if (!elemento?.hasAttribute("src")) return
      elemento.pause()
      elemento.removeAttribute("src")
    }
  }, [])

  function sonar(url: string) {
    const elemento = audio.current
    if (!elemento) return
    window.dispatchEvent(new CustomEvent(EMPIEZA, { detail: clave }))
    // The media fragment starts and stops the file at the claim; the time check below stops it where it is ignored.
    elemento.src = `${url}#t=${desde},${fin}`
    // A browser that refuses to start sound after the link arrives (iOS, outside the tap) gets its own controls.
    elemento.play().catch(() => setControles(true))
  }

  function escuchar() {
    pedido.ejecutar(
      () => urlDelFragmentoAccion(materialId),
      ({ url }) => sonar(url),
    )
  }

  function alAvanzar() {
    const elemento = audio.current
    if (elemento && elemento.currentTime >= fin) elemento.pause()
  }

  return (
    <div className="grid gap-1">
      <Boton
        variante="callado"
        tamano="chico"
        cargando={pedido.pendiente}
        onClick={escuchar}
        className="justify-self-start"
      >
        {etiqueta}
      </Boton>
      <audio
        ref={audio}
        preload="none"
        controls={controles}
        onTimeUpdate={alAvanzar}
        className={controles ? "w-full" : "hidden"}
      >
        <track kind="captions" />
      </audio>
      {pedido.error ? <LineaDeError>{pedido.error}</LineaDeError> : null}
    </div>
  )
}
