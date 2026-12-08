"use client"

import { ArrowRight } from "@phosphor-icons/react"
import Link from "next/link"
import { useState } from "react"
import { BarraDeLote } from "@/components/barra-de-lote"
import { Casilla } from "@/components/ui/casilla"
import { clasesDeBoton } from "@/components/ui/clases-de-boton"
import { ICONO } from "@/components/ui/icono"
import { MAXIMO_DE_TEMAS, rutaDelTaller, validarSeleccion } from "@/lib/dominio/taller/seleccion"

/** Change 21a from Temas: mark two or three topics and open the Taller with them. Looking is free. */
export function ModoCombinar({ temas }: { temas: readonly { id: string; nombre: string }[] }) {
  const [marcados, setMarcados] = useState<string[]>([])
  const alternar = (id: string, marcado: boolean) =>
    setMarcados((actuales) => (marcado ? [...actuales, id] : actuales.filter((x) => x !== id)))
  const enElMaximo = marcados.length >= MAXIMO_DE_TEMAS
  return (
    <div className="grid gap-3">
      <p className="text-cuerpo">Marca dos o tres temas para ver qué comparten. Mirarlo no cuesta nada.</p>
      <ul aria-label="Temas para combinar" className="grid gap-x-6 md:grid-cols-2">
        {temas.map((t) => {
          const marcado = marcados.includes(t.id)
          return (
            <li key={t.id} className="min-w-0">
              <Casilla
                etiqueta={t.nombre}
                marcada={marcado}
                deshabilitada={!marcado && enElMaximo}
                alCambiar={(valor) => alternar(t.id, valor)}
              />
            </li>
          )
        })}
      </ul>
      {marcados.length > 0 ? (
        <BarraDeLote titulo="Temas marcados">
          {validarSeleccion(marcados).ok ? (
            <Link
              href={rutaDelTaller(marcados, { entrada: "temas", ideaOrigen: null })}
              className={clasesDeBoton({ variante: "primario" })}
            >
              Ver qué comparten
              <ArrowRight aria-hidden="true" size={ICONO.medio} />
            </Link>
          ) : null}
          <p className="text-meta text-apagado">
            {enElMaximo
              ? "Marcaste tres, el máximo."
              : marcados.length === 1
                ? "Marcaste 1. Marca uno o dos más."
                : `Marcaste ${marcados.length}. Puedes sumar uno más.`}
          </p>
        </BarraDeLote>
      ) : null}
    </div>
  )
}
