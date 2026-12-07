"use client"

import { useEffect } from "react"

/** The room a floating bar takes at the bottom of the window: its offset plus its height; 0 while it is in the flow. */
export function huecoDeBarra(estilo: { position: string; bottom: string }, alto: number): number {
  if (estilo.position !== "sticky" && estilo.position !== "fixed") return 0
  const abajo = Number.parseFloat(estilo.bottom)
  return Number.isFinite(abajo) ? Math.ceil(abajo + alto) : 0
}

/** Whether a pinned bar covers the focused control, even in part. */
export function tapaAlFoco(foco: DOMRectReadOnly, barras: readonly DOMRectReadOnly[]): boolean {
  return barras.some(
    (barra) => foco.left < barra.right && foco.right > barra.left && foco.top < barra.bottom && foco.bottom > barra.top,
  )
}

const BARRA = "[data-barra-flotante]"

// Every HuecoFlotante on the page writes the same property: the last one to go is the one that takes it away.
let montados = 0

/** Writes the room of the floating bars on the page now; says whether it changed. */
function medirHueco(): boolean {
  const raiz = document.documentElement
  const hueco = Math.max(
    0,
    ...[...document.querySelectorAll<HTMLElement>(BARRA)].map((barra) =>
      huecoDeBarra(getComputedStyle(barra), barra.getBoundingClientRect().height),
    ),
  )
  const valor = `${hueco}px`
  const cambio = raiz.style.getPropertyValue("--hueco-flotante") !== valor
  raiz.style.setProperty("--hueco-flotante", valor)
  return cambio
}

/**
 * A bar that grew (the idea's actions once she picks the carousel) or a new one can cover the control she just focused
 * or chose: it scrolls back into view above the bar, which the scroll padding now keeps (WCAG 2.4.11).
 */
function destaparFoco(): void {
  const foco = document.activeElement
  if (!(foco instanceof HTMLElement) || foco === document.body) return
  const fijas = [...document.querySelectorAll<HTMLElement>(BARRA)].filter((barra) => {
    const posicion = getComputedStyle(barra).position
    return posicion === "sticky" || posicion === "fixed"
  })
  if (fijas.some((barra) => barra.contains(foco))) return
  const medido = foco.getBoundingClientRect()
  // A visually hidden input (a choice row's radio) is seen through its label.
  const caja =
    medido.width <= 1 || medido.height <= 1 ? (foco.closest("label") ?? foco).getBoundingClientRect() : medido
  const cajasFijas = fijas.map((barra) => barra.getBoundingClientRect())
  if (!tapaAlFoco(caja, cajasFijas)) return
  const quieto = window.matchMedia("(prefers-reduced-motion: reduce)").matches
  foco.scrollIntoView({ block: "nearest", behavior: quieto ? "instant" : "smooth" })
}

/**
 * WCAG 2.4.11 (change 28a): while a bar floats at the bottom of the window (the batch bar of Ideas, the idea's two
 * actions), the page keeps its room as `--hueco-flotante`, which globals.css adds to the scroll padding, so the control
 * the Tab key reaches scrolls in above it. When that room changes, a focused control the bar now covers scrolls back
 * into view. Renders nothing; sits inside the bar it measures, like HuecoDeFirma.
 */
export function HuecoFlotante() {
  useEffect(() => {
    montados++
    const medir = () => {
      if (medirHueco()) destaparFoco()
    }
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
