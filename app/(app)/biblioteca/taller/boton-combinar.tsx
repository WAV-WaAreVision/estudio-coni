"use client"

import { useRouter } from "next/navigation"
import { useId } from "react"
import { Boton } from "@/components/ui/boton"
import { LineaDeBloqueo } from "@/components/ui/linea-de-bloqueo"
import { LineaDeError } from "@/components/ui/linea-de-error"
import { useAccion } from "@/components/use-accion"
import { costoDeAccion, textoDePrecio } from "@/lib/dominio/costo-de-accion"
import { type EntradaDelTaller, rutaDeCombinacion } from "@/lib/dominio/taller/seleccion"
import { combinarAccion } from "./acciones"

/** `bloqueo`: the pause or limit text that stops new spend, decided by the page; null when she can pay. */
export function BotonCombinar(props: {
  temas: readonly string[]
  entrada: EntradaDelTaller
  ideaOrigen: string | null
  /** The suggestion the entry came from (change 21b), already checked by the page; null or absent otherwise. */
  sugerenciaId?: string | null
  bloqueo: string | null
}) {
  const router = useRouter()
  const idDelBloqueo = useId()
  const { pendiente, error, ejecutar } = useAccion()
  const combinar = () =>
    ejecutar(
      () =>
        combinarAccion({
          temas: [...props.temas],
          entrada: props.entrada,
          ideaOrigen: props.ideaOrigen,
          sugerenciaId: props.sugerenciaId ?? null,
        }),
      (resultado) => router.push(rutaDeCombinacion(resultado.combinacionId)),
    )
  return (
    <div className="grid gap-2">
      <Boton
        cargando={pendiente}
        deshabilitado={props.bloqueo !== null}
        aria-describedby={props.bloqueo !== null ? idDelBloqueo : undefined}
        precio={props.bloqueo === null ? textoDePrecio(costoDeAccion({ tipo: "combinar" })) : undefined}
        onClick={combinar}
      >
        Combinar
      </Boton>
      {props.bloqueo !== null ? <LineaDeBloqueo id={idDelBloqueo}>{props.bloqueo}</LineaDeBloqueo> : null}
      {error ? <LineaDeError>{error}</LineaDeError> : null}
    </div>
  )
}
