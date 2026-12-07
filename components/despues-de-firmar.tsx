"use client"

import { ArrowRight, House } from "@phosphor-icons/react"
import Link from "next/link"
import { type ReactNode, useEffect, useRef } from "react"
import { clasesDeBoton } from "@/components/ui/clases-de-boton"
import { ICONO } from "@/components/ui/icono"
import { TEXTOS_DESPUES_DE_FIRMAR } from "@/lib/dominio/siguiente-por-firmar"

/**
 * After a signature (change 28b): the confirmation keeps the weight and the focus, then «Siguiente: …» to the next piece
 * and «Listo por ahora», quiet, to Inicio; with nothing left, «No queda nada por firmar.» and «Ir a Inicio». The focus
 * is taken once, on mount: the screen refreshes every 4 s and must not pull it back. The reel's gate 1 passes
 * `tomarFoco={false}`: its «Deshacer» already holds the focus for the 8 s window.
 */
export function DespuesDeFirmar({
  siguiente,
  tomarFoco = true,
  children,
}: {
  siguiente: { href: string; etiqueta: string } | null
  tomarFoco?: boolean
  children: ReactNode
}) {
  const confirmacion = useRef<HTMLDivElement>(null)
  const enfocar = useRef(tomarFoco)

  useEffect(() => {
    if (enfocar.current) confirmacion.current?.focus()
  }, [])

  return (
    <div className="grid gap-6">
      <div ref={confirmacion} tabIndex={-1} className="outline-none">
        {children}
      </div>
      {siguiente ? (
        <div className="grid justify-items-start gap-2">
          <Link href={siguiente.href} className={clasesDeBoton({ variante: "primario" })}>
            {siguiente.etiqueta}
            <ArrowRight aria-hidden="true" size={ICONO.medio} />
          </Link>
          <Link href="/" className={clasesDeBoton({ variante: "callado" })}>
            {TEXTOS_DESPUES_DE_FIRMAR.listoPorAhora}
          </Link>
        </div>
      ) : (
        <div className="grid gap-3">
          <p className="text-cuerpo text-apagado">{TEXTOS_DESPUES_DE_FIRMAR.nadaPorFirmar}</p>
          <Link href="/" className={clasesDeBoton({ variante: "secundario" })}>
            {TEXTOS_DESPUES_DE_FIRMAR.irAInicio}
            <House aria-hidden="true" size={ICONO.medio} />
          </Link>
        </div>
      )}
    </div>
  )
}
