import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { Resultado } from "@/lib/acciones/resultado"
import {
  esperaDelReintento,
  firmarConReintento,
  INTENTOS_DE_FIRMA,
  TEXTO_FIRMA_CAIDA,
  TEXTO_REINTENTAR_AHORA,
  TEXTO_VOLVER_A_LA_PIEZA,
  textoDeReintento,
} from "@/lib/dominio/firma-con-reintento"

const red = () => new TypeError("Failed to fetch")
const firmada: Resultado<{ version: number }> = { ok: true, version: 6 }
const esperarReal = (ms: number) => new Promise<void>((listo) => setTimeout(listo, ms))

beforeEach(() => {
  vi.useFakeTimers()
  vi.spyOn(console, "error").mockImplementation(() => undefined)
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe("the words", () => {
  it("counts the retries out of three and says the dropped signature calmly", () => {
    expect(INTENTOS_DE_FIRMA).toBe(3)
    expect(textoDeReintento(1)).toBe("Reintentando solo · 1 de 3")
    expect(textoDeReintento(3)).toBe("Reintentando solo · 3 de 3")
    expect(TEXTO_FIRMA_CAIDA).toBe("No se pudo guardar tu firma. Todavía no se publicó nada y tu texto está intacto.")
    expect(TEXTO_REINTENTAR_AHORA).toBe("Reintentar ahora")
    expect(TEXTO_VOLVER_A_LA_PIEZA).toBe("Volver a la pieza")
  })

  it("waits 1, 2 and 4 seconds before each retry", () => {
    expect([1, 2, 3].map(esperaDelReintento)).toEqual([1000, 2000, 4000])
  })
})

describe("firmarConReintento", () => {
  it("answers at once when the first try answers", async () => {
    const firmar = vi.fn().mockResolvedValue(firmada)
    const avisar = vi.fn()
    expect(await firmarConReintento(firmar, avisar, esperarReal)).toEqual({ tipo: "respuesta", resultado: firmada })
    expect(firmar).toHaveBeenCalledTimes(1)
    expect(avisar).not.toHaveBeenCalled()
  })

  it("retries a network failure after one second and answers on the second try", async () => {
    const firmar = vi.fn().mockRejectedValueOnce(red()).mockResolvedValue(firmada)
    const avisar = vi.fn()
    const salida = firmarConReintento(firmar, avisar, esperarReal)

    await vi.advanceTimersByTimeAsync(999)
    expect(firmar).toHaveBeenCalledTimes(1)
    expect(avisar).toHaveBeenCalledWith(1)
    await vi.advanceTimersByTimeAsync(1)

    expect(await salida).toEqual({ tipo: "respuesta", resultado: firmada })
    expect(firmar).toHaveBeenCalledTimes(2)
  })

  it("gives up after the first try and three retries, about 7 seconds, and says it dropped", async () => {
    const firmar = vi.fn().mockRejectedValue(red())
    const avisar = vi.fn()
    const salida = firmarConReintento(firmar, avisar, esperarReal)

    await vi.advanceTimersByTimeAsync(7000)

    expect(await salida).toEqual({ tipo: "caida" })
    expect(firmar).toHaveBeenCalledTimes(4)
    expect(avisar.mock.calls).toEqual([[1], [2], [3]])
  })

  it("never retries an answer, even a refusal: the server heard her", async () => {
    const rechazo: Resultado = { ok: false, error: "Esto cambió mientras lo revisabas y no quedó aprobado." }
    const firmar = vi.fn().mockResolvedValue(rechazo)
    const avisar = vi.fn()
    expect(await firmarConReintento(firmar, avisar, esperarReal)).toEqual({ tipo: "respuesta", resultado: rechazo })
    expect(firmar).toHaveBeenCalledTimes(1)
    expect(avisar).not.toHaveBeenCalled()
  })

  it("uses the wait it is given", async () => {
    const firmar = vi.fn().mockRejectedValueOnce(red()).mockResolvedValue(firmada)
    const esperar = vi.fn().mockResolvedValue(undefined)
    await firmarConReintento(firmar, vi.fn(), esperar)
    expect(esperar).toHaveBeenCalledWith(1000)
  })

  it("stops without another try once its signal is aborted during a wait", async () => {
    const firmar = vi.fn().mockRejectedValueOnce(red()).mockResolvedValue(firmada)
    const avisar = vi.fn()
    const controlador = new AbortController()
    const esperar = vi.fn(async () => controlador.abort())

    expect(await firmarConReintento(firmar, avisar, esperar, controlador.signal)).toEqual({ tipo: "cancelada" })
    expect(firmar).toHaveBeenCalledTimes(1)
  })

  it("never tries when its signal is already aborted", async () => {
    const firmar = vi.fn().mockResolvedValue(firmada)
    expect(await firmarConReintento(firmar, vi.fn(), esperarReal, AbortSignal.abort())).toEqual({ tipo: "cancelada" })
    expect(firmar).not.toHaveBeenCalled()
  })
})
