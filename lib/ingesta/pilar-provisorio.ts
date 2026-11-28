import type { SupabaseClient } from "@supabase/supabase-js"
import { z } from "zod"
import type { Calibracion } from "@/lib/dominio/parecido"
import { falloDeBase } from "@/lib/ingesta/gasto-material"
import type { Database } from "@/lib/supabase/database.types"

type Db = SupabaseClient<Database>

export interface ResultadoProvisorios {
  /** Live claims with a vector and no topic. */
  revisadas: number
  /** Those whose nearest active topic reaches the threshold. */
  conProvisorio: number
  /** Rows written because their value changed. */
  cambiadas: number
}

const Respuesta = z.object({ revisadas: z.number(), con_provisorio: z.number(), cambiadas: z.number() })

/**
 * Change 6c-4: every live claim with a vector and no topic gets its nearest active topic as provisional when the score
 * reaches `calibracion.pilarProvisorio`, or none. One set-based statement (`asignar_temas_provisorios`): only rows whose
 * value changed are written, and never a claim that entered a topic meanwhile. No provider is called: the vectors are
 * already stored.
 */
export async function asignarTemasProvisorios(db: Db, calibracion: Calibracion): Promise<ResultadoProvisorios> {
  const { data, error } = await db.rpc("asignar_temas_provisorios", { p_umbral: calibracion.pilarProvisorio })
  if (error) throw falloDeBase("No pude asignar los temas provisorios", error)
  const r = Respuesta.parse(data)
  return { revisadas: r.revisadas, conProvisorio: r.con_provisorio, cambiadas: r.cambiadas }
}
