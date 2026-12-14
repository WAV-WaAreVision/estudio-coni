import type { Linea } from "@/lib/atribucion/json3"
import type { Parte } from "@/lib/ingesta/partes"
import type { CambioDeTurno } from "@/lib/proveedores/anthropic"

/** One voice part per caption line, spoken by whoever opened the turn that line falls in. */
export function partesDeTurnos(lineas: readonly Linea[], cambios: readonly CambioDeTurno[]): Parte[] {
  const abre = new Map(cambios.map((c) => [c.linea, c.etiqueta]))
  let hablante: string | null = null
  return lineas.map(([segundo, hasta, texto], n) => {
    hablante = abre.get(n) ?? hablante
    return { texto, ubicacion: { segundo, hasta, hablante, pista: "voz" } }
  })
}
