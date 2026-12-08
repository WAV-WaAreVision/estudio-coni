import { act, renderHook } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { useBorrador } from "@/components/use-borrador"
import { claveDeBorrador, ESPERA_DEL_BORRADOR_MS } from "@/lib/dominio/borrador"

const AHORA = Date.UTC(2026, 11, 8, 15)
const CLAVE = claveDeBorrador("guion", "p1")
const GUARDADO = "Hola, hoy hablamos del deseo."

interface Props {
  valor: string
  guardado: string
}

function montar(inicial: Props = { valor: GUARDADO, guardado: GUARDADO }) {
  return renderHook((props: Props) => useBorrador({ campo: "guion", id: "p1", ...props }), { initialProps: inicial })
}

const almacenado = () => {
  const crudo = window.localStorage.getItem(CLAVE)
  return crudo === null ? null : JSON.parse(crudo)
}

const esperar = (ms: number) => act(() => vi.advanceTimersByTime(ms))

beforeEach(() => {
  vi.useFakeTimers({ now: AHORA })
})

afterEach(() => {
  vi.useRealTimers()
})

describe("useBorrador writes", () => {
  it("writes nothing for what the screen brought, even when it differs from the saved text", () => {
    montar({ valor: "Un punto de partida.", guardado: GUARDADO })
    esperar(5_000)
    expect(almacenado()).toBeNull()
  })

  it("writes the draft a second after the last change, not before", () => {
    const { rerender } = montar()
    rerender({ valor: `${GUARDADO} Y algo más.`, guardado: GUARDADO })
    esperar(ESPERA_DEL_BORRADOR_MS - 1)
    expect(almacenado()).toBeNull()
    esperar(1)
    expect(almacenado()).toEqual({ texto: `${GUARDADO} Y algo más.`, en: AHORA + 1_000, base: GUARDADO })
  })

  it("waits again after every change", () => {
    const { rerender } = montar()
    rerender({ valor: `${GUARDADO} Y`, guardado: GUARDADO })
    esperar(800)
    rerender({ valor: `${GUARDADO} Y algo`, guardado: GUARDADO })
    esperar(800)
    expect(almacenado()).toBeNull()
    esperar(200)
    expect(almacenado()?.texto).toBe(`${GUARDADO} Y algo`)
  })

  it("writes at once when the page goes away", () => {
    const { rerender } = montar()
    rerender({ valor: `${GUARDADO} Y algo más.`, guardado: GUARDADO })
    act(() => {
      window.dispatchEvent(new Event("pagehide"))
    })
    expect(almacenado()?.texto).toBe(`${GUARDADO} Y algo más.`)
  })

  it("writes at once when she switches apps", () => {
    const { rerender } = montar()
    rerender({ valor: `${GUARDADO} Y algo más.`, guardado: GUARDADO })
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true })
    try {
      act(() => {
        document.dispatchEvent(new Event("visibilitychange"))
      })
    } finally {
      Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true })
    }
    expect(almacenado()?.texto).toBe(`${GUARDADO} Y algo más.`)
  })

  it("writes a change still waiting when the screen closes", () => {
    const { rerender, unmount } = montar()
    rerender({ valor: `${GUARDADO} Y algo más.`, guardado: GUARDADO })
    unmount()
    expect(almacenado()?.texto).toBe(`${GUARDADO} Y algo más.`)
  })

  it("deletes the draft when the box is back to the saved text, trailing spaces aside", () => {
    const { rerender } = montar()
    rerender({ valor: `${GUARDADO} Y algo más.`, guardado: GUARDADO })
    esperar(1_000)
    rerender({ valor: `${GUARDADO}  `, guardado: GUARDADO })
    esperar(1_000)
    expect(almacenado()).toBeNull()
  })

  it("keeps the saved text of the first write as the draft's base", () => {
    const { rerender } = montar()
    rerender({ valor: "Primera idea.", guardado: GUARDADO })
    esperar(1_000)
    rerender({ valor: "Segunda idea.", guardado: "Lo que Claude guardó después." })
    esperar(1_000)
    expect(almacenado()).toMatchObject({ texto: "Segunda idea.", base: GUARDADO })
  })

  it("limpiar deletes the draft and the write still waiting", () => {
    const { result, rerender, unmount } = montar()
    rerender({ valor: "Primera idea.", guardado: GUARDADO })
    esperar(1_000)
    rerender({ valor: "Segunda idea.", guardado: GUARDADO })
    act(() => result.current.limpiar())
    esperar(5_000)
    unmount()
    expect(almacenado()).toBeNull()
  })
})
