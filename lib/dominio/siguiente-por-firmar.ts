import type { Estado, TipoDePieza } from "@/lib/dominio/estados"
import { ESPERAN_FIRMA } from "@/lib/inicio/modelo"

/** A piece waiting for her signature, as the post-signature view needs it (change 28b). */
export interface PiezaPorFirmar {
  id: string
  tipo: TipoDePieza
  estado: Estado
  creadaEn: string
  /** `fechas_propuestas.publicar_en`, or null when nothing was proposed. */
  fechaPropuesta: string | null
}

export const TEXTOS_DESPUES_DE_FIRMAR = {
  listoPorAhora: "Listo por ahora",
  nadaPorFirmar: "No queda nada por firmar.",
  irAInicio: "Ir a Inicio",
} as const

const SIN_FECHA = Number.POSITIVE_INFINITY

function saleEn(pieza: PiezaPorFirmar): number {
  if (pieza.fechaPropuesta === null) return SIN_FECHA
  const ms = Date.parse(pieza.fechaPropuesta)
  return Number.isNaN(ms) ? SIN_FECHA : ms
}

/**
 * The next piece to sign after `firmadaId`: the one that goes out first by its proposed date, then the oldest. The
 * same states Inicio counts as waiting for her signature.
 */
export function siguientePorFirmar(piezas: readonly PiezaPorFirmar[], firmadaId: string): PiezaPorFirmar | null {
  const esperando = piezas.filter((pieza) => pieza.id !== firmadaId && ESPERAN_FIRMA.includes(pieza.estado))
  // Infinity minus Infinity is NaN, so two undated pieces compare as equal here and fall through to their age.
  const ordenadas = [...esperando].sort(
    (a, b) => saleEn(a) - saleEn(b) || Date.parse(a.creadaEn) - Date.parse(b.creadaEn),
  )
  return ordenadas[0] ?? null
}

/**
 * "Siguiente: carrusel de LinkedIn · jueves 8". A carousel is always LinkedIn's; a reel's network is chosen only at
 * gate 2, so a reel is named by its gate. Without a proposed day the label ends before the dot.
 */
export function etiquetaDeSiguiente(pieza: Pick<PiezaPorFirmar, "tipo" | "estado">, dia: string | null): string {
  const que =
    pieza.tipo === "carrusel"
      ? "carrusel de LinkedIn"
      : pieza.estado === "video_por_aprobar"
        ? "video del reel"
        : "guion del reel"
  return dia ? `Siguiente: ${que} · ${dia}` : `Siguiente: ${que}`
}

/** Where she signs it: a carousel and a reel's script on /guion, a reel's video on /video. */
export function rutaDeFirma(pieza: Pick<PiezaPorFirmar, "id" | "tipo" | "estado">): string {
  const pantalla = pieza.tipo === "reel" && pieza.estado === "video_por_aprobar" ? "video" : "guion"
  return `/${pantalla}/${pieza.id}`
}
