"use client"

import { useEffect, useId, useRef, useState } from "react"
import { Aviso } from "@/components/ui/aviso"
import { Boton } from "@/components/ui/boton"
import { ConfirmacionEnLinea } from "@/components/ui/confirmacion-en-linea"
import { LineaDeBloqueo } from "@/components/ui/linea-de-bloqueo"
import { LineaDeError } from "@/components/ui/linea-de-error"
import { useAccion } from "@/components/use-accion"
import { useRedibujar } from "@/components/use-redibujar"
import { type Avance, accionesDeLote, type EstadoDeLote } from "@/lib/dominio/lotes/estado"
import { CANCELADA, PREGUNTA_REINTENTAR_LOTE, preguntaDeCancelar, RECUPERADA } from "@/lib/dominio/lotes/palabras"
import { BotonQuePregunta } from "../boton-que-pregunta"
import {
  cancelarLoteAccion,
  deshacerCancelacionAccion,
  pausarLoteAccion,
  reintentarLoteAccion,
  seguirLoteAccion,
} from "./acciones"

/** Where the focus lands when what held it goes away. */
export const ID_DEL_TITULO_DE_CARPETA = "titulo-de-carpeta"

/** What held the focus may have gone: then it goes to the title instead of falling to the page. */
function enfocarTituloSiSePerdio(): void {
  const activo = document.activeElement
  if (activo === null || activo === document.body)
    document.getElementById(ID_DEL_TITULO_DE_CARPETA)?.focus({ preventScroll: true })
}

interface Propiedades {
  loteId: string
  estado: EstadoDeLote
  avance: Avance
  /** How many the cancellation would delete. */
  porBorrar: number
  /** The Biblioteca's pause text while a provider is paused: what spends closes with it. */
  pausa: string | null
}

/** What she can do with the folder now. Always mounted, so the toast of a cancellation outlives its buttons. */
export function AccionesDeCarpeta({ loteId, estado, avance, porBorrar, pausa }: Propiedades) {
  const idDeLaPausa = useId()
  const { pendiente, error, ejecutar } = useAccion()
  const redibujar = useRedibujar()
  const [aviso, setAviso] = useState<{ mensaje: string; conDeshacer: boolean } | null>(null)
  const puede = accionesDeLote(estado, avance.conProblemas)
  const cerrada = puede.seguir && pausa !== null
  // The button of this block that holds the focus. A redraw may take it away; one she only tapped never held it.
  const enfocado = useRef<Element | null>(null)
  useEffect(() => {
    if (enfocado.current === null || enfocado.current.isConnected) return
    enfocado.current = null
    enfocarTituloSiSePerdio()
  })
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: it only remembers which of its buttons holds the focus.
    <div
      className="grid justify-items-start gap-3 empty:hidden"
      onFocus={(evento) => {
        enfocado.current = evento.target
      }}
      onBlur={() => {
        enfocado.current = null
      }}
    >
      {/* One button that changes its word, so the focus stays on it. */}
      {puede.pausar || puede.seguir ? (
        <Boton
          variante={puede.seguir ? "primario" : "secundario"}
          cargando={pendiente}
          deshabilitado={cerrada}
          aria-describedby={cerrada ? idDeLaPausa : undefined}
          onClick={() =>
            ejecutar(() => (puede.seguir ? seguirLoteAccion(loteId) : pausarLoteAccion(loteId)), redibujar, redibujar)
          }
        >
          {puede.seguir ? "Seguir" : "Pausar"}
        </Boton>
      ) : null}
      {pausa !== null && (puede.seguir || puede.reintentar) ? (
        <LineaDeBloqueo id={idDeLaPausa}>{pausa}</LineaDeBloqueo>
      ) : null}
      {error ? <LineaDeError>{error}</LineaDeError> : null}
      {puede.reintentar ? (
        <BotonQuePregunta
          etiqueta="Reintentar los que fallaron"
          pregunta={PREGUNTA_REINTENTAR_LOTE}
          confirmar="Sí, reintentar"
          alConfirmar={() => reintentarLoteAccion(loteId)}
          deshabilitado={pausa !== null}
          idDeLaRazon={idDeLaPausa}
        />
      ) : null}
      {puede.cancelar ? (
        <CancelarCarpeta
          loteId={loteId}
          pregunta={preguntaDeCancelar({ listos: avance.listos, porBorrar })}
          alCancelar={(borrados) => {
            setAviso({ mensaje: CANCELADA, conDeshacer: borrados > 0 })
            redibujar()
          }}
        />
      ) : null}
      {aviso ? (
        <AvisoDeCarpeta
          key={aviso.mensaje}
          loteId={loteId}
          {...aviso}
          alDeshecho={(mensaje) => {
            setAviso({ mensaje, conDeshacer: false })
            redibujar()
          }}
          alCerrar={() => setAviso(null)}
        />
      ) : null}
    </div>
  )
}

function CancelarCarpeta({
  loteId,
  pregunta,
  alCancelar,
}: {
  loteId: string
  pregunta: string
  alCancelar: (borrados: number) => void
}) {
  const boton = useRef<HTMLButtonElement>(null)
  const [preguntando, setPreguntando] = useState(false)
  const [devolverFoco, setDevolverFoco] = useState(false)
  const { pendiente, error, ejecutar, limpiarError } = useAccion()

  useEffect(() => {
    if (!devolverFoco || preguntando) return
    boton.current?.focus()
    setDevolverFoco(false)
  }, [devolverFoco, preguntando])

  if (!preguntando)
    return (
      <Boton ref={boton} variante="callado" onClick={() => setPreguntando(true)}>
        Cancelar la carpeta
      </Boton>
    )
  return (
    <ConfirmacionEnLinea
      trato="destructivo"
      pregunta={pregunta}
      confirmar="Sí, cancelar"
      volver="No, volver"
      cargando={pendiente}
      error={error}
      alConfirmar={() =>
        ejecutar(
          () => cancelarLoteAccion(loteId),
          ({ borrados }) => {
            // The redraw takes a moment: if she undoes before it, the question must not still be open.
            setPreguntando(false)
            alCancelar(borrados)
          },
        )
      }
      alVolver={() => {
        limpiarError()
        setPreguntando(false)
        setDevolverFoco(true)
      }}
    />
  )
}

/** «Carpeta cancelada.» with «Deshacer» while it can be undone, then how that went. */
function AvisoDeCarpeta({
  loteId,
  mensaje,
  conDeshacer,
  alDeshecho,
  alCerrar,
}: {
  loteId: string
  mensaje: string
  conDeshacer: boolean
  alDeshecho: (mensaje: string) => void
  alCerrar: () => void
}) {
  const { pendiente, error, ejecutar } = useAccion()
  // Its «Deshacer», or the question it replaced, held the focus: it must not fall to the page.
  useEffect(
    () => () => {
      setTimeout(enfocarTituloSiSePerdio)
    },
    [],
  )
  if (error) return <Aviso key="error" mensaje={error} alCerrar={alCerrar} />
  if (!conDeshacer) return <Aviso mensaje={mensaje} alCerrar={alCerrar} />
  return (
    <Aviso
      mensaje={mensaje}
      alCerrar={alCerrar}
      enfocarDeshacer
      deshaciendo={pendiente}
      alDeshacer={() =>
        ejecutar(
          () => deshacerCancelacionAccion(loteId),
          () => alDeshecho(RECUPERADA),
        )
      }
    />
  )
}
