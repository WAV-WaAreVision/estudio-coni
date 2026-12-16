// @vitest-environment node
import { describe, expect, it } from "vitest"
import { conLineaDeFuente, DE_CONI, describirFuente, fuentesCitadas, lineaDeFuente } from "@/lib/dominio/fuente"
import { AVISO_AVATAR, LINEAS_AYUDA } from "@/lib/dominio/revision"

const de = (autor: string, titulo: string | null = null, anio: number | null = null) => ({
  deConi: false,
  fuente: { autor, titulo, anio },
})
const deConi = { deConi: true, fuente: { autor: "Constanza del Rosario", titulo: "Notas", anio: 2026 } }
const SIMPOSIO = { nombre: "AI for Mental Health Symposium", anio: 2026 }
const enEvento = (
  autor: string,
  esPersona: boolean,
  evento: { nombre: string; anio: number | null } = SIMPOSIO,
  anio: number | null = 2026,
) => ({ deConi: false, esPersona, fuente: { autor, titulo: `${autor} - AI4MH Symposium 2026`, anio, evento } })

describe("lineaDeFuente", () => {
  it.each([
    [
      "one source with title and year",
      [de("Stanford", "AI for Mental Health", 2026)],
      "Fuente: Stanford · AI for Mental Health (2026)",
    ],
    ["one source without year", [de("Stanford", "AI for Mental Health")], "Fuente: Stanford · AI for Mental Health"],
    ["one source without title (a year alone is dropped)", [de("Stanford", null, 2026)], "Fuente: Stanford"],
    [
      "the same source twice counts once",
      [de("OMS", "Informe", 2025), de("OMS", "Informe", 2025)],
      "Fuente: OMS · Informe (2025)",
    ],
    ["two sources", [de("OMS", "Informe", 2025), de("APA", "Guía")], "Fuentes: OMS · Informe (2025); APA · Guía"],
    ["four sources", [de("A", "1"), de("B", "2"), de("C", "3"), de("D", "4")], "Fuentes: A · 1; B · 2 y 2 más"],
    ["Coni's claims next to others are left out", [deConi, de("OMS", "Informe")], "Fuente: OMS · Informe"],
    ["only Coni's own claims", [deConi], DE_CONI],
  ])("%s", (_caso, apoyos, esperada) => {
    expect(lineaDeFuente(apoyos)).toBe(esperada)
  })

  it("has no line without claims", () => {
    expect(lineaDeFuente([])).toBeNull()
  })

  it("has no line for a backing stored before sources existed", () => {
    expect(lineaDeFuente([{ deConi: false }, { deConi: false, fuente: undefined }])).toBeNull()
  })
})

describe("lineaDeFuente with an event (change 5d-2)", () => {
  it.each([
    [
      "one speaker",
      [enEvento("Kilian M. Pohl", true)],
      "Fuente: Kilian M. Pohl, en el AI for Mental Health Symposium (2026)",
    ],
    [
      "the same speaker twice counts once",
      [enEvento("Kilian M. Pohl", true), enEvento("Kilian M. Pohl", true)],
      "Fuente: Kilian M. Pohl, en el AI for Mental Health Symposium (2026)",
    ],
    [
      "two speakers",
      [enEvento("Kilian M. Pohl", true), enEvento("Jane P. Kim", true)],
      "Fuente: Kilian M. Pohl y Jane P. Kim, en el AI for Mental Health Symposium (2026)",
    ],
    [
      "three speakers",
      [enEvento("Kilian M. Pohl", true), enEvento("Jane P. Kim", true), enEvento("Nils Hagen", true)],
      "Fuente: Kilian M. Pohl, Jane P. Kim y 1 más, en el AI for Mental Health Symposium (2026)",
    ],
    [
      "only the institution",
      [enEvento("Stanford AI for Mental Health", false)],
      "Fuente: AI for Mental Health Symposium (2026)",
    ],
    [
      "a person and the institution name the person only",
      [enEvento("Stanford AI for Mental Health", false), enEvento("Kilian M. Pohl", true)],
      "Fuente: Kilian M. Pohl, en el AI for Mental Health Symposium (2026)",
    ],
    [
      "the material's year when the event has none",
      [enEvento("Ana Pérez", true, { nombre: "Simposio X", anio: null }, 2025)],
      "Fuente: Ana Pérez, en el Simposio X (2025)",
    ],
    [
      "no year at all, no parentheses",
      [enEvento("Ana Pérez", true, { nombre: "Simposio X", anio: null }, null)],
      "Fuente: Ana Pérez, en el Simposio X",
    ],
    [
      "an event and a work",
      [enEvento("Kilian M. Pohl", true), de("OMS", "Informe", 2025)],
      "Fuentes: Kilian M. Pohl, en el AI for Mental Health Symposium (2026); OMS · Informe (2025)",
    ],
    [
      "three groups",
      [enEvento("Kilian M. Pohl", true), de("OMS", "Informe", 2025), de("APA", "Guía")],
      "Fuentes: Kilian M. Pohl, en el AI for Mental Health Symposium (2026); OMS · Informe (2025) y 1 más",
    ],
  ])("%s", (_caso, apoyos, esperada) => {
    expect(lineaDeFuente(apoyos)).toBe(esperada)
  })
})

