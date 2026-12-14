import type { Parte } from "@/lib/ingesta/partes"

/** Fillers the auto-caption keeps and Gemini drops (or the other way round): they never count for a match. */
const MULETILLAS = new Set(["uh", "um", "uhhuh", "mm", "er", "ah"])

export interface Palabra {
  palabra: string
  segundo: number
  hasta: number
  hablante: string | null
}

/** «a high a high» → «a high»: YouTube's captions repeat stutters that Gemini cleans, and vice versa. */
function sinRepeticiones(palabras: readonly string[]): string[] {
  const r: string[] = []
  for (const p of palabras) {
    r.push(p)
    const n = r.length
    if (n >= 2 && r[n - 1] === r[n - 2]) r.pop()
    else if (n >= 4 && r[n - 1] === r[n - 3] && r[n - 2] === r[n - 4]) r.splice(n - 2, 2)
  }
  return r
}

export function normalizar(texto: string): string[] {
  const palabras = texto
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, "")
    .split(/\s+/)
    .filter((p) => p !== "" && !MULETILLAS.has(p))
  return sinRepeticiones(palabras)
}

export function palabrasDe(partes: readonly Parte[]): Palabra[] {
  return partes.flatMap((parte) => {
    const u = parte.ubicacion
    if (!("segundo" in u) || u.pista !== "voz") return []
    const hablante = u.hablante ?? null
    const hasta = u.hasta ?? u.segundo
    return normalizar(parte.texto).map((palabra) => ({ palabra, segundo: u.segundo, hasta, hablante }))
  })
}
