import { describe, expect, it } from "vitest"
import { muestras, resumenPorVoz } from "@/lib/atribucion/informe"

const fila = (id: string, clase: "seguro" | "dudoso" | "sin_calce", etiqueta: string | null, segundo = 10) => ({
  afirmacionId: id,
  clase,
  etiqueta,
  segundo,
})

describe("resumenPorVoz", () => {
  it("counts each class per voice and names it with what Claude proposed", () => {
    const voces = [
      {
        etiqueta: "speaker_0",
        nombrePropuesto: "Moderador del simposio",
        estado: "propuesta" as const,
        origenDelNombre: null,
      },
      {
        etiqueta: "speaker_1",
        nombrePropuesto: "Ehsan Adeli",
        estado: "confirmada" as const,
        origenDelNombre: "dicho" as const,
      },
    ]
    const r = resumenPorVoz(voces, [
      fila("a", "seguro", "speaker_1"),
      fila("b", "dudoso", "speaker_1"),
      fila("c", "sin_calce", null),
    ])
    expect(r).toEqual([
      {
        etiqueta: "speaker_0",
        nombre: "Moderador del simposio",
        estado: "propuesta",
        origen: null,
        seguro: 0,
        dudoso: 0,
      },
      { etiqueta: "speaker_1", nombre: "Ehsan Adeli", estado: "confirmada", origen: "dicho", seguro: 1, dudoso: 1 },
      { etiqueta: null, nombre: "sin calce", estado: null, origen: null, seguro: 0, dudoso: 0, sinCalce: 1 },
    ])
  })
})

describe("muestras", () => {
  it("picks the same safe rows every time, at most the number asked, each with its minute link", () => {
    const filas = Array.from({ length: 30 }, (_, i) =>
      fila(`id-${i}`, i % 3 === 0 ? "dudoso" : "seguro", "speaker_1", i * 60),
    )
    const una = muestras(filas, "https://www.youtube.com/watch?v=DyoA290EGtY", 20)
    expect(una).toHaveLength(20)
    expect(una.every((m) => m.enlace.startsWith("https://www.youtube.com/watch?v=DyoA290EGtY&t="))).toBe(true)
    expect(muestras(filas, "https://www.youtube.com/watch?v=DyoA290EGtY", 20)).toEqual(una)
  })
})
