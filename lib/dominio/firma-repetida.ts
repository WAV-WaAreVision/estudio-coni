import type { Estado } from "@/lib/dominio/estados"

/**
 * Whether a refused version check may be her own signature arriving twice (change 28b): the row is exactly one write
 * past the screen she signed, and that write left the piece where this gate's signature leaves it. The caller still
 * compares what was signed (the hash, and at gate 2 the video or version and the date) before answering ok.
 */
export function esReintentoDeFirma(
  fila: { version: number; estado: Estado },
  versionVista: number,
  estadoFirmado: Estado,
): boolean {
  return fila.version === versionVista + 1 && fila.estado === estadoFirmado
}
