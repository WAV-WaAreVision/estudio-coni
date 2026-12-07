"use client"

import { usePathname } from "next/navigation"
import { useEffect, useRef } from "react"
import { rastroAlLlegar } from "@/lib/dominio/volver"
import { guardarRastroDeLaPestana } from "./rastro-de-la-pestana"

/**
 * Change 28a: remembers, per tab, the screen Coni came from inside the app, so «Volver» can go back there. Mounted
 * once in the app layout, which stays mounted while she navigates: its first path is the tab's first screen. Renders
 * nothing.
 */
export function RastroDeNavegacion() {
  const ruta = usePathname()
  const previa = useRef<string | null>(null)
  // The path the browser's back or forward button brought her to: what is behind it is unknown.
  const porHistorial = useRef<string | null>(null)

  useEffect(() => {
    const anotar = () => {
      porHistorial.current = window.location.pathname
    }
    window.addEventListener("popstate", anotar)
    return () => window.removeEventListener("popstate", anotar)
  }, [])

  useEffect(() => {
    guardarRastroDeLaPestana(
      rastroAlLlegar({ ruta, previa: previa.current, porHistorial: porHistorial.current === ruta }),
    )
    previa.current = ruta
    porHistorial.current = null
  }, [ruta])

  return null
}
