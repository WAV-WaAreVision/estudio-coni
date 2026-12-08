import { act, renderHook } from "@testing-library/react"
import { createRef } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { useBorrador } from "@/components/use-borrador"
import { claveDeBorrador, ESPERA_DEL_BORRADOR_MS, VIGENCIA_DEL_BORRADOR_MS } from "@/lib/dominio/borrador"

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

  it("limpiarSiSigue deletes the draft when the box still holds what was saved", () => {
    const { result, rerender } = montar()
    rerender({ valor: "Lo que guardó.", guardado: GUARDADO })
    let limpio = false
    act(() => {
      limpio = result.current.limpiarSiSigue("Lo que guardó.")
    })
    expect(limpio).toBe(true)
    esperar(5_000)
    expect(almacenado()).toBeNull()
  })

  it("limpiarSiSigue keeps what she typed during the save, on top of what was saved", () => {
    const { result, rerender } = montar()
    rerender({ valor: "Lo que guardó. Y más.", guardado: GUARDADO })
    let limpio = true
    act(() => {
      limpio = result.current.limpiarSiSigue("Lo que guardó.")
    })
    expect(limpio).toBe(false)
    expect(almacenado()).toMatchObject({ texto: "Lo que guardó. Y más.", base: "Lo que guardó." })
  })
})

function sembrar(borrador: { texto: string; en?: number; base?: string }) {
  window.localStorage.setItem(
    CLAVE,
    JSON.stringify({ texto: borrador.texto, en: borrador.en ?? AHORA - 60_000, base: borrador.base ?? GUARDADO }),
  )
}

describe("useBorrador brings a draft back", () => {
  it("offers the draft it finds on mount", () => {
    sembrar({ texto: `${GUARDADO} Lo que escribí en el metro.` })
    const { result } = montar()
    expect(result.current.recuperado).toEqual({
      texto: `${GUARDADO} Lo que escribí en el metro.`,
      desactualizado: false,
    })
  })

  it("says it is from an older text when the saved one changed since", () => {
    sembrar({ texto: "Mi versión.", base: "Lo que había antes." })
    expect(montar().result.current.recuperado).toEqual({ texto: "Mi versión.", desactualizado: true })
  })

  it("offers nothing, and forgets it, when it is old, equal to the saved text or unreadable", () => {
    sembrar({ texto: "Muy viejo.", en: AHORA - VIGENCIA_DEL_BORRADOR_MS - 1 })
    expect(montar().result.current.recuperado).toBeNull()
    expect(almacenado()).toBeNull()

    sembrar({ texto: `${GUARDADO} ` })
    expect(montar().result.current.recuperado).toBeNull()
    expect(almacenado()).toBeNull()

    window.localStorage.setItem(CLAVE, "{roto")
    expect(montar().result.current.recuperado).toBeNull()
    expect(window.localStorage.getItem(CLAVE)).toBeNull()
  })

  it("does not overwrite the draft on the wait while she has not decided", () => {
    sembrar({ texto: "Lo que escribí." })
    const { rerender } = montar()
    rerender({ valor: "Otra cosa.", guardado: GUARDADO })
    esperar(5_000)
    expect(almacenado()?.texto).toBe("Lo que escribí.")
  })

  it("keeps what she typed while deciding when the page goes away, with the read draft's base", () => {
    sembrar({ texto: "Lo que escribí.", base: "Lo que había antes." })
    const { rerender, unmount } = montar()
    rerender({ valor: `${GUARDADO} Lo nuevo.`, guardado: GUARDADO })
    act(() => {
      window.dispatchEvent(new Event("pagehide"))
    })
    unmount()
    expect(almacenado()).toMatchObject({ texto: `${GUARDADO} Lo nuevo.`, base: "Lo que había antes." })
    expect(montar().result.current.recuperado).toEqual({ texto: `${GUARDADO} Lo nuevo.`, desactualizado: true })
  })

  it("keeps what she typed while deciding when the screen closes", () => {
    sembrar({ texto: "Lo que escribí." })
    const { rerender, unmount } = montar()
    rerender({ valor: `${GUARDADO} Lo nuevo.`, guardado: GUARDADO })
    unmount()
    expect(almacenado()?.texto).toBe(`${GUARDADO} Lo nuevo.`)
  })

  it("leaves the read draft alone on leaving when she typed nothing, or went back to the saved text", () => {
    sembrar({ texto: "Lo que escribí." })
    const primera = montar()
    act(() => {
      window.dispatchEvent(new Event("pagehide"))
    })
    primera.unmount()
    expect(almacenado()?.texto).toBe("Lo que escribí.")

    const segunda = montar()
    segunda.rerender({ valor: `${GUARDADO} Y`, guardado: GUARDADO })
    segunda.rerender({ valor: `${GUARDADO} `, guardado: GUARDADO })
    segunda.unmount()
    expect(almacenado()?.texto).toBe("Lo que escribí.")
  })

  it("usar hands the text to the screen, hides the notice and keeps writing from the draft's base", () => {
    sembrar({ texto: "Lo que escribí.", base: "Lo que había antes." })
    const { result, rerender } = montar()
    let texto = ""
    act(() => {
      texto = result.current.usar()
    })
    expect(texto).toBe("Lo que escribí.")
    expect(result.current.recuperado).toBeNull()
    rerender({ valor: "Lo que escribí. Y sigo.", guardado: GUARDADO })
    esperar(1_000)
    expect(almacenado()).toMatchObject({ texto: "Lo que escribí. Y sigo.", base: "Lo que había antes." })
  })

  it("usar puts the focus in the box with the cursor at the end", () => {
    sembrar({ texto: "Lo que escribí." })
    const caja = createRef<HTMLTextAreaElement>()
    const elemento = document.createElement("textarea")
    document.body.append(elemento)
    Object.assign(caja, { current: elemento })
    const { result } = renderHook(() =>
      useBorrador({ campo: "guion", id: "p1", valor: GUARDADO, guardado: GUARDADO, caja }),
    )
    act(() => {
      elemento.value = result.current.usar()
    })
    expect(elemento).toHaveFocus()
    expect(elemento.selectionStart).toBe("Lo que escribí.".length)
    elemento.remove()
  })

  it("descartar forgets the draft and keeps what she typed meanwhile as the new one", () => {
    sembrar({ texto: "Lo que escribí." })
    const { result, rerender } = montar()
    rerender({ valor: "Lo de ahora.", guardado: GUARDADO })
    act(() => result.current.descartar())
    expect(result.current.recuperado).toBeNull()
    expect(almacenado()).toMatchObject({ texto: "Lo de ahora.", base: GUARDADO })
  })

  it("descartar with nothing new typed leaves no draft", () => {
    sembrar({ texto: "Lo que escribí." })
    const { result } = montar()
    act(() => result.current.descartar())
    expect(almacenado()).toBeNull()
  })
})

