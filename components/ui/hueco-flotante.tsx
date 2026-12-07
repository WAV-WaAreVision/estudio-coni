"use client"

import { useEffect } from "react"

/** The room a floating bar takes at the bottom of the window: its offset plus its height; 0 while it is in the flow. */
export function huecoDeBarra(estilo: { position: string; bottom: string }, alto: number): number {
  if (estilo.position !== "sticky" && estilo.position !== "fixed") return 0
  const abajo = Number.parseFloat(estilo.bottom)
  return Number.isFinite(abajo) ? Math.ceil(abajo + alto) : 0
}

const BARRA = "[data-barra-flotante]"

// Every HuecoFlotante on the page writes the same property: the last one to go is the one that takes it away.
let montados = 0

/** Writes the room of the floating bars on the page now. */
function medirHueco(): void {
  const raiz = document.documentElement
  const hueco = Math.max(
    0,
    ...[...document.querySelectorAll<HTMLElement>(BARRA)].map((barra) =>
      huecoDeBarra(getComputedStyle(barra), barra.getBoundingClientRect().height),
    ),
  )
  raiz.style.setProperty("--hueco-flotante", `${hueco}px`)
}

/**
 * WCAG 2.4.11 (change 28a): while a bar floats at the bottom of the window (the batch bar of Ideas, the idea's two
 * actions), the page keeps its room as `--hueco-flotante`, which globals.css adds to the scroll padding, so the control
 * the Tab key reaches scrolls in above it. Renders nothing; sits inside the bar it measures, like HuecoDeFirma.
 */
export function HuecoFlotante() {
  useEffect(() => {
    montados++
    const medir = () => medirHueco()
    medir()
    const observador = new ResizeObserver(medir)
    for (const barra of document.querySelectorAll<HTMLElement>(BARRA)) observador.observe(barra)
    window.addEventListener("resize", medir)
    return () => {
      observador.disconnect()
      window.removeEventListener("resize", medir)
      montados--
      if (montados === 0) document.documentElement.style.removeProperty("--hueco-flotante")
      else medirHueco()
    }
  }, [])

  return null
}
