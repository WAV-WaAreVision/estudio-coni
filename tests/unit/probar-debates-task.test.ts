// @vitest-environment node
import { describe, expect, it } from "vitest"
import { COLA_DE_MANTENIMIENTO } from "../../trigger/mantenimiento"
import {
  borrarParesDeDebateTask,
  CONFIGURACION_DE_DEBATES,
  EntradaDeLaPrueba,
  probarDebatesTask,
} from "../../trigger/probar-debates"

describe("debate tasks", () => {
  it("load with the ids the runbook uses", () => {
    expect(probarDebatesTask.id).toBe("probar-debates")
    expect(borrarParesDeDebateTask.id).toBe("borrar-pares-de-debate")
  })

  it("run on the maintenance queue, never retry and have an hour", () => {
    expect(CONFIGURACION_DE_DEBATES.queue).toBe(COLA_DE_MANTENIMIENTO)
    expect(CONFIGURACION_DE_DEBATES.retry).toEqual({ maxAttempts: 1 })
    expect(CONFIGURACION_DE_DEBATES.maxDuration).toBe(3600)
  })

  it("take every pending pair and a cap of US$ 1.50 by default, and never a cap over US$ 3", () => {
    expect(EntradaDeLaPrueba.parse(undefined)).toEqual({ topeUsd: 1.5 })
    expect(EntradaDeLaPrueba.parse({ limite: 25 })).toEqual({ limite: 25, topeUsd: 1.5 })
    expect(EntradaDeLaPrueba.safeParse({ topeUsd: 3.01 }).success).toBe(false)
    expect(EntradaDeLaPrueba.safeParse({ limite: 0 }).success).toBe(false)
  })
})
