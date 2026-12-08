export const ESTADOS_DE_RONDA = ["pedida", "generando", "lista", "fallida"] as const
export type EstadoDeRonda = (typeof ESTADOS_DE_RONDA)[number]

const MINUTO = 60_000
/** Mirrors `reintentar_ronda` (migration 20261208000300): same thresholds, so the button never lies. */
const SIN_EMPEZAR_MS = 2 * MINUTO
const ESCRIBIENDO_MS = 15 * MINUTO

export function rondaEnCurso(estado: EstadoDeRonda): boolean {
  return estado === "pedida" || estado === "generando"
}

export function rondaReintentable(
  ronda: { estado: EstadoDeRonda; pedidaEn: string; tomadaEn: string | null },
  ahora: number,
): boolean {
  if (ronda.estado === "fallida") return true
  if (ronda.estado === "pedida") return ahora - Date.parse(ronda.pedidaEn) > SIN_EMPEZAR_MS
  if (ronda.estado === "generando") {
    return ronda.tomadaEn !== null && ahora - Date.parse(ronda.tomadaEn) > ESCRIBIENDO_MS
  }
  return false
}
