import { z } from "zod"
import type { Estado } from "@/lib/dominio/estados"

/** Where each gate's signature leaves a piece; the post-signature view shows only there (change 28b). */
export const ESTADOS_TRAS_FIRMAR = {
  guion: ["en_render", "subtitulando"],
  carrusel: ["armando_carrusel"],
  puerta2: ["programado"],
} as const satisfies Record<string, readonly Estado[]>

const versionFirmada = z.coerce.number().int().positive()

/**
 * Whether `?firmada=<version>` is this piece's signature. Not greater than the stored version: the reel's render claims
 * the piece after the signature and a manual upload moves a scheduled one, and the view must not vanish while she reads
 * it. Any other value is ignored. It only decides whether «Siguiente» shows, never what was signed.
 */
export function firmaReciente(
  firmada: string | undefined,
  fila: { version: number; estado: Estado; explicacion: string | null },
  estados: readonly Estado[],
): boolean {
  const leida = versionFirmada.safeParse(firmada)
  return leida.success && leida.data <= fila.version && estados.includes(fila.estado) && fila.explicacion === null
}
