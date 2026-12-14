// @vitest-environment node
import { describe, expect, it } from "vitest"
import {
  aplicarAtribucionTask,
  CONFIGURACION_DE_ATRIBUCION,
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
})
