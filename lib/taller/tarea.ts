import { z } from "zod"
import { leerPausasAbiertas } from "@/lib/datos/pausas"
import { FallaDeConfiguracion } from "@/lib/dominio/falla"
import { PausaDeProveedor, textoDePausa } from "@/lib/dominio/pausas"
import { alFallarDeTarea, type DepsFalla } from "@/lib/produccion/fallas"
import { decisionDeReintento } from "@/lib/produccion/reintentos"
import { cobroDeFalla } from "@/lib/proveedores/anthropic"
import { archivoDeOpciones, type DepsDelTaller, generarRonda, marcarFallida, type ResultadoDeRonda } from "./generar"

export const ENTRADA_DEL_TALLER = z.object({ rondaId: z.string().uuid(), intento: z.number().int().min(1) })
export type EntradaDelTaller = z.infer<typeof ENTRADA_DEL_TALLER>

export const MOTIVO_DE_FALLA = "No pude escribir las opciones. Intenta de nuevo en unos minutos."

/** What Coni reads on a round that ended badly; the technical error goes to WAV by email. */
export function motivoDeFalla(error: unknown): string {
  if (error instanceof FallaDeConfiguracion) return "Claude todavía no está conectado. WAV ya está avisado."
  if (error instanceof PausaDeProveedor) return error.message
  return MOTIVO_DE_FALLA
}

/**
 * The shared decision, plus any failure Claude billed (an answer that breaks the schema too): asking again would pay
 * again for what is most likely the same answer, and Coni can retry the round herself.
 */
export function decisionDeReintentoDelTaller(error: unknown): { skipRetrying: true } | undefined {
  return decisionDeReintento(error) ?? (cobroDeFalla(error) ? { skipRetrying: true } : undefined)
}

/**
 * One run. The pause is read with the service client before Claude's client is built, so a paused provider costs
 * nothing and the round ends with the pause text; unless the answer was already paid for, which is stored for free.
 */
export async function ejecutarTaller(
  entrada: EntradaDelTaller,
  depsTaller: () => Promise<DepsDelTaller>,
  servicio: () => Promise<Pick<DepsDelTaller, "db" | "almacen">>,
): Promise<ResultadoDeRonda> {
  const { db, almacen } = await servicio()
  const pagada = await almacen.existe(archivoDeOpciones(entrada.rondaId))
  const pausa = textoDePausa(await leerPausasAbiertas(db), "claude")
  if (pausa && !pagada) {
    await marcarFallida(db, entrada.rondaId, entrada.intento, pausa)
    return { resultado: "fallida", motivo: pausa }
  }
  return generarRonda(await depsTaller(), entrada)
}

/** `onFailure`: the round must not wait forever, and WAV is told even when marking it fails. */
export function alFallarElTaller(depsFalla: () => DepsFalla) {
  const avisarAWav = alFallarDeTarea("taller-combinar", depsFalla)
  return async (parametros: { payload: unknown; error: unknown; ctx: { run: { id: string } } }): Promise<void> => {
    try {
      const entrada = ENTRADA_DEL_TALLER.safeParse(parametros.payload)
      if (entrada.success) {
        await marcarFallida(depsFalla().db, entrada.data.rondaId, entrada.data.intento, motivoDeFalla(parametros.error))
      }
    } finally {
      await avisarAWav(parametros)
    }
  }
}
