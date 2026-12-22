import type { SupabaseClient } from "@supabase/supabase-js"
import { z } from "zod"
import { leerPresupuesto } from "@/lib/datos/pantallas"
import { exigirSinPausa } from "@/lib/datos/pausas"
import { ESTIMADO_COMBINAR_USD } from "@/lib/dominio/estimados"
import { Falla } from "@/lib/dominio/falla"
import { type EntradaDelTaller, type MotivoDeDescarte, validarSeleccion } from "@/lib/dominio/taller/seleccion"
import { TEXTO_LIMITE } from "@/lib/presupuesto/limite"
import type { Database } from "@/lib/supabase/database.types"
import { exigirConi } from "./biblioteca"
import type { DisparosDeBiblioteca } from "./disparos"
import { aResultado, type Resultado } from "./resultado"

type Db = SupabaseClient<Database>

export interface DepsTaller {
  /** Coni's client: row level security applies, and every RPC checks `es_coni` again. */
  db: Db
  disparar: Pick<DisparosDeBiblioteca, "taller">
  ahora: () => Date
}

/** The RPCs' error codes (migrations 20261208000300, 000400, 000600 and 000800) in Coni's words. */
const TEXTOS: Record<string, string> = {
  temas_invalidos: "Elige dos o tres temas distintos.",
  ronda_en_curso: "Todavía estoy escribiendo las opciones anteriores.",
  ronda_no_reintentable: "Sigo escribiendo esas opciones. Espera un poco.",
  ronda_ajena: "No encontré esa combinación.",
  opcion_no_disponible: "Esa opción ya tiene una respuesta tuya.",
  motivo_invalido: "Elige un motivo para descartarla.",
  gancho_vacio: "El gancho no puede quedar vacío.",
  fuera_de_plazo: "Ya pasó el momento de deshacer.",
  idea_en_uso: "Esa idea ya se está usando en una pieza, así que queda guardada.",
  sugerencia_no_disponible: "Esa sugerencia ya no está disponible.",
}

const CombinacionPedida = z.object({ combinacion_id: z.uuid(), ronda_id: z.uuid() })

function fallaDeRpc(nombre: string, error: { message: string }): Error {
  const texto = TEXTOS[error.message]
  return texto ? new Falla(texto) : new Error(`${nombre} falló: ${error.message}`, { cause: error })
}

/** The month must hold one more round at its estimate; the reservation inside the task stays the real guard. */
async function exigirLugarEnElMes(deps: DepsTaller): Promise<void> {
  const { limite, usado } = await leerPresupuesto(deps.db, deps.ahora().getTime())
  if (limite - usado < ESTIMADO_COMBINAR_USD) throw new Falla(TEXTO_LIMITE)
}

/**
 * The round is already stored, so a dispatch failure is not Coni's error: answering one would leave the screen where
 * it was and invite a duplicate. The round stays `pedida` and after 2 minutes shows «Intentar de nuevo».
 */
async function empezar(deps: DepsTaller, rondaId: string, intento: number): Promise<void> {
  try {
    await deps.disparar.taller(rondaId, intento)
  } catch (falla) {
    console.error(`No pude iniciar el Taller para la ronda ${rondaId}`, falla)
  }
}

async function antesDePagar(deps: DepsTaller): Promise<void> {
  await exigirConi(deps.db)
  await exigirSinPausa(deps.db, "claude")
  await exigirLugarEnElMes(deps)
}

export function combinar(
  deps: DepsTaller,
  entrada: {
    temas: string[]
    entrada: EntradaDelTaller
    ideaOrigen: string | null
    /** The suggestion the Taller's address carried (change 21b); the RPC records it and marks it combinada. */
    sugerenciaId?: string | null
  },
): Promise<Resultado<{ combinacionId: string }>> {
  return aResultado("combinar", async () => {
    const seleccion = validarSeleccion(entrada.temas)
    if (!seleccion.ok) throw new Falla(seleccion.motivo)
    await antesDePagar(deps)
    const { data, error } = await deps.db.rpc("pedir_combinacion", {
      p_temas: entrada.temas,
      p_entrada: entrada.entrada,
      p_idea_origen: entrada.ideaOrigen ?? undefined,
      p_sugerencia: entrada.sugerenciaId ?? undefined,
    })
    if (error) throw fallaDeRpc("pedir_combinacion", error)
    const pedida = CombinacionPedida.parse(data)
    await empezar(deps, pedida.ronda_id, 1)
    return { combinacionId: pedida.combinacion_id }
  })
}

export function pedirMas(deps: DepsTaller, entrada: { combinacionId: string }): Promise<Resultado> {
  return aResultado("pedirMas", async () => {
    await antesDePagar(deps)
    const { data, error } = await deps.db.rpc("pedir_mas_opciones", { p_combinacion: entrada.combinacionId })
    if (error) throw fallaDeRpc("pedir_mas_opciones", error)
    await empezar(deps, data, 1)
    return {}
  })
}

export function reintentar(deps: DepsTaller, entrada: { rondaId: string }): Promise<Resultado> {
  return aResultado("reintentar", async () => {
    await antesDePagar(deps)
    const { data, error } = await deps.db.rpc("reintentar_ronda", { p_ronda: entrada.rondaId })
    if (error) throw fallaDeRpc("reintentar_ronda", error)
    await empezar(deps, entrada.rondaId, data)
    return {}
  })
}

export function reaccionar(
  deps: DepsTaller,
  entrada: {
    opcionId: string
    reaccion: "guardada" | "descartada"
    motivo: MotivoDeDescarte | null
    gancho: string | null
  },
): Promise<Resultado<{ ideaId: string | null }>> {
  return aResultado("reaccionar", async () => {
    await exigirConi(deps.db)
    const { data, error } = await deps.db.rpc("reaccionar_opcion", {
      p_opcion: entrada.opcionId,
      p_reaccion: entrada.reaccion,
      p_motivo: entrada.motivo ?? undefined,
      p_gancho: entrada.gancho ?? undefined,
    })
    if (error) throw fallaDeRpc("reaccionar_opcion", error)
    return { ideaId: data ?? null }
  })
}

export function deshacer(deps: DepsTaller, entrada: { opcionId: string }): Promise<Resultado> {
  return aResultado("deshacer", async () => {
    await exigirConi(deps.db)
    const { error } = await deps.db.rpc("deshacer_reaccion", { p_opcion: entrada.opcionId })
    if (error) throw fallaDeRpc("deshacer_reaccion", error)
    return {}
  })
}

/** «No me interesa»: free; the pair never comes back and counts against itself. */
export function descartarSugerencia(
  deps: Pick<DepsTaller, "db">,
  entrada: { sugerenciaId: string },
): Promise<Resultado> {
  return aResultado("descartarSugerencia", async () => {
    await exigirConi(deps.db)
    const { error } = await deps.db.rpc("descartar_sugerencia", { p_id: entrada.sugerenciaId })
    if (error) throw fallaDeRpc("descartar_sugerencia", error)
    return {}
  })
}
