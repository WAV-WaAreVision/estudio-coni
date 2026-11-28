// @vitest-environment node
import { describe, expect, it } from "vitest"
import { COLA_DE_MANTENIMIENTO } from "../../trigger/mantenimiento"
import {
  aplicarTraduccionTask,
  CONFIGURACION_DE_TRADUCCION,
  probarTraduccionTask,
  revertirTraduccionTask,
} from "../../trigger/traducir-etiquetas"

describe("tags translation tasks", () => {
  it("load with the ids the runbook uses", () => {
    expect(probarTraduccionTask.id).toBe("probar-traduccion")
    expect(aplicarTraduccionTask.id).toBe("aplicar-traduccion")
    expect(revertirTraduccionTask.id).toBe("revertir-traduccion")
  })

  it("run on the maintenance queue, so topic jobs never run during a translation", () => {
    expect(CONFIGURACION_DE_TRADUCCION.queue).toBe(COLA_DE_MANTENIMIENTO)
  })

  it("never retry, since a retry would pay again, and have an hour for about twenty sequential requests", () => {
    expect(CONFIGURACION_DE_TRADUCCION.retry).toEqual({ maxAttempts: 1 })
    expect(CONFIGURACION_DE_TRADUCCION.maxDuration).toBe(3600)
  })
})
