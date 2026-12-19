"use client"

import { useEffect, useRef } from "react"
import {
  type EstadoDePregunta,
  type PreguntaDeInteres,
  preguntaDe,
  TEXTOS_DE_PREGUNTAS,
} from "@/lib/dominio/biblioteca/preguntas-de-interes"
import { CalificarInteres } from "../calificar-interes"

const ESTADO_HECHO: Record<Exclude<EstadoDePregunta, "pendiente">, string> = {
  respondida: TEXTOS_DE_PREGUNTAS.respondida,
  calificada: TEXTOS_DE_PREGUNTAS.calificada,
  anclada: TEXTOS_DE_PREGUNTAS.anclada,
  no_esta: TEXTOS_DE_PREGUNTAS.noEsta,
}

// A card she answered here comes back done once the page refreshes, remounted under a new key: it takes the focus on its
// state line (as in the label batch, 6c-2). Module state, because the card that acted is gone by then; it expires so a
// later visit never takes it.
let respuestaPendiente: { posicion: number; temaId: string; hasta: number } | null = null
const VIDA_DEL_FOCO_MS = 10_000

/**
 * Change 3b: one weekly question, «¿Te interesa X en LinkedIn?», with the guess and the 3a buttons. Answering writes a
 * normal rating with origen «preguntas»; the refresh brings the card back «Respondida».
 */
export function TarjetaDePregunta({ pregunta }: { pregunta: PreguntaDeInteres }) {
  const idDelTitulo = `pregunta-${pregunta.posicion}`
  const estadoRef = useRef<HTMLParagraphElement>(null)

  // biome-ignore lint/correctness/useExhaustiveDependencies: only on mount, when a card that just became done appears.
  useEffect(() => {
    const pendiente = respuestaPendiente
    if (pregunta.estado !== "respondida" || !pendiente || pendiente.hasta < Date.now()) return
    if (pendiente.posicion !== pregunta.posicion || pendiente.temaId !== pregunta.temaId) return
    respuestaPendiente = null
    estadoRef.current?.focus()
  }, [])

  function recordarRespuesta() {
    respuestaPendiente = { posicion: pregunta.posicion, temaId: pregunta.temaId, hasta: Date.now() + VIDA_DEL_FOCO_MS }
  }

  return (
    <article
      aria-labelledby={idDelTitulo}
      className="grid h-full content-start gap-3 rounded-panel border border-hilo p-4"
    >
      <h2 id={idDelTitulo} className="text-cuerpo font-semibold text-tinta text-balance">
        {preguntaDe(pregunta)}
      </h2>
      {pregunta.estado === "pendiente" ? (
        // A tap or a key on any of the buttons: if it saves, the card that comes back done takes the focus.
        <div onClickCapture={recordarRespuesta}>
          <CalificarInteres
            temaId={pregunta.temaId}
            red={pregunta.red}
            calificacion={null}
            nombreDelTema={pregunta.nombre}
            adivinanza={pregunta.adivinanza}
            adivinanzaCompleta
            origen="preguntas"
          />
        </div>
      ) : (
        <p ref={estadoRef} tabIndex={-1} className="text-meta font-semibold text-tinta">
          {ESTADO_HECHO[pregunta.estado]}
        </p>
      )}
    </article>
  )
}
