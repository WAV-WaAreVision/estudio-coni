import { describe, expect, it } from "vitest"
import {
  type Borrador,
  borradorVencido,
  borradorVigente,
  claveDeBorrador,
  ESPERA_DEL_BORRADOR_MS,
  leerBorrador,
  mismoTexto,
  PREFIJO_DEL_BORRADOR,
  VIGENCIA_DEL_BORRADOR_MS,
} from "@/lib/dominio/borrador"

const AHORA = Date.UTC(2026, 11, 8, 15)
const BORRADOR: Borrador = { texto: "Hola, hoy hablamos del deseo y del cansancio.", en: AHORA, base: "Hola." }

describe("claveDeBorrador", () => {
  it("names the field and its record under one prefix", () => {
    expect(claveDeBorrador("guion", "p1")).toBe("borrador:guion:p1")
    expect(claveDeBorrador("guion", "p1").startsWith(PREFIJO_DEL_BORRADOR)).toBe(true)
  })
})

describe("the waits", () => {
  it("keeps a draft seven days and writes one second after the last change", () => {
    expect(VIGENCIA_DEL_BORRADOR_MS).toBe(7 * 24 * 3_600_000)
    expect(ESPERA_DEL_BORRADOR_MS).toBe(1_000)
  })
})

describe("leerBorrador", () => {
  it("reads a stored draft", () => {
    expect(leerBorrador(JSON.stringify(BORRADOR))).toEqual(BORRADOR)
  })

  it("answers null when there is nothing, when it is not JSON, or when it is not a draft", () => {
    expect(leerBorrador(null)).toBeNull()
    expect(leerBorrador("{no es json")).toBeNull()
    expect(leerBorrador("[]")).toBeNull()
    expect(leerBorrador(JSON.stringify({ texto: 1, en: AHORA, base: "" }))).toBeNull()
    expect(leerBorrador(JSON.stringify({ texto: "a", base: "" }))).toBeNull()
  })
})

describe("mismoTexto", () => {
  it("ignores trailing spaces and line breaks only", () => {
    expect(mismoTexto("Hola.  \n", "Hola.")).toBe(true)
    expect(mismoTexto("  Hola.", "Hola.")).toBe(false)
  })
})

describe("borradorVigente", () => {
  it("is null without a draft", () => {
    expect(borradorVigente(null, "Hola.", AHORA)).toBeNull()
  })

  it("keeps a draft of exactly seven days and drops an older one", () => {
    expect(borradorVencido(BORRADOR, AHORA + VIGENCIA_DEL_BORRADOR_MS)).toBe(false)
    expect(borradorVigente(BORRADOR, "Hola.", AHORA + VIGENCIA_DEL_BORRADOR_MS)).not.toBeNull()
    expect(borradorVencido(BORRADOR, AHORA + VIGENCIA_DEL_BORRADOR_MS + 1)).toBe(true)
    expect(borradorVigente(BORRADOR, "Hola.", AHORA + VIGENCIA_DEL_BORRADOR_MS + 1)).toBeNull()
  })

  it("is null when the draft says what is saved now, trailing spaces aside", () => {
    expect(borradorVigente(BORRADOR, BORRADOR.texto, AHORA)).toBeNull()
    expect(borradorVigente(BORRADOR, `${BORRADOR.texto} \n`, AHORA)).toBeNull()
  })

  it("brings the text back, current while the saved text is the one she started from", () => {
    expect(borradorVigente(BORRADOR, "Hola.", AHORA)).toEqual({ texto: BORRADOR.texto, desactualizado: false })
    expect(borradorVigente(BORRADOR, "Hola.\n", AHORA)).toEqual({ texto: BORRADOR.texto, desactualizado: false })
  })

  it("says it is from an older text when the saved one changed after she started", () => {
    expect(borradorVigente(BORRADOR, "Otra versión de Claude.", AHORA)).toEqual({
      texto: BORRADOR.texto,
      desactualizado: true,
    })
  })
})
