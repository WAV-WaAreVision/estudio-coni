import type { Episodio } from "./feed"

export interface EpisodioBuscado {
  nombre: string
  publicado: string | null
  segundos: number | null
}

const MAXIMO_DE_CANDIDATOS = 3
/** Each platform may add its own seconds of advertising or silence. */
const SEGUNDOS_DE_DIFERENCIA = 120
/** The same episode may carry the next day's date in another time zone. */
const DIAS_DE_DIFERENCIA = 1.5
const UN_DIA_MS = 24 * 60 * 60 * 1000

/** Letters and digits only: platforms change accents, signs and spaces. */
export function nombreComparable(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
}

function diasEntre(a: string | null, b: string | null): number | null {
  const dias = Math.abs(Date.parse(a ?? "") - Date.parse(b ?? "")) / UN_DIA_MS
  return Number.isNaN(dias) ? null : dias
}

/**
 * The episodes that may be the one she pasted, the likeliest first. The same name is enough, because she confirms;
 * with another name, the day and the duration must both agree.
 */
export function emparejar<E extends Episodio>(episodios: readonly E[], buscado: EpisodioBuscado): E[] {
  const nombre = nombreComparable(buscado.nombre)
  return episodios
    .map((episodio) => {
      const dias = diasEntre(episodio.publicado, buscado.publicado)
      const mismoDia = dias !== null && dias <= DIAS_DE_DIFERENCIA
      const mismaDuracion =
        episodio.segundos !== null &&
        buscado.segundos !== null &&
        Math.abs(episodio.segundos - buscado.segundos) <= SEGUNDOS_DE_DIFERENCIA
      const mismoNombre = nombre !== "" && nombreComparable(episodio.nombre) === nombre
      const puntos = (mismoNombre ? 4 : 0) + (mismoDia ? 2 : 0) + (mismaDuracion ? 1 : 0)
      return { episodio, puntos }
    })
    .filter(({ puntos }) => puntos >= 3)
    .sort((a, b) => b.puntos - a.puntos)
    .slice(0, MAXIMO_DE_CANDIDATOS)
    .map(({ episodio }) => episodio)
}
