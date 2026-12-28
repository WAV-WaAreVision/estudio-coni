import { describe, expect, it, vi } from "vitest"
import { ERROR_SESION_VENCIDA } from "@/lib/acciones/resultado"
import { YA_LO_SUBISTE } from "@/lib/dominio/biblioteca/subir"
import { type EstadoDeSubida, type PasosDeLote, type PorSubir, subirLote } from "@/lib/navegador/subir-lote"

const OK = { ok: true } as const

function preparar(extra: Partial<PasosDeLote> = {}) {
  const finales = new Map<string, EstadoDeSubida>()
  const razones = new Map<string, string | undefined>()
  const pasos: PasosDeLote = {
    confirmar: vi.fn(async () => OK),
    descartar: vi.fn(async () => OK),
    alCambiar: (id, estado, razon) => {
      finales.set(id, estado)
      razones.set(id, razon)
    },
    ...extra,
  }
  return { finales, razones, pasos }
}

const material = (id: string, enviar: () => Promise<void> = async () => {}): PorSubir => ({
  id,
  crear: async () => ({ ok: true, materialId: `m-${id}`, enviar }),
})

describe("subirLote", () => {
  it("never has more than two materials going up", async () => {
    let ahora = 0
    let maximo = 0
    const lento = async () => {
      maximo = Math.max(maximo, ++ahora)
      await new Promise((r) => setTimeout(r, 5))
      ahora--
    }
    const { finales, pasos } = preparar()
    await subirLote(
      ["a", "b", "c", "d", "e"].map((id) => material(id, lento)),
      pasos,
    )
    expect(maximo).toBe(2)
    expect([...finales.values()]).toEqual(Array(5).fill("listo"))
  })

  it("discards a material whose files failed and goes on with the rest", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {})
    const { finales, razones, pasos } = preparar()
    await subirLote([material("a", () => Promise.reject(new Error("No pude subir a.mp4."))), material("b")], pasos)
    expect(pasos.descartar).toHaveBeenCalledWith("m-a")
    expect(razones.get("a")).toBe("No pude subir a.mp4.")
    expect([finales.get("a"), finales.get("b")]).toEqual(["fallo", "listo"])
  })

  it("reports as repeated what was there when creating or when confirming", async () => {
    const { finales, pasos } = preparar({ confirmar: async () => ({ ok: false, error: YA_LO_SUBISTE }) })
    const repetido: PorSubir = { id: "a", crear: async () => ({ ok: true, materialId: null, enviar: async () => {} }) }
    await subirLote([repetido, material("b")], pasos)
    expect([finales.get("a"), finales.get("b")]).toEqual(["repetido", "repetido"])
  })

  it("stops when the session ended, leaving the rest waiting", async () => {
    const { finales, pasos } = preparar()
    const vencida = (id: string): PorSubir => ({ id, crear: async () => ({ ok: false, error: ERROR_SESION_VENCIDA }) })
    const crear = vi.fn(material("c").crear)
    const { detenido } = await subirLote([vencida("a"), vencida("b"), { id: "c", crear }], pasos)
    expect(detenido).toBe(ERROR_SESION_VENCIDA)
    expect(finales.get("a")).toBe("espera")
    expect(crear).not.toHaveBeenCalled()
  })

  it("marks as failed an action that never answered", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {})
    const { finales, pasos } = preparar()
    await subirLote([{ id: "a", crear: () => Promise.reject(new Error("red")) }, material("b")], pasos)
    expect([finales.get("a"), finales.get("b")]).toEqual(["fallo", "listo"])
  })
})
