import { describe, expect, it } from "vitest"
import {
  type EstadoDePregunta,
  lineaDePreguntas,
  type PreguntaDeInteres,
  pendientes,
  preguntaDe,
  progreso,
  RUTA_DE_PREGUNTAS,
  TEXTOS_DE_PREGUNTAS,
} from "@/lib/dominio/biblioteca/preguntas-de-interes"

const item = (estado: EstadoDePregunta, posicion: number): PreguntaDeInteres => ({
  posicion,
  temaId: `t${posicion}`,
  red: "linkedin",
  estado,
  nombre: "Duelo",
  adivinanza: null,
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
