import type { SupabaseClient } from "@supabase/supabase-js"
import type { Database } from "@/lib/supabase/database.types"
import { leerPanelDelTaller } from "@/lib/taller/panel"
import { SugerenciasDelTaller } from "./sugerencias"

/**
 * Change 21b's panel, read on its own: the page streams the picker first and a failure here stays inside
 * `IslaDeSugerencias` instead of taking the whole Taller down with it.
 */
export async function PanelDeSugerencias({ db }: { db: SupabaseClient<Database> }) {
  return <SugerenciasDelTaller panel={await leerPanelDelTaller(db, Date.now())} />
}
