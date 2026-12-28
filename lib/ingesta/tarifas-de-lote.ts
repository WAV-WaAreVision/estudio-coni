import type { SupabaseClient } from "@supabase/supabase-js"
import { maximoDeLeerPantalla, type Tarifas } from "@/lib/dominio/material-de-lote/estimar"
import { estimarLectura } from "@/lib/ingesta/estimar-lectura"
import { estimarVoces } from "@/lib/ingesta/voces"
import type { Database } from "@/lib/supabase/database.types"

// Lowest and highest real charge in production by 28-12-2026: 156 claims requests and 6 strategy cards.
const COBRO_POR_TRAMO = { min: 0.0107, max: 0.0738 }
const COBRO_POR_FICHA = { min: 0.0242, max: 0.2723 }
const HABLANTES_DE_UN_PANEL = 8

/** What «Leer también la pantalla» can cost at most. `ideasUsd`: what the ideas of what is said cost. */
export const maximoDePantalla = (ideasUsd: number): number =>
  maximoDeLeerPantalla({ porGrupoDeImagenes: estimarLectura(20), porTramo: COBRO_POR_TRAMO }, ideasUsd)

/** Prices for the estimate of a folder; read here so the browser carries none. */
export async function leerTarifasDeLote(db: SupabaseClient<Database>): Promise<Tarifas> {
  const { data, error } = await db.from("ajustes").select("usd_por_hora_transcripcion").single()
  if (error) throw new Error(`No pude leer el precio de transcripción: ${error.message}`, { cause: error })
  return {
    transcripcionPorHora: Number(data.usd_por_hora_transcripcion),
    porGrupoDeImagenes: estimarLectura(20),
    porTramo: COBRO_POR_TRAMO,
    ficha: COBRO_POR_FICHA,
    vocesMaximo: estimarVoces(HABLANTES_DE_UN_PANEL),
  }
}
