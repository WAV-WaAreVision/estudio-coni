import { describe, expect, it } from "vitest"
import { textosDeMinutosFaltantes } from "@/lib/dominio/biblioteca/minutos-faltantes"

describe("textosDeMinutosFaltantes (5c)", () => {
  it("says nothing when Gemini missed nothing", () => {
    expect(textosDeMinutosFaltantes(null)).toEqual([])
    expect(textosDeMinutosFaltantes([])).toEqual([])
  })

  it("writes one line per gap, in m:ss", () => {
    expect(
      textosDeMinutosFaltantes([
        { desde: 2490, hasta: 2690 },
        { desde: 65, hasta: 200 },
      ]),
    ).toEqual([
      "Faltan 3:20 min (41:30 a 44:50) que Gemini no transcribió.",
      "Faltan 2:15 min (1:05 a 3:20) que Gemini no transcribió.",
    ])
  })

  it("writes h:mm:ss past an hour", () => {
    expect(textosDeMinutosFaltantes([{ desde: 3590, hasta: 7385.4 }])).toEqual([
      "Faltan 1:03:15 min (59:50 a 2:03:05) que Gemini no transcribió.",
    ])
  })
})
