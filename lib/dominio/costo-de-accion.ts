import type { EstadoAntesDelError } from "@/lib/dominio/estados"
import {
  aCuatroDecimales,
  ESTIMADO_ACORTAR_CLAUDE_USD,
  ESTIMADO_CARRUSEL_CLAUDE_USD,
  ESTIMADO_CLASIFICAR_USD,
  ESTIMADO_COMBINAR_USD,
  ESTIMADO_GUION_CLAUDE_USD,
  ESTIMADO_REVISION_USD,
  estimarCostoVoz,
} from "@/lib/dominio/estimados"
import { textoParaVoz } from "@/lib/dominio/etiquetas"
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
  /**
   * The editor's «Guardar cambios»: Claude reviews the edit and, when the voice would read another text, her voice is
   * made again. `modeloDeVoz` is null when the production setup does not read: the server then skips the voice too.
   */
  | { tipo: "revisar-edicion"; guardado: string; editado: string; modeloDeVoz: string | null }
  /** «Reintentar» on a writer that stopped. */
  | { tipo: "reintentar-guion"; formato: "reel" | "carrusel" }
  /** «Reintentar» on a failed video, with the estimate the screen already has. */
  | { tipo: "reintentar-video"; estimadoUsd: number }
  /** Biblioteca «Reprocesar» and «Reintentar», with `materiales.costo_estimado_usd`. */
  | { tipo: "material"; estimadoUsd: number }
  /** The Taller's «Combinar» and «Pedir más opciones»: one round each. */
  | { tipo: "combinar" }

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
    case "combinar":
      return ESTIMADO_COMBINAR_USD
    case "acortar-carrusel":
      return ESTIMADO_ACORTAR_CLAUDE_USD
    case "revisar-edicion":
      return aCuatroDecimales(ESTIMADO_REVISION_USD + costoDeVozNueva(accion))
    case "reintentar-guion":
      return accion.formato === "carrusel" ? ESTIMADO_CARRUSEL_CLAUDE_USD : ESTIMADO_GUION_CLAUDE_USD
    case "reintentar-video":
    case "material":
      return Math.max(0, accion.estimadoUsd)
  }
}

/**
 * The price on «Reintentar» of a failed video, by the state the retry goes back to. Back to subtitling it reads the
 * render already stored and paid for, and the server reserves nothing (issue 144), so there is no price. Back to the
 * render it creates a new video at `estimadoUsd`, which is null when the setup cannot say: no price rather than a guess.
 */
export function precioDeReintentarVideo(entrada: {
  vuelveA: EstadoAntesDelError | null
  estimadoUsd: number | null
}): string | undefined {
  if (entrada.vuelveA === "subtitulando" || entrada.estimadoUsd === null) return undefined
  return textoDePrecio(costoDeAccion({ tipo: "reintentar-video", estimadoUsd: entrada.estimadoUsd }))
}

// Mirrors normalizarTexto (lib/acciones/piezas.ts), which is server code: the edit is compared as the server stores it.
const comoSeGuarda = (texto: string) => texto.replace(/\r\n?/g, "\n").normalize("NFC").trim()

/**
 * Mirrors cambiaLaVoz (lib/acciones/guion.ts): a new voice when the text ElevenLabs reads changes, since the voice's
 * fingerprint is that text plus a configuration that is the same before and after. It cannot see an earlier take of the
 * same text, which the server reuses for free, so going back to an old wording may cost less than this says.
 */
function costoDeVozNueva(accion: { guardado: string; editado: string; modeloDeVoz: string | null }): number {
  if (accion.modeloDeVoz === null) return 0
  const antes = textoParaVoz(comoSeGuarda(accion.guardado), accion.modeloDeVoz)
  const despues = textoParaVoz(comoSeGuarda(accion.editado), accion.modeloDeVoz)
  return antes === despues ? 0 : estimarCostoVoz(despues)
}

/** Every figure is an estimate, so every price says so: «cerca de US$ 0,90». */
export function textoDePrecio(usd: number): string {
  return `cerca de ${dolares(usd)}`
}
