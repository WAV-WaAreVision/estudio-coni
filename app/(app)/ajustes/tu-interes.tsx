"use client"

import { useCallback, useState, useTransition } from "react"
import { Seccion } from "@/components/seccion"
import { Aviso } from "@/components/ui/aviso"
import { FilaConValor } from "@/components/ui/filas"
import { Grupo } from "@/components/ui/grupo"
import { ERROR_GENERICO, type Resultado } from "@/lib/acciones/resultado"
import { REDES_DEL_INTERES } from "@/lib/dominio/interes"
import {
  AYUDA_DEL_RITMO,
  esRitmoDeInteres,
  nombreDeRitmo,
  RITMOS_DE_INTERES,
  type RitmoDeInteres,
} from "@/lib/dominio/interes-con-peso"
import { NOMBRE_DE_RED, type Red } from "@/lib/dominio/pilares"

const OPCIONES = RITMOS_DE_INTERES.map((meses) => ({ valor: String(meses), etiqueta: nombreDeRitmo(meses) }))

interface Mensaje {
  texto: string
  deshacer?: () => void
}

/** Change 3c, decision 2: one rhythm per network. Saves by itself and can be undone from the toast, as the editor. */
export function TuInteres({
  inicial,
  cambiar,
}: {
  inicial: Record<Red, RitmoDeInteres>
  cambiar: (c: { red: Red; meses: RitmoDeInteres }) => Promise<Resultado>
}) {
  const [ritmos, setRitmos] = useState(inicial)
  const [mensaje, setMensaje] = useState<Mensaje | null>(null)
  const [, empezar] = useTransition()
  // Stable, or the toast's timer would start again on every render.
  const cerrarMensaje = useCallback(() => setMensaje(null), [])

  function enviar(red: Red, meses: RitmoDeInteres, antes: RitmoDeInteres, conDeshacer: boolean) {
    setMensaje(null)
    setRitmos((actuales) => ({ ...actuales, [red]: meses }))
    empezar(async () => {
      let resultado: Resultado
      try {
        resultado = await cambiar({ red, meses })
      } catch (fallo) {
        console.error("No pude cambiar el ritmo del interés", fallo)
        resultado = { ok: false, error: ERROR_GENERICO }
      }
      if (!resultado.ok) {
        setRitmos((actuales) => ({ ...actuales, [red]: antes }))
        setMensaje({ texto: resultado.error })
        return
      }
      if (conDeshacer) setMensaje({ texto: "Guardado", deshacer: () => enviar(red, antes, meses, false) })
    })
  }

  return (
    <Seccion titulo="Tu interés" id="ajuste-interes">
      <Grupo>
        {REDES_DEL_INTERES.map((red) => (
          <FilaConValor
            key={red}
            etiqueta={`Ritmo de ${NOMBRE_DE_RED[red]}`}
            titulo={NOMBRE_DE_RED[red]}
            valor={String(ritmos[red])}
            opciones={OPCIONES}
            alCambiar={(valor) => {
              const meses = Number(valor)
              if (esRitmoDeInteres(meses)) enviar(red, meses, ritmos[red], true)
            }}
          />
        ))}
      </Grupo>
      <p className="mx-0.5 text-meta text-apagado">{AYUDA_DEL_RITMO}</p>
      {mensaje ? <Aviso mensaje={mensaje.texto} alCerrar={cerrarMensaje} alDeshacer={mensaje.deshacer} /> : null}
    </Seccion>
  )
}
