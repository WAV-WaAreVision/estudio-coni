// @vitest-environment node
import { describe, expect, it } from "vitest"
import { CLAUDE_ESPERA_MOTOR_MS } from "@/lib/produccion/deps-reales"
import { ENTRADA_DEL_TALLER } from "@/lib/taller/tarea"
import { COLA_DEL_TALLER, CONFIGURACION_TALLER, tallerCombinarTask } from "../../trigger/taller-combinar"

describe("tallerCombinarTask", () => {
  it("loads with the id the app triggers, on a queue of its own with one run at a time", () => {
    expect(tallerCombinarTask.id).toBe("taller-combinar")
    expect(CONFIGURACION_TALLER.queue).toBe(COLA_DEL_TALLER)
    expect(COLA_DEL_TALLER.concurrencyLimit).toBe(1)
  })

  it("leaves room for one whole Claude wait inside its maximum duration", () => {
    expect(CLAUDE_ESPERA_MOTOR_MS).toBeLessThan(CONFIGURACION_TALLER.maxDuration * 1000)
  })

  it("accepts a round and an attempt and refuses anything else", () => {
    expect(ENTRADA_DEL_TALLER.safeParse({ rondaId: "11111111-1111-4111-8111-111111111111", intento: 2 }).success).toBe(
      true,
    )
    expect(ENTRADA_DEL_TALLER.safeParse({ rondaId: "x", intento: 0 }).success).toBe(false)
  })
})
