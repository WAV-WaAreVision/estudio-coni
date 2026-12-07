import type { SupabaseClient } from "@supabase/supabase-js"
import { actualizarPieza, type FilaDePieza } from "@/lib/datos/repositorio"
import type { Database } from "@/lib/supabase/database.types"

// The estimates live in a pure module so client screens can price their buttons; the runs keep importing them here.
export {
  aCuatroDecimales,
  ESTIMADO_ACORTAR_CLAUDE_USD,
  ESTIMADO_CARRUSEL_CLAUDE_USD,
  ESTIMADO_GUION_CLAUDE_USD,
  ESTIMADO_POR_GUION_USD,
  estimarCostoVoz,
  MINIMO_USD,
} from "@/lib/dominio/estimados"

/** A plain Error: Trigger.dev retries the run, which reads the piece again and finds what changed. */
export function piezaCambio(): Error {
  return new Error("La pieza cambió mientras se producía.")
}

/** Writes only the explanation: the piece stays where it is and Coni reads why nothing happened. */
export async function explicar(
  deps: { db: SupabaseClient<Database> },
  fila: FilaDePieza,
  explicacion: string,
): Promise<void> {
  const guardada = await actualizarPieza(deps.db, fila.id, fila.version, { version: fila.version + 1, explicacion })
  if (!guardada) throw piezaCambio()
}
