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
// The last row she tapped: a link that arrives after she tapped another row is not played.
let ultimaTocada: string | null = null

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
  const [suena, setSuena] = useState(false)
  const pedido = useAccion()

  useEffect(() => {
    function alEmpezarOtra(evento: Event) {
      const elemento = audio.current
      // A row that never started has nothing to stop.
      if (!(evento instanceof CustomEvent) || evento.detail === clave) return
      setSuena(false)
      if (elemento?.hasAttribute("src")) elemento.pause()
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
    if (!elemento || ultimaTocada !== clave) return
    // The media fragment starts and stops the file at the claim; the time check below stops it where it is ignored.
    elemento.src = `${url}#t=${desde},${fin}`
    // A browser that refuses to start sound after the link arrives (iOS, outside the tap) gets its own controls.
    elemento.play().then(
      () => setSuena(true),
      () => setControles(true),
    )
  }

  function escuchar() {
    ultimaTocada = clave
    window.dispatchEvent(new CustomEvent(EMPIEZA, { detail: clave }))
    pedido.ejecutar(
      () => urlDelFragmentoAccion(materialId),
      ({ url }) => sonar(url),
    )
  }

  function alAvanzar() {
    const elemento = audio.current
    if (!elemento || elemento.currentTime < fin) return
    elemento.pause()
    setSuena(false)
    // With the player's own controls (iOS), play again replays the fragment instead of stopping at once.
    elemento.currentTime = desde
  }

  // Some browsers, iOS Safari among them, ignore the #t= fragment: start at the claim's second by hand.
  function alConocerElArchivo() {
    const elemento = audio.current
    if (elemento) elemento.currentTime = desde
  }

  return (
    <div className="grid gap-1">
      <div className="flex flex-wrap items-center gap-x-3">
        <Boton variante="callado" tamano="chico" cargando={pedido.pendiente} onClick={escuchar}>
          {etiqueta}
        </Boton>
        {/* Always there, so a screen reader hears «Sonando» when it appears. */}
        <p aria-live="polite" className="text-meta text-apagado">
          {suena ? "Sonando" : ""}
        </p>
      </div>
      <audio
        ref={audio}
        preload="none"
        controls={controles}
        onTimeUpdate={alAvanzar}
        onLoadedMetadata={alConocerElArchivo}
        onPlay={() => setSuena(true)}
        onPause={() => setSuena(false)}
        className={controles ? "w-full" : "hidden"}
      >
        {/* Only for the media-has-caption lint rule: a spoken fragment, there is no captions file. */}
        <track kind="captions" />
      </audio>
      {pedido.error ? <LineaDeError>{pedido.error}</LineaDeError> : null}
    </div>
  )
}
