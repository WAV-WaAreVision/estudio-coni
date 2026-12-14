// @vitest-environment node
import { describe, expect, it } from "vitest"
import {
  aplicarAtribucionTask,
  CONFIGURACION_DE_ATRIBUCION,
  EntradaDeAplicar,
  probarAtribucionTask,
  revertirAtribucionTask,
} from "../../trigger/atribuir-simposio"
import { COLA_DE_MANTENIMIENTO } from "../../trigger/mantenimiento"

describe("symposium attribution tasks", () => {
  it("load with the ids the runbook uses", () => {
    expect(probarAtribucionTask.id).toBe("probar-atribucion")
    expect(aplicarAtribucionTask.id).toBe("aplicar-atribucion")
    expect(revertirAtribucionTask.id).toBe("revertir-atribucion")
  })

  it("run on the maintenance queue, never retry and have an hour", () => {
    expect(CONFIGURACION_DE_ATRIBUCION).toEqual({
      queue: COLA_DE_MANTENIMIENTO,
      retry: { maxAttempts: 1 },
      maxDuration: 3600,
    })
  })

  it("let aplicar take a list of confirmed names, empty by default", () => {
    const material = "11111111-1111-4111-8111-111111111111"
    expect(EntradaDeAplicar.parse({ materiales: [material] }).confirmar).toEqual([])
    const confirmar = [{ materialId: material, etiqueta: "Hablante 2", nombre: "Vaile Wright" }]
    expect(EntradaDeAplicar.parse({ materiales: [material], confirmar }).confirmar).toEqual(confirmar)
    expect(() =>
      EntradaDeAplicar.parse({ confirmar: [{ materialId: "x", etiqueta: "Hablante 2", nombre: "A" }] }),
    ).toThrow()
    expect(EntradaDeAplicar.parse(undefined).materiales).toHaveLength(6)
  })
})
