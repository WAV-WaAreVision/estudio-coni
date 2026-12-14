import { describe, expect, it } from "vitest"
import { muestras, noSeguras, resumenPorVoz } from "@/lib/atribucion/informe"

const fila = (id: string, clase: "seguro" | "dudoso" | "sin_calce", etiqueta: string | null, segundo = 10) => ({
  afirmacionId: id,
  clase,
  puntaje: 0.9,
  cita: `cita de ${id}`,
  etiqueta,
  segundo,
})

const VOZ_1 = {
  etiqueta: "speaker_1",
  nombrePropuesto: "Ehsan Adeli",
  estado: "confirmada" as const,
  origenDelNombre: "dicho" as const,
}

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
    const una = muestras(filas, [VOZ_1], "https://www.youtube.com/watch?v=DyoA290EGtY", 20)
    expect(una).toHaveLength(20)
    expect(una.every((m) => m.enlace.startsWith("https://www.youtube.com/watch?v=DyoA290EGtY&t="))).toBe(true)
    expect(muestras(filas, [VOZ_1], "https://www.youtube.com/watch?v=DyoA290EGtY", 20)).toEqual(una)
  })

  it("carries the quote, the speaker and the proposed person, so a sample can be approved from the report alone", () => {
    const [m] = muestras([fila("a", "seguro", "speaker_1", 75)], [VOZ_1], "https://youtu.be/DyoA290EGtY", 20)
    expect(m).toEqual({
      afirmacionId: "a",
      segundo: 75,
      enlace: "https://www.youtube.com/watch?v=DyoA290EGtY&t=75s",
      cita: "cita de a",
      etiqueta: "speaker_1",
      nombrePropuesto: "Ehsan Adeli",
      estadoDeVoz: "confirmada",
    })
  })

  it("trims a long quote to about 200 characters and leaves the person empty when the speaker has no voice", () => {
    const larga = { ...fila("a", "seguro", "speaker_9", 5), cita: "palabra ".repeat(60).trim() }
    const [m] = muestras([larga], [VOZ_1], "https://youtu.be/DyoA290EGtY", 20)
    expect(m.cita.length).toBeLessThanOrEqual(201)
    expect(m.cita.endsWith("…")).toBe(true)
    expect(larga.cita.startsWith(m.cita.slice(0, -1))).toBe(true)
    expect(m).toMatchObject({ etiqueta: "speaker_9", nombrePropuesto: null, estadoDeVoz: null })
  })
})

describe("noSeguras", () => {
  it("lists every doubtful and unmatched claim, doubtful first and best score first, with a minute link when placed", () => {
    const filas = [
      fila("a", "seguro", "speaker_1", 10),
      { ...fila("b", "dudoso", "speaker_1", 20), puntaje: 0.6 },
      { ...fila("c", "sin_calce", null), puntaje: 0.2, segundo: null },
      { ...fila("d", "dudoso", "speaker_1", 40), puntaje: 0.7 },
    ]
    expect(noSeguras(filas, "https://youtu.be/DyoA290EGtY")).toEqual([
      {
        afirmacionId: "d",
        clase: "dudoso",
        puntaje: 0.7,
        cita: "cita de d",
        enlace: "https://www.youtube.com/watch?v=DyoA290EGtY&t=40s",
      },
      {
        afirmacionId: "b",
        clase: "dudoso",
        puntaje: 0.6,
        cita: "cita de b",
        enlace: "https://www.youtube.com/watch?v=DyoA290EGtY&t=20s",
      },
      { afirmacionId: "c", clase: "sin_calce", puntaje: 0.2, cita: "cita de c", enlace: null },
    ])
  })
})
