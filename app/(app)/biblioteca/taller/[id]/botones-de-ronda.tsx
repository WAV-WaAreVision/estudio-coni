"use client"

import { useId } from "react"
import { Boton } from "@/components/ui/boton"
import { LineaDeBloqueo } from "@/components/ui/linea-de-bloqueo"
import { LineaDeError } from "@/components/ui/linea-de-error"
import { useAccion } from "@/components/use-accion"
import { useRedibujar } from "@/components/use-redibujar"
import type { Resultado } from "@/lib/acciones/resultado"
import { costoDeAccion, textoDePrecio } from "@/lib/dominio/costo-de-accion"
import { pedirMasAccion, reintentarAccion } from "../acciones"

/** A paid round: its price on the button, or the reason it is paused under it. */
function BotonDeRonda(props: { etiqueta: string; bloqueo: string | null; accion: () => Promise<Resultado> }) {
  const { pendiente, error, ejecutar } = useAccion()
  const redibujar = useRedibujar()
  const idDelBloqueo = useId()
  return (
    <div className="grid justify-items-start gap-2">
      <Boton
        variante="secundario"
        tamano="chico"
        cargando={pendiente}
        deshabilitado={props.bloqueo !== null}
        aria-describedby={props.bloqueo !== null ? idDelBloqueo : undefined}
        precio={props.bloqueo === null ? textoDePrecio(costoDeAccion({ tipo: "combinar" })) : undefined}
        // The new round shows «Escribiendo opciones…» and starts the polling: the screen must redraw now.
        onClick={() => ejecutar(props.accion, () => redibujar())}
      >
        {props.etiqueta}
      </Boton>
      {props.bloqueo !== null ? <LineaDeBloqueo id={idDelBloqueo}>{props.bloqueo}</LineaDeBloqueo> : null}
      {error ? <LineaDeError>{error}</LineaDeError> : null}
    </div>
  )
}

export function BotonReintentar({ rondaId, bloqueo }: { rondaId: string; bloqueo: string | null }) {
  return <BotonDeRonda etiqueta="Intentar de nuevo" bloqueo={bloqueo} accion={() => reintentarAccion({ rondaId })} />
}

export function BotonPedirMas({ combinacionId, bloqueo }: { combinacionId: string; bloqueo: string | null }) {
  return (
    <BotonDeRonda etiqueta="Pedir más opciones" bloqueo={bloqueo} accion={() => pedirMasAccion({ combinacionId })} />
  )
}