describe("fuentesCitadas", () => {
  it("cites the first two third-party sources, in order", () => {
    expect(fuentesCitadas([deConi, de("A", "1"), de("B", "2"), de("C", "3")]).map(describirFuente)).toEqual([
      "A · 1",
      "B · 2",
    ])
  })

  it("gives the writer an event's speakers as one source, as the line names them", () => {
    expect(
      fuentesCitadas([enEvento("Kilian M. Pohl", true), enEvento("Jane P. Kim", true)]).map(describirFuente),
    ).toEqual(["Kilian M. Pohl y Jane P. Kim, en el AI for Mental Health Symposium (2026)"])
  })
})

describe("conLineaDeFuente", () => {
  const texto = `Un texto.\n\n#salud\n\n${AVISO_AVATAR}`

  it("puts the line right before the avatar notice", () => {
    expect(conLineaDeFuente(texto, "Fuente: OMS · Informe")).toBe(
      `Un texto.\n\n#salud\n\nFuente: OMS · Informe\n\n${AVISO_AVATAR}`,
    )
  })

  it("goes after the help lines, which come before the notice", () => {
    const conAyuda = `Un texto.\n\n${LINEAS_AYUDA}\n\n${AVISO_AVATAR}`
    expect(conLineaDeFuente(conAyuda, "Fuente: OMS")).toBe(
      `Un texto.\n\n${LINEAS_AYUDA}\n\nFuente: OMS\n\n${AVISO_AVATAR}`,
    )
  })

  it.each([
    ["on the same line", `Un texto. ${AVISO_AVATAR}`],
    ["after a single line break", `Un texto.\n${AVISO_AVATAR}`],
    ["after a blank line", `Un texto.\n\n${AVISO_AVATAR}`],
  ])("sets the line apart as its own paragraph when the notice is %s", (_caso, conAviso) => {
    expect(conLineaDeFuente(conAviso, "Fuente: OMS")).toBe(`Un texto.\n\nFuente: OMS\n\n${AVISO_AVATAR}`)
  })

  it("adds it at the end when the notice is missing (the revision blocks that anyway)", () => {
    expect(conLineaDeFuente("Un texto.", "Fuente: OMS")).toBe("Un texto.\n\nFuente: OMS")
  })

  it("changes nothing without a line, for Coni's own words, or when the line is already there", () => {
    expect(conLineaDeFuente(texto, null)).toBe(texto)
    expect(conLineaDeFuente(texto, DE_CONI)).toBe(texto)
    const conLinea = conLineaDeFuente(texto, "Fuente: OMS")
    expect(conLineaDeFuente(conLinea, "Fuente: OMS")).toBe(conLinea)
  })
})
