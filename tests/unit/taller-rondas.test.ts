import { describe, expect, it } from "vitest"
import { rondaEnCurso, rondaReintentable } from "@/lib/dominio/taller/rondas"

const AHORA = new Date("2026-12-08T15:00:00Z").getTime()
const hace = (minutos: number) => new Date(AHORA - minutos * 60_000).toISOString()

describe("rondaReintentable", () => {
  it.each([
    [{ estado: "fallida", pedidaEn: hace(1), tomadaEn: null }, true],
    [{ estado: "pedida", pedidaEn: hace(1), tomadaEn: null }, false],
    [{ estado: "pedida", pedidaEn: hace(3), tomadaEn: null }, true],
    [{ estado: "generando", pedidaEn: hace(20), tomadaEn: hace(10) }, false],
    [{ estado: "generando", pedidaEn: hace(20), tomadaEn: hace(16) }, true],
    [{ estado: "lista", pedidaEn: hace(20), tomadaEn: hace(16) }, false],
  ] as const)("handles %o", (ronda, esperado) => {
    expect(rondaReintentable(ronda, AHORA)).toBe(esperado)
  })
})

describe("rondaEnCurso", () => {
  it("is running when it waits or writes", () => {
    expect(rondaEnCurso("pedida")).toBe(true)
    expect(rondaEnCurso("generando")).toBe(true)
    expect(rondaEnCurso("lista")).toBe(false)
  })
})
