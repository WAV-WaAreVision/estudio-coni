"use client"

import { useCallback, useRef, useState, useTransition } from "react"
import { Seccion } from "@/components/seccion"
import { Aviso } from "@/components/ui/aviso"
import { LineaDeEstado } from "@/components/ui/linea-de-estado"
import type { CambioDeAjuste } from "@/lib/acciones/ajustes"
import type { Resultado } from "@/lib/acciones/resultado"

type GuardarAjuste = (cambio: CambioDeAjuste) => Promise<Resultado<{ anterior: CambioDeAjuste; aviso?: string }>>

const ID_DEL_CAMPO = "precio-de-transcripcion"
const ID_DEL_ERROR = "precio-de-transcripcion-error"
// The same words as the server's refusal: a value that is not a number never reaches it.
const RECHAZO = "El precio tiene que estar entre US$ 0,01 y US$ 5 por hora."

const conComa = (valor: number) => valor.toFixed(2).replace(".", ",")

/** «0,25», «0.25», «,25» or «0,3»: null when it is not a number. */
function leerPrecio(texto: string): number | null {
  const limpio = texto.trim().replace(",", ".")
  if (!/^(\d+(\.\d+)?|\.\d+)$/.test(limpio)) return null
  return Number(limpio)
}

/**
 * Change 5a: what ElevenLabs charges per audio hour, which the transcription estimate uses. It saves by itself on
 * leaving the field or on Enter and can be undone from the toast, like the rest of Ajustes.
 */
export function PrecioDeTranscripcion({ inicial, guardar }: { inicial: number; guardar: GuardarAjuste }) {
  const [texto, setTexto] = useState(conComa(inicial))
  const [error, setError] = useState<string | null>(null)
  const [mensaje, setMensaje] = useState<{ texto: string; deshacer?: () => void } | null>(null)
  const [, empezar] = useTransition()
  const confirmado = useRef(inicial)
  // What was last sent, so Enter followed by leaving the field saves once.
  const enviado = useRef(inicial)
  // Each save is numbered: an answer to an older one never overrides what a newer one did on screen.
  const vez = useRef(0)
  // The newest save the server accepted, so an older acceptance arriving late does not move `confirmado` back.
  const vezConfirmada = useRef(0)
  const cerrarMensaje = useCallback(() => setMensaje(null), [])

  function enviar(valor: number, ofrecerDeshacer: boolean) {
    const esta = ++vez.current
    enviado.current = valor
    setError(null)
    setTexto(conComa(valor))
    empezar(async () => {
      const resultado = await guardar({ campo: "transcripcion", valor })
      // What the server stored counts even when a newer save is still on its way: if that one fails, the field goes
      // back to this value, not to an older one.
      if (resultado.ok && esta > vezConfirmada.current) {
        vezConfirmada.current = esta
        confirmado.current = valor
      }
      if (esta !== vez.current) return
      if (!resultado.ok) {
        setError(resultado.error)
        enviado.current = confirmado.current
        setTexto(conComa(confirmado.current))
        return
      }
      const anterior = resultado.anterior
      if (!ofrecerDeshacer) return
      setMensaje({
        texto: "Guardado",
        deshacer: anterior.campo === "transcripcion" ? () => enviar(anterior.valor, false) : undefined,
      })
    })
  }

  function guardarLoEscrito() {
    const valor = leerPrecio(texto)
    if (valor === null) {
      setError(RECHAZO)
      setTexto(conComa(confirmado.current))
      return
    }
    if (valor === enviado.current) {
      setTexto(conComa(valor))
      return
    }
    enviar(valor, true)
  }

  return (
    <Seccion titulo="Precios de servicios" id="presupuesto-precios">
      <div className="flex min-h-fila-baja flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <label htmlFor={ID_DEL_CAMPO} className="text-cuerpo">
          Transcribir audio, US$ por hora
        </label>
        <input
          id={ID_DEL_CAMPO}
          // Text, not number: «0,25» with a decimal comma is how she writes it.
          type="text"
          inputMode="decimal"
          autoComplete="off"
          value={texto}
          aria-describedby={error ? ID_DEL_ERROR : undefined}
          aria-invalid={error !== null}
          onChange={(evento) => setTexto(evento.target.value)}
          onBlur={guardarLoEscrito}
          onKeyDown={(evento) => {
            if (evento.key === "Enter") {
              evento.preventDefault()
              guardarLoEscrito()
            }
          }}
          className="campo ml-auto w-28 text-right text-cuerpo tabular-nums"
        />
      </div>
      {error ? (
        <div id={ID_DEL_ERROR}>
          <LineaDeEstado tipo="error" titulo={error} />
        </div>
      ) : null}
      <p className="text-meta text-apagado">Es el precio de ElevenLabs. Cámbialo solo si ellos lo cambian.</p>
      {mensaje ? <Aviso mensaje={mensaje.texto} alCerrar={cerrarMensaje} alDeshacer={mensaje.deshacer} /> : null}
    </Seccion>
  )
}
