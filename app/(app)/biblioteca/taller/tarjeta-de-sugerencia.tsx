"use client"

import Link from "next/link"
import { useRef, useState } from "react"
import { Boton } from "@/components/ui/boton"
import { clasesDeBoton } from "@/components/ui/clases-de-boton"
import { LineaDeError } from "@/components/ui/linea-de-error"
import { useAccion } from "@/components/use-accion"
import type { SugerenciaDelTaller } from "@/lib/datos/taller"
import { rutaDeSugerencia } from "@/lib/dominio/taller/seleccion"
import { ID_DE_LAS_SUGERENCIAS } from "@/lib/dominio/taller/sugerencias"
import { descartarSugerenciaAccion } from "./acciones"

/**
 * One suggestion. «Combinar» is free: it only picks the two topics, and she pays on the Taller's own «Combinar».
 * «No me interesa» hides the card as soon as the server answers; the refresh then drops it for good.
 */
export function TarjetaDeSugerencia({ sugerencia }: { sugerencia: SugerenciaDelTaller }) {
  const { pendiente, error, ejecutar } = useAccion()
  const [descartada, setDescartada] = useState(false)
  const tarjeta = useRef<HTMLLIElement>(null)
  if (descartada) return null
  const [a, b] = sugerencia.temas
  const par = `${a.nombre} con ${b.nombre}`
  return (
    <li ref={tarjeta} className="grid">
      <article className="grid h-full content-start gap-3 rounded-panel bg-piedra p-5 shadow-relieve-alto">
        {sugerencia.exploracion ? <p className="text-meta font-semibold text-apagado">Algo distinto</p> : null}
        <h3 className="text-pieza text-balance">{`${a.nombre} + ${b.nombre}`}</h3>
        <p className="text-cuerpo">{sugerencia.razon}</p>
        <div className="mt-auto flex flex-wrap items-center gap-x-6 gap-y-2">
          <Link
            href={rutaDeSugerencia([a.id, b.id], sugerencia.id)}
            aria-label={`Combinar ${par}`}
            className={clasesDeBoton({ variante: "secundario", tamano: "chico" })}
          >
            Combinar
          </Link>
          <Boton
            variante="callado"
            cargando={pendiente}
            aria-label={`No me interesa ${par}`}
            onClick={() =>
              ejecutar(
                () => descartarSugerenciaAccion({ sugerenciaId: sugerencia.id }),
                () => {
                  // The card leaves with the focus inside it: hand it to the section's heading, not to <body>.
                  if (tarjeta.current?.contains(document.activeElement)) {
                    document.getElementById(ID_DE_LAS_SUGERENCIAS)?.focus()
                  }
                  setDescartada(true)
                },
              )
            }
          >
            No me interesa
          </Boton>
        </div>
        {error ? <LineaDeError>{error}</LineaDeError> : null}
      </article>
    </li>
  )
}