describe("useBorrador when storage fails", () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it("keeps the field working and says it once when storage refuses to write", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("lleno", "QuotaExceededError")
    })
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined)
    const { rerender } = montar()
    rerender({ valor: "Uno.", guardado: GUARDADO })
    esperar(1_000)
    rerender({ valor: "Uno. Dos.", guardado: GUARDADO })
    esperar(1_000)
    expect(error).toHaveBeenCalledTimes(1)
  })

  it("offers nothing and keeps the field working when storage cannot be read", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new DOMException("bloqueado", "SecurityError")
    })
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined)
    const { result } = montar()
    expect(result.current.recuperado).toBeNull()
    expect(error).toHaveBeenCalledTimes(1)
  })
})

describe("useBorrador sweeps", () => {
  it("removes only the drafts older than seven days, and what is not a draft under its prefix", () => {
    window.localStorage.setItem(
      "borrador:otro:1",
      JSON.stringify({ texto: "Viejo.", en: AHORA - VIGENCIA_DEL_BORRADOR_MS - 1, base: "" }),
    )
    window.localStorage.setItem("borrador:otro:2", JSON.stringify({ texto: "Reciente.", en: AHORA - 60_000, base: "" }))
    window.localStorage.setItem("borrador:otro:3", "{roto")
    window.localStorage.setItem("visto:video-1", "1")
    montar()
    expect(window.localStorage.getItem("borrador:otro:1")).toBeNull()
    expect(window.localStorage.getItem("borrador:otro:2")).not.toBeNull()
    expect(window.localStorage.getItem("borrador:otro:3")).toBeNull()
    expect(window.localStorage.getItem("visto:video-1")).toBe("1")
  })
})
