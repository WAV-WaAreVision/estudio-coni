import { describe, expect, it } from "vitest"
import { type Aprendizaje, MINIMO_DE_REACCIONES_PARA_ORDENAR, ordenarOpciones } from "@/lib/dominio/taller/perfil"
import type { Enfoque } from "@/lib/dominio/taller/seleccion"

const OPCIONES: { id: number; enfoque: Enfoque }[] = [
  { id: 1, enfoque: "contraste" },
  { id: 2, enfoque: "escena" },
  { id: 3, enfoque: "caso" },
  { id: 4, enfoque: "serie" },
]
const ANGULOS = new Map<Enfoque, number>([
  ["contraste", 0.2],
  ["escena", 0.9],
  ["serie", 0.2],
])
const ids = (lista: readonly { id: number }[]) => lista.map((o) => o.id)

describe("ordenarOpciones", () => {
  it("keeps Claude's order while fewer than 5 options have a reaction", () => {
    const aprendizaje: Aprendizaje = { angulos: ANGULOS, reaccionadas: MINIMO_DE_REACCIONES_PARA_ORDENAR - 1 }
    expect(ids(ordenarOpciones(OPCIONES, aprendizaje))).toEqual([1, 2, 3, 4])
  })

  it("sorts by the angle's save rate from 5 reactions, unknown angles in the middle, ties in Claude's order", () => {
    const aprendizaje: Aprendizaje = { angulos: ANGULOS, reaccionadas: 5 }
    expect(ids(ordenarOpciones(OPCIONES, aprendizaje))).toEqual([2, 3, 1, 4])
  })

  it("takes a scoring function when change 16 brings its recipe", () => {
    const aprendizaje: Aprendizaje = { angulos: ANGULOS, reaccionadas: 5 }
    expect(ids(ordenarOpciones(OPCIONES, aprendizaje, (o) => (o.id === 4 ? 1 : 0)))).toEqual([4, 1, 2, 3])
  })

  it("leaves the stored order alone when it sorts", () => {
    const copia = [...OPCIONES]
    ordenarOpciones(OPCIONES, { angulos: ANGULOS, reaccionadas: 5 })
    expect(OPCIONES).toEqual(copia)
  })
})
