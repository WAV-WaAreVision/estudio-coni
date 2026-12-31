import { describe, expect, it, vi } from "vitest"
import { ERROR_SESION_VENCIDA } from "@/lib/acciones/resultado"
import { CARPETA_CANCELADA, GUARDADO_SIN_INICIAR, YA_LO_SUBISTE } from "@/lib/dominio/biblioteca/subir"
import { TEXTO_PAUSA_DE_BIBLIOTECA } from "@/lib/dominio/pausas"
import {
  type EstadoDeSubida,
  FOTOS_SUBIDAS_EN_OTRA_PARTE,
  faltaSubir,
  type MarcaDeSubida,
  type PasosDeLote,
  type PorSubir,
  subirLote,
} from "@/lib/navegador/subir-lote"

const OK = { ok: true } as const

function preparar(extra: Partial<PasosDeLote> = {}) {
  const finales = new Map<string, EstadoDeSubida>()
  const marcas = new Map<string, MarcaDeSubida>()
  const pasos: PasosDeLote = {
    confirmar: vi.fn(async () => OK),
    descartar: vi.fn(async () => OK),
    alCambiar: (id, marca) => {
      finales.set(id, marca.estado)
      marcas.set(id, marca)
    },
    ...extra,
  }
  return { finales, marcas, pasos }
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
    const { finales, marcas, pasos } = preparar()
    await subirLote([material("a", () => Promise.reject(new Error("No pude subir a.mp4."))), material("b")], pasos)
    expect(pasos.descartar).toHaveBeenCalledWith("m-a")
    expect(marcas.get("a")).toEqual({ estado: "fallo", razon: "No pude subir a.mp4." })
    expect([finales.get("a"), finales.get("b")]).toEqual(["fallo", "listo"])
  })

  it("reports as repeated what was there when creating or when confirming", async () => {
    const { finales, pasos } = preparar({ confirmar: async () => ({ ok: false, error: YA_LO_SUBISTE }) })
    const repetido: PorSubir = { id: "a", crear: async () => ({ ok: true, materialId: null, enviar: async () => {} }) }
    await subirLote([repetido, material("b")], pasos)
    expect([finales.get("a"), finales.get("b")]).toEqual(["repetido", "repetido"])
  })

  it("offers a group again when some of its photos went up elsewhere meanwhile", async () => {
    const { marcas, pasos } = preparar({ confirmar: async () => ({ ok: false, error: YA_LO_SUBISTE }) })
    await subirLote([{ ...material("a"), varios: true }], pasos)
    expect(pasos.descartar).toHaveBeenCalledWith("m-a")
    expect(marcas.get("a")).toEqual({ estado: "fallo", razon: FOTOS_SUBIDAS_EN_OTRA_PARTE })
    expect(faltaSubir(marcas.get("a"))).toBe(true)
  })

  it("keeps the photos that were there of a group that was there in part", async () => {
    const { marcas, pasos } = preparar()
    const enParte: PorSubir = {
      id: "a",
      crear: async () => ({ ok: true, materialId: null, yaEstaban: ["h1"], enviar: async () => {} }),
    }
    await subirLote([enParte], pasos)
    expect(marcas.get("a")).toEqual({ estado: "en_parte", yaEstaban: ["h1"] })
    expect(faltaSubir(marcas.get("a"))).toBe(true)
  })

  it.each([
    ["the session ended", ERROR_SESION_VENCIDA],
    ["the Biblioteca is paused", TEXTO_PAUSA_DE_BIBLIOTECA],
  ])("stops when %s, leaving the rest waiting", async (_, razon) => {
    const { finales, pasos } = preparar()
    const rechazado = (id: string): PorSubir => ({ id, crear: async () => ({ ok: false, error: razon }) })
    const crear = vi.fn(material("c").crear)
    const { detenido } = await subirLote([rechazado("a"), rechazado("b"), { id: "c", crear }], pasos)
    expect(detenido).toBe(razon)
    expect(finales.get("a")).toBe("espera")
    expect(crear).not.toHaveBeenCalled()
  })

  it("tells apart a material that was saved but did not start, which is not uploaded again", async () => {
    const { marcas, pasos } = preparar({ confirmar: async () => ({ ok: false, error: GUARDADO_SIN_INICIAR }) })
    await subirLote([material("a")], pasos)
    expect(marcas.get("a")).toEqual({ estado: "sin_iniciar", materialId: "m-a" })
    expect(faltaSubir(marcas.get("a"))).toBe(false)
    expect(pasos.descartar).not.toHaveBeenCalled()
  })

  it("counts as left to upload what waits or failed, never what is already there", () => {
    expect(
      [undefined, { estado: "espera" } as const, { estado: "fallo", razon: "x" } as const].map(faltaSubir),
    ).toEqual([true, true, true])
    expect([{ estado: "listo" } as const, { estado: "repetido" } as const].map(faltaSubir)).toEqual([false, false])
  })

  it("marks as failed an action that never answered", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {})
    const { finales, pasos } = preparar()
    await subirLote([{ id: "a", crear: () => Promise.reject(new Error("red")) }, material("b")], pasos)
    expect([finales.get("a"), finales.get("b")]).toEqual(["fallo", "listo"])
  })

  it("stops when the folder was cancelled somewhere else, and leaves the rest waiting", async () => {
    const { finales, pasos } = preparar({ confirmar: async () => ({ ok: false, error: CARPETA_CANCELADA }) })
    const { detenido } = await subirLote([material("a"), material("b"), material("c")], pasos)
    expect(detenido).toBe(CARPETA_CANCELADA)
    expect(finales.get("a")).toBe("espera")
    expect(finales.has("c")).toBe(false)
  })
})
