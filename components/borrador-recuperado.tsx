"use client"

import { Info } from "@phosphor-icons/react"
import { useEffect, useRef, useState } from "react"
import { Boton } from "@/components/ui/boton"
import { ICONO } from "@/components/ui/icono"
import type { BorradorVigente } from "@/lib/dominio/borrador"

export const TEXTOS_DEL_BORRADOR = {
  recuperado: "Recuperé lo que estabas escribiendo.",
  desactualizado: "Es de una versión anterior del texto.",
  usar: "Usarlo",
  descartar: "Descartar",
} as const

interface Propiedades {
  recuperado: BorradorVigente
  alUsar: () => void
  alDescartar: () => void
}

/** Spec 28d: inline above the field, no modal. «Usarlo» only fills the field: she saves as she always does. */
export function BorradorRecuperado({ recuperado, alUsar, alDescartar }: Propiedades) {
  const raiz = useRef<HTMLDivElement>(null)
  // A live region is announced when its content changes, not when it arrives filled (as `Aviso`).
  const [lleno, setLleno] = useState(false)

  useEffect(() => {
    setLleno(true)
    // A field folded in «Editar el guion» or «Pedir cambio» would hide what came back. The fold opens; the focus
    // stays where it is and nothing scrolls. MasOpciones follows the element through `onToggle`.
    const pliegue = raiz.current?.closest("details")
    if (pliegue && !pliegue.open) pliegue.open = true
  }, [])

  return (
    <div
      ref={raiz}
      data-contorno
      className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-2.5 rounded-bloque bg-piedra-honda px-[14px] py-3 text-meta text-tinta"
    >
      <Info aria-hidden="true" size={ICONO.chico} className="mt-0.5 text-tinta" />
      <div className="grid gap-2">
        <output className="grid gap-1">
          {lleno ? (
            <>
              <span className="block font-semibold">{TEXTOS_DEL_BORRADOR.recuperado}</span>
              {recuperado.desactualizado ? <span className="block">{TEXTOS_DEL_BORRADOR.desactualizado}</span> : null}
            </>
          ) : null}
        </output>
        <div className="flex flex-wrap gap-2">
          <Boton variante="secundario" tamano="chico" className="w-fit" onClick={alUsar}>
            {TEXTOS_DEL_BORRADOR.usar}
          </Boton>
          <Boton variante="callado" tamano="chico" className="w-fit" onClick={alDescartar}>
            {TEXTOS_DEL_BORRADOR.descartar}
          </Boton>
        </div>
      </div>
    </div>
  )
}
