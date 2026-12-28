import type { SupabaseClient } from "@supabase/supabase-js"
import type { Database } from "@/lib/supabase/database.types"

/**
 * What spends by itself (spec 2026-11-02, D2). The engine and the merges are ON by default and Coni turns them off in
 * Ajustes › Presupuesto; the debates (change 2a) are OFF and have no control on screen until 2b.
 */
export interface Interruptores {
  motorSemanal: boolean
  fusionesNocturnas: boolean
  debatesNocturnos: boolean
}

export async function leerInterruptores(db: SupabaseClient<Database>): Promise<Interruptores> {
  const { data, error } = await db
    .from("ajustes")
    .select("motor_semanal_activo, fusiones_nocturnas_activas, debates_nocturnos_activo")
    .maybeSingle()
  if (error) throw new Error(`No pude leer los interruptores de Ajustes: ${error.message}`, { cause: error })
  if (!data) throw new Error("Falta la fila de ajustes.")
  return {
    motorSemanal: data.motor_semanal_activo,
    fusionesNocturnas: data.fusiones_nocturnas_activas,
    debatesNocturnos: data.debates_nocturnos_activo,
  }
}
