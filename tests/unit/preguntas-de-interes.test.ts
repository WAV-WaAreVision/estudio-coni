import { describe, expect, it } from "vitest"
import {
  type EstadoDePregunta,
  lineaDeConfirmar,
  lineaDePreguntas,
  type PreguntaDeInteres,
  pendientes,
  preguntaDe,
  preguntaQueSeApaga,
  progreso,
  RUTA_DE_PREGUNTAS,
  TEXTOS_DE_PREGUNTAS,
} from "@/lib/dominio/biblioteca/preguntas-de-interes"

const item = (estado: EstadoDePregunta, posicion: number): PreguntaDeInteres => ({
  posicion,
  temaId: `t${posicion}`,
  red: "linkedin",
  tipo: "adivinanza",
  estado,
  nombre: "Duelo",
  adivinanza: null,
  renovadoEn: null,
})

describe("preguntas de interés", () => {
  it("asks per topic and network", () => {
    expect(preguntaDe({ nombre: "Duelo", red: "linkedin" })).toBe("¿Te interesa Duelo en LinkedIn?")
    expect(preguntaDe({ nombre: "Pareja", red: "instagram" })).toBe("¿Te interesa Pareja en Instagram?")
  })

  it("counts pending and the done ones of the batch", () => {
    const items = [item("pendiente", 1), item("respondida", 2), item("calificada", 3), item("no_esta", 4)]
    expect(pendientes(items)).toBe(1)
    expect(progreso(items)).toBe("3 de 4")
  })

  it("words Inicio and the page", () => {
    expect(RUTA_DE_PREGUNTAS).toBe("/biblioteca/temas/preguntas")
    expect(lineaDePreguntas(1)).toBe("Tengo 1 tema para preguntarte")
    expect(lineaDePreguntas(3)).toBe("Tengo 3 temas para preguntarte")
    expect(TEXTOS_DE_PREGUNTAS.listo).toBe("Listo por esta semana. Las próximas llegan el lunes.")
    expect(TEXTOS_DE_PREGUNTAS.respondida).toBe("Respondida")
    expect(TEXTOS_DE_PREGUNTAS.calificada).toBe("Ya la calificaste")
    expect(TEXTOS_DE_PREGUNTAS.noEsta).toBe("Ya no está")
  })
})

describe("the fading card's copy (3c)", () => {
  it("asks whether it still interests her and says how long ago", () => {
    expect(preguntaQueSeApaga({ nombre: "Duelo", red: "linkedin" })).toBe("¿Te sigue interesando Duelo en LinkedIn?")
    const ahora = Date.parse("2026-12-19T12:00:00Z")
    expect(lineaDeConfirmar(new Date(ahora - 125 * 86_400_000).toISOString(), ahora)).toBe(
      "Lo calificaste alto hace 4 meses.",
    )
    expect(lineaDeConfirmar(new Date(ahora - 40 * 86_400_000).toISOString(), ahora)).toBe(
      "Lo calificaste alto hace 1 mes.",
    )
    expect([TEXTOS_DE_PREGUNTAS.siSigue, TEXTOS_DE_PREGUNTAS.yaNoTanto, TEXTOS_DE_PREGUNTAS.yaNo]).toEqual([
      "Sí, me sigue interesando",
      "Ya no tanto",
      "Ya no",
    ])
    expect(TEXTOS_DE_PREGUNTAS.anclada).toBe("Anclado")
  })

  it("counts only pending items, so an anchored one is done for Inicio and the progress", () => {
    const items = [item("pendiente", 1), item("anclada", 2), item("pendiente", 3)]
    expect(pendientes(items)).toBe(2)
    expect(progreso(items)).toBe("1 de 3")
  })
})
