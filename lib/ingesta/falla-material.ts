import type { SupabaseClient } from "@supabase/supabase-js"
import { Falla } from "@/lib/dominio/falla"
import { PausaDeProveedor, TEXTO_PAUSA_DE_BIBLIOTECA } from "@/lib/dominio/pausas"
import { DemasiadoLargo, SinTexto } from "@/lib/ingesta/extraer"
import { MedioIlegible } from "@/lib/ingesta/medios"
import { EnlaceDemasiadoGrande, EnlaceNoPermitido } from "@/lib/ingesta/red-segura"
import { abrirPausa } from "@/lib/pausas/abrir"
import { TEXTO_LIMITE } from "@/lib/presupuesto/limite"
import { detalleTecnico } from "@/lib/produccion/fallas"
import { RechazoDeClaude } from "@/lib/proveedores/anthropic"
import type { Notificador } from "@/lib/proveedores/avisos"
import type { Database } from "@/lib/supabase/database.types"

/** The material cannot be processed and trying again will not change that: Coni sees the message as-is. */
export class MaterialNoProcesable extends Falla {
  constructor(mensaje: string) {
    super(mensaje)
    this.name = "MaterialNoProcesable"
  }
}

export const MOTIVO_GENERICO = "No pude procesar el material. WAV ya está revisando."
const MOTIVO_DE_RECHAZO = "Claude no quiso procesar este material. Prueba con otro."

/** What Coni reads: her own message when the error was written for her, a generic notice when it was written for WAV. */
export function motivoParaConi(error: unknown): string {
  if (error instanceof RechazoDeClaude) return MOTIVO_DE_RECHAZO
  // Plan amendment A6: a material says the Biblioteca text whatever provider paused.
  if (error instanceof PausaDeProveedor) return TEXTO_PAUSA_DE_BIBLIOTECA
  return error instanceof Falla ? error.message : MOTIVO_GENERICO
}

/**
 * The reason when the error is final, null when it may pass by retrying. A failed translation is a Falla too, but
 * "reintenta" is its own advice: it goes back to Trigger.dev and only shows up here once the retries are over.
 */
export function motivoDefinitivo(error: unknown): string | null {
  const definitivo =
    error instanceof SinTexto ||
    error instanceof DemasiadoLargo ||
    error instanceof EnlaceNoPermitido ||
    error instanceof EnlaceDemasiadoGrande ||
    error instanceof MaterialNoProcesable ||
    error instanceof MedioIlegible ||
    error instanceof RechazoDeClaude
  return definitivo ? motivoParaConi(error) : null
}

type Db = SupabaseClient<Database>

/** A material that is already ready stays ready: a late failure of an old run must not undo it. */
export async function marcarFallido(db: Db, materialId: string, motivo: string): Promise<void> {
  const { error } = await db
    .from("materiales")
    .update({ estado: "fallido", motivo_fallo: motivo, corrida_id: null, corrida_desde: null })
    .eq("id", materialId)
    .neq("estado", "listo")
  if (error) throw new Error(`No pude marcar el material ${materialId} como fallido: ${error.message}`)
}

export interface DepsFallaMaterial {
  db: Db
  avisos: Notificador
}

/**
 * The `onFailure` of `procesar-material` and `procesar-material-de-lote` (`tarea` says which): the retries are over, so the material says why in words Coni can read and
 * WAV gets the technical detail. A provider pause emails WAV once per pause instead.
 */
export async function alFallarMaterial(
  deps: DepsFallaMaterial,
  entrada: { materialId: string; corrida: string; tarea: string; error: unknown },
): Promise<void> {
  const { data, error } = await deps.db
    .from("materiales")
    .select("motivo_fallo")
    .eq("id", entrada.materialId)
    .maybeSingle()
  if (error) throw new Error(`No pude leer el material ${entrada.materialId}: ${error.message}`)
  // Deleted meanwhile: there is nothing left to fix, so WAV is not bothered.
  if (!data) return
  // A run the limit or a pause stopped already told Coni why; a later failure (its notice, say) must not hide that.
  const yaExplicado = data.motivo_fallo === TEXTO_LIMITE || data.motivo_fallo === TEXTO_PAUSA_DE_BIBLIOTECA
  const motivo = yaExplicado && data.motivo_fallo !== null ? data.motivo_fallo : motivoParaConi(entrada.error)
  await marcarFallido(deps.db, entrada.materialId, motivo)
  if (entrada.error instanceof PausaDeProveedor) {
    await abrirPausa(deps, entrada.error)
    return
  }
  await deps.avisos.aWav(
    `Falló ${entrada.tarea}`,
    [`Corrida: ${entrada.corrida}`, `Material: ${entrada.materialId}`, detalleTecnico(entrada.error)].join("\n"),
  )
}
