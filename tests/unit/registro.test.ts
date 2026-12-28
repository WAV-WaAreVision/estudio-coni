// @vitest-environment node
import { inspect } from "node:util"
import { describe, expect, it, vi } from "vitest"
import { paraElRegistro } from "@/lib/acciones/registro"
import { aResultado, ERROR_GENERICO } from "@/lib/acciones/resultado"

const DE_LA_BASE = {
  code: "23514",
  message: 'new row for relation "materiales" violates check constraint "x"',
  details: "Failing row contains (1, documento, Nombre: Juana Pérez).",
  hint: null,
}

describe("paraElRegistro", () => {
  it("keeps only the code and the message of a database error, alone or as a cause at any depth", () => {
    const limpio = { code: DE_LA_BASE.code, message: DE_LA_BASE.message }
    expect(paraElRegistro(DE_LA_BASE)).toEqual(limpio)
    expect(paraElRegistro(Object.assign(new Error(DE_LA_BASE.message), DE_LA_BASE))).toEqual(limpio)

    const original = new Error("afuera", { cause: new Error("en medio", { cause: DE_LA_BASE }) })
    const registrado = inspect(paraElRegistro(original), { depth: null })
    expect(registrado).not.toContain("Juana")
    for (const util of ["afuera", "en medio", "23514", "registro.test.ts"]) expect(registrado).toContain(util)
  })

  it("keeps the details when the database was never reached: they hold the network cause", () => {
    const sinRed = { code: "", message: "TypeError: fetch failed", details: "Caused by: ECONNREFUSED", hint: "" }
    const { hint: _, ...registrado } = sinRed
    expect(paraElRegistro(sinRed)).toEqual(registrado)
  })

  it("leaves any other error as it is", () => {
    const conEstado = Object.assign(new Error("R2 caído", { cause: new Error("red") }), { status: 503 })
    expect(paraElRegistro(conEstado)).toBe(conEstado)
    expect(paraElRegistro("texto")).toBe("texto")
  })

  it("keeps what an error carries besides its cause", () => {
    const error = Object.assign(new Error("No pude", { cause: DE_LA_BASE }), { status: 400 })
    expect(paraElRegistro(error)).toMatchObject({ message: "No pude", status: 400 })
  })
})

describe("aResultado", () => {
  it("never logs the row the database refused", async () => {
    const consola = vi.spyOn(console, "error").mockImplementation(() => {})
    const respuesta = await aResultado("crearMaterial", async () => {
      throw new Error("No pude crear el material", { cause: DE_LA_BASE })
    })
    expect(respuesta).toEqual({ ok: false, error: ERROR_GENERICO })
    const registrado = inspect(consola.mock.calls, { depth: null })
    expect(registrado).toContain("23514")
    expect(registrado).not.toContain("Juana")
  })
})
