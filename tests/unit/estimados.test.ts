// @vitest-environment node
import { describe, expect, it } from "vitest"
import * as estimados from "@/lib/dominio/estimados"
import * as comun from "@/lib/produccion/comun"

describe("estimados", () => {
  it("keeps every reservation at the value the server reserved before the move", () => {
    expect(estimados.ESTIMADO_GUION_CLAUDE_USD).toBe(0.5)
    expect(estimados.ESTIMADO_CARRUSEL_CLAUDE_USD).toBe(0.5)
    expect(estimados.ESTIMADO_ACORTAR_CLAUDE_USD).toBe(0.2)
    expect(estimados.ESTIMADO_POR_GUION_USD).toBe(1.1)
    expect(estimados.ESTIMADO_REVISION_USD).toBe(0.1)
    expect(estimados.ESTIMADO_CLASIFICAR_USD).toBe(0.1)
    expect(estimados.MINIMO_USD).toBe(0.0001)
  })

  it("prices a voice by its characters and never below the minimum", () => {
    expect(estimados.estimarCostoVoz("x".repeat(1000))).toBe(0.3)
    expect(estimados.estimarCostoVoz("")).toBe(estimados.MINIMO_USD)
  })

  it("is what lib/produccion/comun hands the runs, so both read one number", () => {
    expect(comun.ESTIMADO_GUION_CLAUDE_USD).toBe(estimados.ESTIMADO_GUION_CLAUDE_USD)
    expect(comun.ESTIMADO_CARRUSEL_CLAUDE_USD).toBe(estimados.ESTIMADO_CARRUSEL_CLAUDE_USD)
    expect(comun.ESTIMADO_ACORTAR_CLAUDE_USD).toBe(estimados.ESTIMADO_ACORTAR_CLAUDE_USD)
    expect(comun.ESTIMADO_POR_GUION_USD).toBe(estimados.ESTIMADO_POR_GUION_USD)
    expect(comun.estimarCostoVoz).toBe(estimados.estimarCostoVoz)
    expect(comun.aCuatroDecimales).toBe(estimados.aCuatroDecimales)
    expect(comun.MINIMO_USD).toBe(estimados.MINIMO_USD)
  })
})
