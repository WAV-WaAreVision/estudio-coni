import type { SupabaseClient } from "@supabase/supabase-js"
import { type MotivoDePausa, PausaDeProveedor, type ProveedorConPausa } from "@/lib/dominio/pausas"
import type { Notificador } from "@/lib/proveedores/avisos"
import type { Database } from "@/lib/supabase/database.types"

export interface DepsPausa {
  /** A `service_role` client. */
  db: SupabaseClient<Database>
  avisos: Notificador
}

const NOMBRE: Record<ProveedorConPausa, string> = {
  elevenlabs: "ElevenLabs",
  heygen: "HeyGen",
  claude: "Claude (Anthropic)",
  voyage: "Voyage",
  google: "Gemini (Google)",
}

const MOTIVO: Record<MotivoDePausa, string> = { pago: "pago pendiente", cuota: "sin saldo", llave: "llave rechazada" }

const ARREGLO: Record<ProveedorConPausa, Record<MotivoDePausa, string>> = {
  elevenlabs: {
    pago: "Paga la factura pendiente en https://elevenlabs.io/app/subscription.",
    cuota: "Recarga caracteres o sube el plan en https://elevenlabs.io/app/subscription.",
    llave:
      "Revisa la llave en https://elevenlabs.io/app/settings/api-keys y guárdala de nuevo en Ajustes de Conidolly.",
  },
  heygen: {
    pago: "Revisa el pago en https://app.heygen.com (sección API).",
    cuota: "Recarga el saldo de API en https://app.heygen.com (sección API).",
    llave: "Revisa la llave en https://app.heygen.com y guárdala de nuevo en Ajustes de Conidolly.",
  },
  claude: {
    pago: "Revisa los datos de pago en https://platform.claude.com.",
    cuota: "Compra créditos en https://platform.claude.com (Plans & Billing).",
    llave: "Revisa la llave en https://platform.claude.com y guárdala de nuevo en Ajustes de Conidolly.",
  },
  voyage: {
    pago: "Revisa el pago en https://dashboard.voyageai.com.",
    cuota: "Revisa el saldo en https://dashboard.voyageai.com.",
    llave: "Revisa VOYAGE_API_KEY en las variables de Trigger.dev.",
  },
  google: {
    pago: "Activa o revisa la facturación del proyecto en https://aistudio.google.com (Billing).",
    cuota: "Recarga el crédito prepagado en https://aistudio.google.com (Billing).",
    llave: "Revisa GEMINI_API_KEY en las variables de Trigger.dev (producción y staging).",
  },
}

export function asuntoDePausa(pausa: PausaDeProveedor): string {
  return `${NOMBRE[pausa.proveedor]} en pausa: ${MOTIVO[pausa.motivo]}`
}

export function cuerpoDePausa(pausa: PausaDeProveedor): string {
  return [
    `Proveedor: ${NOMBRE[pausa.proveedor]}`,
    `Motivo: ${MOTIVO[pausa.motivo]}`,
    `Detalle: ${pausa.detalle}`,
    `Qué arreglar: ${ARREGLO[pausa.proveedor][pausa.motivo]}`,
    "Mientras tanto, Conidolly no llama a este proveedor y Coni ve que está en pausa. El mantenimiento lo revisa cada 10 minutos y avisa a Coni cuando vuelve a funcionar.",
  ].join("\n")
}

/**
 * Spec 2026-11-07, decision 3: opens the provider's pause (an open one is kept as it is) and emails WAV once per pause.
 * Coni gets no notice: the text on the piece or the screen says it. Only the caller that claimed the email sends it,
 * so concurrent callers send one; it is marked after it is sent (plan amendment A1). A failed email lets go of the
 * claim, so the next caller (a retry, or the maintenance step) sends it instead of it being lost; a claim whose
 * caller died is handed on after five minutes.
 */
export async function abrirPausa(deps: DepsPausa, pausa: PausaDeProveedor): Promise<{ nueva: boolean }> {
  const { data, error } = await deps.db.rpc("abrir_pausa_de_proveedor", {
    p_proveedor: pausa.proveedor,
    p_motivo: pausa.motivo,
    p_detalle: pausa.detalle,
  })
  if (error) throw new Error(`No pude abrir la pausa de ${pausa.proveedor}: ${error.message}`, { cause: error })
  const fila = data[0]
  if (!fila) throw new Error(`abrir_pausa_de_proveedor no devolvió la pausa de ${pausa.proveedor}.`)
  if (fila.avisar) await avisarAWav(deps, fila.pausa_id, pausa)
  return { nueva: fila.nueva }
}

/**
 * The claimed email to WAV, then its mark. A failed email lets go of the claim so the next caller sends it.
 */
async function avisarAWav(deps: DepsPausa, pausaId: string, pausa: PausaDeProveedor): Promise<void> {
  try {
    await deps.avisos.aWav(asuntoDePausa(pausa), cuerpoDePausa(pausa))
  } catch (errorAlAvisar) {
    const { error: errorAlSoltar } = await deps.db.rpc("soltar_aviso_de_pausa", { p_id: pausaId })
    if (errorAlSoltar) console.error(`No pude soltar el aviso de la pausa ${pausaId}`, errorAlSoltar)
    throw errorAlAvisar
  }
  const { error: errorAlMarcar } = await deps.db.rpc("marcar_pausa_avisada", { p_id: pausaId })
  if (errorAlMarcar) {
    throw new Error(`No pude marcar como avisada la pausa ${pausaId}: ${errorAlMarcar.message}`, {
      cause: errorAlMarcar,
    })
  }
}

/**
 * The maintenance step's safety net: an open pause whose email to WAV never went out (every caller failed or died)
 * is claimed and sent from the stored row. Answers whether this call sent it.
 */
export async function reenviarAvisoPendiente(
  deps: DepsPausa,
  pausa: { id: string; proveedor: ProveedorConPausa; motivo: MotivoDePausa; detalle: string },
): Promise<boolean> {
  const { data, error } = await deps.db.rpc("reclamar_aviso_de_pausa", { p_id: pausa.id })
  if (error) throw new Error(`No pude reclamar el aviso de la pausa ${pausa.id}: ${error.message}`, { cause: error })
  if (!data) return false
  await avisarAWav(deps, pausa.id, new PausaDeProveedor(pausa.proveedor, pausa.motivo, pausa.detalle, null))
  return true
}
