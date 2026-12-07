"use client"

import { useEffect } from "react"

/** The room a floating bar takes at the bottom of the window: its offset plus its height; 0 while it is in the flow. */
export function huecoDeBarra(estilo: { position: string; bottom: string }, alto: number): number {
  if (estilo.position !== "sticky" && estilo.position !== "fixed") return 0
  const abajo = Number.parseFloat(estilo.bottom)
  return Number.isFinite(abajo) ? Math.ceil(abajo + alto) : 0
}

/**
 * WCAG 2.4.11 (change 28a): while a bar floats at the bottom of the window (the batch bar of Ideas, the idea's two
 * actions), the page keeps its room as `--hueco-flotante`, which globals.css adds to the scroll padding, so the control
 * the Tab key reaches scrolls in above it. Renders nothing; sits inside the bar it measures, like HuecoDeFirma.
 */
export function HuecoFlotante() {
  useEffect(() => {
    const raiz = document.documentElement
    const barras = [...document.querySelectorAll<HTMLElement>("[data-barra-flotante]")]
    const medir = () => {
      const hueco = Math.max(
        0,
        ...barras.map((barra) => huecoDeBarra(getComputedStyle(barra), barra.getBoundingClientRect().height)),
      )
      raiz.style.setProperty("--hueco-flotante", `${hueco}px`)
    }
    medir()
    const observador = new ResizeObserver(medir)
    for (const barra of barras) observador.observe(barra)
    window.addEventListener("resize", medir)
    return () => {
      observador.disconnect()
      window.removeEventListener("resize", medir)
      raiz.style.removeProperty("--hueco-flotante")
    }
  }, [])

  return null
}
