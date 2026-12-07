"use client"

import { usePathname, useSearchParams } from "next/navigation"
import { useEffect, useRef } from "react"
import { type Rastro, rastroAlLlegar } from "@/lib/dominio/volver"
import { guardarRastroDeLaPestana } from "./rastro-de-la-pestana"

/**
 * Change 28a: remembers, per tab, the screen Coni came from inside the app, so «Volver» can go back there. Mounted
 * once in the app layout, which stays mounted while she navigates: its first path is the tab's first screen. Renders
 * nothing.
 */
export function RastroDeNavegacion() {
  const ruta = usePathname()
  const busqueda = useSearchParams().toString()
  const previo = useRef<Rastro | null>(null)
  // The screen's full address as she leaves it: the query can change while she stays (the calendar's view).
  const direccion = useRef(ruta)
  // The path the browser's back or forward button brought her to: what is behind it is unknown.
  const porHistorial = useRef<string | null>(null)

  useEffect(() => {
    const anotar = () => {
      porHistorial.current = window.location.pathname
    }
    window.addEventListener("popstate", anotar)
    return () => window.removeEventListener("popstate", anotar)
  }, [])

  // Before the address below: it reads the address of the screen she left.
  useEffect(() => {
    const rastro = rastroAlLlegar({
      ruta,
      previo: previo.current && { rastro: previo.current, direccion: direccion.current },
      porHistorial: porHistorial.current === ruta,
    })
    guardarRastroDeLaPestana(rastro)
    previo.current = rastro
    porHistorial.current = null
  }, [ruta])

  useEffect(() => {
    direccion.current = busqueda ? `${ruta}?${busqueda}` : ruta
  }, [ruta, busqueda])

  return null
}
