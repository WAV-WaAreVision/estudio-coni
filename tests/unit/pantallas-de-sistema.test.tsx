import { describe, expect, it } from "vitest"
import { TEXTOS_DE_SISTEMA } from "@/lib/dominio/pantallas-de-sistema"

// Built from its code point: a literal or escaped em dash would itself break the repo's no-em-dash rule.
const RAYA = String.fromCharCode(0x2014)

describe("the words of the system pages (change 28a)", () => {
  it("says it plainly, in Chilean Spanish, with no em dash", () => {
    expect(TEXTOS_DE_SISTEMA).toEqual({
      noEncontrada: "No encontré esta página.",
      quizasDescartada: "Puede que la pieza se haya descartado.",
      pantallaFallida: "No pude cargar esta pantalla.",
      nadaPerdido: "No se perdió nada de lo que ya firmaste.",
      appFallida: "No pude cargar Conidolly.",
      puedeSerLaConexion: "Puede ser la conexión.",
      intentarDeNuevo: "Intentar de nuevo",
      irAInicio: "Ir a Inicio",
    })
    for (const texto of Object.values(TEXTOS_DE_SISTEMA)) expect(texto).not.toContain(RAYA)
  })
})
