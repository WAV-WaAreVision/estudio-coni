import { describe, expect, it } from "vitest"
import { esReintentoDeFirma } from "@/lib/dominio/firma-repetida"

describe("esReintentoDeFirma", () => {
  it("accepts the version she saw plus one in the state the signature leaves", () => {
    expect(esReintentoDeFirma({ version: 6, estado: "en_render" }, 5, "en_render")).toBe(true)
  })

  it("refuses the same version, two versions later, and an older one", () => {
    expect(esReintentoDeFirma({ version: 5, estado: "en_render" }, 5, "en_render")).toBe(false)
    expect(esReintentoDeFirma({ version: 7, estado: "en_render" }, 5, "en_render")).toBe(false)
    expect(esReintentoDeFirma({ version: 4, estado: "en_render" }, 5, "en_render")).toBe(false)
  })

  it("refuses the next version in any other state: somebody else changed the piece", () => {
    expect(esReintentoDeFirma({ version: 6, estado: "guion_por_aprobar" }, 5, "en_render")).toBe(false)
    expect(esReintentoDeFirma({ version: 6, estado: "programado" }, 5, "armando_carrusel")).toBe(false)
  })
})
