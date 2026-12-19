"use client"

import { useRouter } from "next/navigation"
import { useCallback, useRef, useState, useTransition } from "react"
import { Aviso } from "@/components/ui/aviso"
import { clasesDeBoton } from "@/components/ui/clases-de-boton"
import { ERROR_GENERICO, ERROR_SESION_VENCIDA, type Resultado } from "@/lib/acciones/resultado"
import {
  type EstadoDePregunta,
  lineaDeConfirmar,
  type PreguntaDeInteres,
  preguntaQueSeApaga,
  TEXTOS_DE_PREGUNTAS,
} from "@/lib/dominio/biblioteca/preguntas-de-interes"
import { NO_PUDE_GUARDAR_LA_CALIFICACION } from "@/lib/dominio/interes"
import { limiteDeAnclas, MAXIMO_DE_ANCLAS, TEXTOS_DE_ANCLA } from "@/lib/dominio/interes-con-peso"
import { NOMBRE_DE_RED } from "@/lib/dominio/pilares"
import { RUTA_DE_INGRESO } from "@/lib/sesion/rutas"
import { anclarTemaAccion, calificarTemaAccion, confirmarInteresAccion } from "../../acciones"
import { recordarRespuesta, useFocoDeRespuesta } from "./foco-de-respuesta"

const ESTADO_HECHO: Record<Exclude<EstadoDePregunta, "pendiente">, string> = {
  respondida: TEXTOS_DE_PREGUNTAS.respondida,
  anclada: TEXTOS_DE_PREGUNTAS.anclada,
  calificada: TEXTOS_DE_PREGUNTAS.calificada,
  no_esta: TEXTOS_DE_PREGUNTAS.noEsta,
}

// The confirmation is the long one: it takes the whole row, and the two ways out share the next.
const PRINCIPAL = clasesDeBoton({ tamano: "chico", className: "w-full sm:col-span-2" })
const SECUNDARIO = clasesDeBoton({ variante: "secundario", tamano: "chico", className: "w-full" })
const ENLACE = clasesDeBoton({ variante: "callado", tamano: "chico", className: "w-fit" })

/**
 * Change 3c: a fading «alto» in the weekly batch. «Sí, me sigue interesando» confirms (origen confirmacion); «Ya no
 * tanto» and «Ya no» rate medio and bajo with origen preguntas; «Anclar» anchors. The refresh brings it back done.
 */
export function TarjetaQueSeApaga({
  pregunta,
  ahora,
  anclasEnRed = 0,
}: {
  pregunta: PreguntaDeInteres
  ahora: number
  /** Anchors that apply in its network: at the limit the card says so instead of «Anclar». */
  anclasEnRed?: number
}) {
  const router = useRouter()
  const [ocupado, empezar] = useTransition()
  const [error, setError] = useState<string | null>(null)
  // Stable, or the toast's timer would start again on every render.
  const cerrarError = useCallback(() => setError(null), [])
  const estadoRef = useRef<HTMLParagraphElement>(null)
  useFocoDeRespuesta(pregunta, estadoRef)
  const idDelTitulo = `pregunta-${pregunta.posicion}`
  const tema = { temaId: pregunta.temaId, red: pregunta.red }

  function responder(accion: () => Promise<Resultado>) {
    // aria-disabled, not disabled: a disabled button drops her focus while the answer is saved.
    if (ocupado) return
    recordarRespuesta(pregunta)
    setError(null)
    empezar(async () => {
      let resultado: Resultado
      try {
        resultado = await accion()
      } catch (fallo) {
        console.error("No pude guardar la respuesta", fallo)
        resultado = { ok: false, error: ERROR_GENERICO }
      }
      if (resultado.ok) return
      if (resultado.error === ERROR_SESION_VENCIDA) {
        router.push(RUTA_DE_INGRESO)
        return
      }
      setError(resultado.error === ERROR_GENERICO ? NO_PUDE_GUARDAR_LA_CALIFICACION : resultado.error)
    })
  }

  return (
    <article
      aria-labelledby={idDelTitulo}
      className="grid h-full content-start gap-3 rounded-panel border border-hilo p-4"
    >
      <h2 id={idDelTitulo} className="text-cuerpo font-semibold text-tinta text-balance">
        {preguntaQueSeApaga(pregunta)}
      </h2>
      {pregunta.estado === "pendiente" ? (
        <>
          {pregunta.renovadoEn ? (
            <p className="text-meta text-apagado">{lineaDeConfirmar(pregunta.renovadoEn, ahora)}</p>
          ) : null}
          <div className="grid gap-2 sm:grid-cols-2">
            <button
              type="button"
              aria-disabled={ocupado || undefined}
              className={PRINCIPAL}
              onClick={() => responder(() => confirmarInteresAccion(tema))}
            >
              {TEXTOS_DE_PREGUNTAS.siSigue}
            </button>
            <button
              type="button"
              aria-disabled={ocupado || undefined}
              className={SECUNDARIO}
              onClick={() => responder(() => calificarTemaAccion({ ...tema, nivel: "medio", origen: "preguntas" }))}
            >
              {TEXTOS_DE_PREGUNTAS.yaNoTanto}
            </button>
            <button
              type="button"
              aria-disabled={ocupado || undefined}
              className={SECUNDARIO}
              onClick={() => responder(() => calificarTemaAccion({ ...tema, nivel: "bajo", origen: "preguntas" }))}
            >
              {TEXTOS_DE_PREGUNTAS.yaNo}
            </button>
          </div>
          {anclasEnRed >= MAXIMO_DE_ANCLAS ? (
            <p className="text-meta text-apagado">{limiteDeAnclas(pregunta.red)}</p>
          ) : (
            <button
              type="button"
              aria-disabled={ocupado || undefined}
              aria-label={`${TEXTOS_DE_ANCLA.anclar} en ${NOMBRE_DE_RED[pregunta.red]}`}
              className={ENLACE}
              onClick={() => responder(() => anclarTemaAccion(tema))}
            >
              {TEXTOS_DE_ANCLA.anclar}
            </button>
          )}
          {error ? <Aviso mensaje={error} alCerrar={cerrarError} /> : null}
        </>
      ) : (
        <p ref={estadoRef} tabIndex={-1} className="text-meta font-semibold text-tinta">
          {ESTADO_HECHO[pregunta.estado]}
        </p>
      )}
    </article>
  )
}
