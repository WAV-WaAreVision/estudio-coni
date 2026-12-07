import {
  aCuatroDecimales,
  ESTIMADO_ACORTAR_CLAUDE_USD,
  ESTIMADO_CARRUSEL_CLAUDE_USD,
  ESTIMADO_CLASIFICAR_USD,
  ESTIMADO_GUION_CLAUDE_USD,
  ESTIMADO_REVISION_USD,
} from "@/lib/dominio/estimados"
import { dolares } from "@/lib/formato"

/** Every tap that spends money, by what its server path reserves (plan 28c, «Ajustes a la spec»). */
export type Accion =
  /** «Hacer los guiones (N)», «Escribir N guiones»: the writer reserves Claude per script; the voice has its own price. */
  | { tipo: "guiones"; cantidad: number }
  /** «Hacer el carrusel». */
  | { tipo: "carrusel" }
  /** «Proponer pilar y alertas». */
  | { tipo: "clasificar" }
  /** A reel's «Pedir cambios». */
  | { tipo: "pedir-cambios-guion" }
  /** A carousel's «Pedir este cambio», at gate 1 and gate 2. */
  | { tipo: "pedir-cambios-carrusel" }
  /** Only when a slide does not fit after the carousel's gate 1 signature, once per version. */
  | { tipo: "acortar-carrusel" }
  /** The editor's «Guardar cambios»: Claude reviews the edit. */
  | { tipo: "revisar-edicion" }
  /** «Reintentar» on a writer that stopped. */
  | { tipo: "reintentar-guion"; formato: "reel" | "carrusel" }
  /** «Reintentar» on a failed video, with the estimate the screen already has. */
  | { tipo: "reintentar-video"; estimadoUsd: number }
  /** Biblioteca «Reprocesar» and «Reintentar», with `materiales.costo_estimado_usd`. */
  | { tipo: "material"; estimadoUsd: number }

export function costoDeAccion(accion: Accion): number {
  switch (accion.tipo) {
    case "guiones":
      return aCuatroDecimales(Math.max(0, accion.cantidad) * ESTIMADO_GUION_CLAUDE_USD)
    case "carrusel":
    case "pedir-cambios-carrusel":
      return ESTIMADO_CARRUSEL_CLAUDE_USD
    case "pedir-cambios-guion":
      return ESTIMADO_GUION_CLAUDE_USD
    case "clasificar":
      return ESTIMADO_CLASIFICAR_USD
    case "acortar-carrusel":
      return ESTIMADO_ACORTAR_CLAUDE_USD
    case "revisar-edicion":
      return ESTIMADO_REVISION_USD
    case "reintentar-guion":
      return accion.formato === "carrusel" ? ESTIMADO_CARRUSEL_CLAUDE_USD : ESTIMADO_GUION_CLAUDE_USD
    case "reintentar-video":
    case "material":
      return Math.max(0, accion.estimadoUsd)
  }
}

/** Every figure is an estimate, so every price says so: «cerca de US$ 0,90». */
export function textoDePrecio(usd: number): string {
  return `cerca de ${dolares(usd)}`
}
