"use client"

import type { ButtonHTMLAttributes, MouseEvent, ReactNode, Ref } from "react"
import { cn } from "@/lib/utils"
import { clasesDeBoton, type OpcionesDeBoton } from "./clases-de-boton"
import { PuntoTrabajando } from "./punto-trabajando"

interface PropiedadesDeBoton extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "disabled">, OpcionesDeBoton {
  /** Looks and reads as disabled but stays focusable, so a screen reader can find it and read why. */
  deshabilitado?: boolean
  cargando?: boolean
  /** The icon that says what happens next, on the right of the label. Replaced by the working dot while loading. */
  icono?: ReactNode
  /** What the action costs (textoDePrecio), on the right in place of the icon (v6 `.btn .precio`). */
  precio?: string
  ref?: Ref<HTMLButtonElement>
}

export function Boton({
  variante,
  tamano,
  deshabilitado = false,
  cargando = false,
  icono,
  precio,
  children,
  className,
  onClick,
  type = "button",
  ref,
  ...resto
}: PropiedadesDeBoton) {
  const inactivo = deshabilitado || cargando
  const sobreTinta = (variante ?? "primario") === "primario" && !inactivo

  function alTocar(evento: MouseEvent<HTMLButtonElement>) {
    if (inactivo) {
      evento.preventDefault()
      return
    }
    onClick?.(evento)
  }

  const conPrecio = precio !== undefined && precio !== "" && !cargando
  // Chrome and Safari separate flex items with a space in the accessible name («Hacer el carrusel , cuesta»), so a
  // text label gets its whole name in one string. Only a label made of nodes falls back to the hidden «, cuesta».
  const etiqueta = conPrecio ? textoPlano(children) : null
  const nombre = conPrecio && etiqueta !== null ? `${etiqueta}, cuesta ${precio}` : undefined

  const derecha = cargando ? (
    <PuntoTrabajando />
  ) : conPrecio ? (
    <span
      className={cn("text-meta font-medium tabular-nums whitespace-nowrap", sobreTinta ? "text-luz" : "text-apagado")}
    >
      {precio}
    </span>
  ) : (
    icono
  )

  return (
    <button
      {...resto}
      ref={ref}
      type={type}
      aria-label={nombre ?? resto["aria-label"]}
      aria-disabled={inactivo || undefined}
      aria-busy={cargando || undefined}
      onClick={alTocar}
      // A long label pushes the price to its own line instead of past the edge (375 px phones).
      className={cn(clasesDeBoton({ variante, tamano }), conPrecio && "flex-wrap gap-y-0.5", className)}
    >
      <span className="etiqueta-de-boton inline-flex items-center gap-2">{children}</span>
      {conPrecio && nombre === undefined ? <span className="sr-only">, cuesta</span> : null} {derecha}
    </button>
  )
}

/** The label as one string when it is only text and numbers (`Hacer los guiones ({n})`), or null when it holds nodes. */
function textoPlano(contenido: ReactNode): string | null {
  if (typeof contenido === "string" || typeof contenido === "number") return String(contenido)
  if (!Array.isArray(contenido)) return null
  const partes = contenido.map(textoPlano)
  return partes.every((parte) => parte !== null) ? partes.join("") : null
}
