import { describe, expect, it, vi } from "vitest"
import { abrirHuellas } from "@/lib/navegador/huella"

/** A worker that answers only when the test says so. */
function preparar() {
  const pedidos: { id: number; archivo: Blob }[] = []
  const worker = {
    onmessage: null as ((evento: MessageEvent) => void) | null,
    onerror: null as ((evento: ErrorEvent) => void) | null,
    postMessage: (pedido: { id: number; archivo: Blob }) => void pedidos.push(pedido),
    terminate: vi.fn(),
  }
  return {
    pedidos,
    worker,
    huellas: abrirHuellas(() => worker as unknown as Worker),
    contestar: (data: object) => worker.onmessage?.(new MessageEvent("message", { data })),
    romper: () => worker.onerror?.(new ErrorEvent("error", { message: "se cayó" })),
  }
}

const ARCHIVO = new Blob(["x"])

describe("abrirHuellas", () => {
  it("gives each file its own answer, in any order", async () => {
    const { huellas, contestar } = preparar()
    const una = huellas.de(ARCHIVO)
    const otra = huellas.de(ARCHIVO)
    contestar({ id: 1, huella: "b" })
    contestar({ id: 0, huella: "a" })
    expect(await Promise.all([una, otra])).toEqual(["a", "b"])
  })

  it("rejects only the file that could not be read", async () => {
    const { huellas, contestar } = preparar()
    const mala = huellas.de(ARCHIVO)
    const buena = huellas.de(ARCHIVO)
    contestar({ id: 0, error: "no se lee" })
    contestar({ id: 1, huella: "b" })
    await expect(mala).rejects.toThrow("no se lee")
    expect(await buena).toBe("b")
  })

  it("rejects what waited and what comes after the worker broke", async () => {
    const { huellas, romper, pedidos } = preparar()
    const esperando = huellas.de(ARCHIVO)
    romper()
    await expect(esperando).rejects.toThrow("se cayó")
    await expect(huellas.de(ARCHIVO)).rejects.toThrow("se cayó")
    expect(pedidos).toHaveLength(1)
  })

  it("rejects what waited and what comes after closing", async () => {
    const { huellas, worker } = preparar()
    const esperando = huellas.de(ARCHIVO)
    huellas.cerrar()
    expect(worker.terminate).toHaveBeenCalled()
    await expect(esperando).rejects.toThrow("Se cerró la revisión.")
    await expect(huellas.de(ARCHIVO)).rejects.toThrow("Se cerró la revisión.")
  })
})
