import { act, renderHook, waitFor } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { useFirma } from "@/components/use-firma"
import { ERROR_SESION_VENCIDA } from "@/lib/acciones/resultado"

const { push } = vi.hoisted(() => ({ push: vi.fn() }))
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, replace: vi.fn(), refresh: vi.fn() }) }))

const red = () => new TypeError("Failed to fetch")
const sinEspera = () => Promise.resolve()

beforeEach(() => {
  push.mockReset()
  vi.spyOn(console, "error").mockImplementation(() => undefined)
})

describe("useFirma", () => {
  it("signs, calls back with the answer and leaves nothing on screen", async () => {
    const { result } = renderHook(() => useFirma({ esperar: sinEspera }))
    const alFirmar = vi.fn()
    act(() => result.current.firmar(() => Promise.resolve({ ok: true as const, version: 6 }), alFirmar))
    await waitFor(() => expect(alFirmar).toHaveBeenCalledWith({ ok: true, version: 6 }))
    expect(result.current).toMatchObject({ pendiente: false, error: null, caida: false, anuncio: "" })
  })

  it("announces a retry while it waits, and signs on the retry", async () => {
    let soltar: () => void = () => undefined
    const esperar = () =>
      new Promise<void>((listo) => {
        soltar = listo
      })
    const accion = vi.fn().mockRejectedValueOnce(red()).mockResolvedValue({ ok: true, version: 6 })
    const alFirmar = vi.fn()
    const { result } = renderHook(() => useFirma({ esperar }))

    act(() => result.current.firmar(accion, alFirmar))
    await waitFor(() => expect(result.current.anuncio).toBe("Reintentando solo · 1 de 3"))
    expect(result.current.pendiente).toBe(true)
    await act(async () => soltar())

    await waitFor(() => expect(alFirmar).toHaveBeenCalledTimes(1))
    expect(result.current.anuncio).toBe("")
  })

  it("drops after the last retry, and «Reintentar ahora» runs the same signature again", async () => {
    const accion = vi.fn().mockRejectedValue(red())
    const alFirmar = vi.fn()
    const { result } = renderHook(() => useFirma({ esperar: sinEspera }))

    act(() => result.current.firmar(accion, alFirmar))
    await waitFor(() => expect(result.current.caida).toBe(true))
    expect(accion).toHaveBeenCalledTimes(4)
    expect(result.current.pendiente).toBe(false)

    accion.mockResolvedValue({ ok: true, version: 6 })
    act(() => result.current.reintentar())
    expect(result.current.caida).toBe(false)
    await waitFor(() => expect(alFirmar).toHaveBeenCalledWith({ ok: true, version: 6 }))
  })

  it("closes the dropped block without signing", async () => {
    const { result } = renderHook(() => useFirma({ esperar: sinEspera }))
    act(() => result.current.firmar(() => Promise.reject(red()), vi.fn()))
    await waitFor(() => expect(result.current.caida).toBe(true))
    act(() => result.current.cerrarCaida())
    expect(result.current.caida).toBe(false)
  })

  it("shows a refusal as an error and never retries it", async () => {
    const accion = vi.fn().mockResolvedValue({ ok: false, error: "Esto cambió mientras lo revisabas." })
    const { result } = renderHook(() => useFirma({ esperar: sinEspera }))
    act(() => result.current.firmar(accion, vi.fn()))
    await waitFor(() => expect(result.current.error).toBe("Esto cambió mientras lo revisabas."))
    expect(accion).toHaveBeenCalledTimes(1)
    expect(result.current.caida).toBe(false)
  })

  it("goes to sign in when the session ended", async () => {
    const { result } = renderHook(() => useFirma({ esperar: sinEspera }))
    act(() =>
      result.current.firmar(() => Promise.resolve({ ok: false as const, error: ERROR_SESION_VENCIDA }), vi.fn()),
    )
    await waitFor(() => expect(push).toHaveBeenCalledWith("/ingreso"))
    expect(result.current.error).toBeNull()
  })

  it("stops when the screen goes away during a wait: no more tries, no callback, no navigation", async () => {
    let soltar: () => void = () => undefined
    const esperar = () =>
      new Promise<void>((listo) => {
        soltar = listo
      })
    const accion = vi.fn().mockRejectedValueOnce(red()).mockResolvedValue({ ok: false, error: ERROR_SESION_VENCIDA })
    const alFirmar = vi.fn()
    const { result, unmount } = renderHook(() => useFirma({ esperar }))

    act(() => result.current.firmar(accion, alFirmar))
    await waitFor(() => expect(result.current.anuncio).toBe("Reintentando solo · 1 de 3"))
    unmount()
    await act(async () => soltar())
    await act(() => new Promise<void>((listo) => setTimeout(listo, 0)))

    expect(accion).toHaveBeenCalledTimes(1)
    expect(alFirmar).not.toHaveBeenCalled()
    expect(push).not.toHaveBeenCalled()
  })
})
