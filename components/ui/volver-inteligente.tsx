"use client"

import { CaretLeft } from "@phosphor-icons/react"
import Link from "next/link"
import { usePathname, useSearchParams } from "next/navigation"
import { type MouseEvent, useCallback, useSyncExternalStore } from "react"
import { alCambiarElRastro, rastroDeLaPestana } from "@/components/rastro-de-la-pestana"
import { destinoDeVolver, TEXTOS_DE_VOLVER } from "@/lib/dominio/volver"
import { ICONO } from "./icono"
import { CLASES_DE_VOLVER } from "./volver"

// The server (and hydration) always draws the Inicio form: it cannot see the tab's trail.
const SIN_DESTINO = ""

const sinDestino = () => SIN_DESTINO

function volverAtras(evento: MouseEvent<HTMLAnchorElement>) {
  // A new tab or window is the browser's: the link's href is the screen before.
  if (evento.metaKey || evento.ctrlKey || evento.shiftKey || evento.altKey || evento.button !== 0) return
  evento.preventDefault()
  // What router.back() does; going through history keeps that screen's scroll and state.
  window.history.back()
}

/**
 * Change 28a: «Volver» on the screens reached from several places (the pieces, Calendario, the ideas bank). Back to
 * the screen before when Coni navigated here inside the app; Inicio when she came from a notice or opened it directly.
 * The same raised link as Volver.
 */
export function VolverInteligente() {
  // The router's screen, not window.location: Next draws the new screen before it writes the address.
  const ruta = usePathname()
  const busqueda = useSearchParams().toString()
  const destinoAhora = useCallback(
    () => destinoDeVolver({ ruta, busqueda, rastro: rastroDeLaPestana() }) ?? SIN_DESTINO,
    [ruta, busqueda],
  )
  const atras = useSyncExternalStore(alCambiarElRastro, destinoAhora, sinDestino)
  if (atras === SIN_DESTINO) {
    return (
      <Link href="/" className={CLASES_DE_VOLVER}>
        <CaretLeft aria-hidden="true" size={ICONO.medio} />
        {TEXTOS_DE_VOLVER.inicio}
      </Link>
    )
  }
  return (
    <Link href={atras} onClick={volverAtras} className={CLASES_DE_VOLVER}>
      <CaretLeft aria-hidden="true" size={ICONO.medio} />
      {TEXTOS_DE_VOLVER.volver}
    </Link>
  )
}
