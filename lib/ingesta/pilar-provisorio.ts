import type { SupabaseClient } from "@supabase/supabase-js"
import { leerTodas } from "@/lib/datos/paginas"
import type { Calibracion } from "@/lib/dominio/parecido"
import { falloDeBase } from "@/lib/ingesta/gasto-material"
import type { Database } from "@/lib/supabase/database.types"

type Db = SupabaseClient<Database>

// `tema_mas_cercano` answers float8 and the column stores float8: the same score reads back equal unless the centroid
// moved. The margin only absorbs a last-digit difference in the round trip.
const MARGEN = 1e-9

export interface ResultadoProvisorios {
  /** Live claims with a vector and no topic. */
  revisadas: number
  /** Those whose nearest active topic reaches the threshold. */
  conProvisorio: number
  /** Rows written because their value changed. */
  cambiadas: number
}

interface SinTema {
  id: string
  vector: string
  tema_provisorio_id: string | null
  parecido_provisorio: number | null
}

async function leerSinTema(db: Db): Promise<SinTema[]> {
  const filas = await leerTodas("las afirmaciones sin tema", (despuesDe, limite) => {
    const consulta = db
      .from("afirmaciones")
      .select("id, vector, tema_provisorio_id, parecido_provisorio")
      .is("tema_id", null)
      .eq("excluida", false)
      .not("vector", "is", null)
    return (despuesDe === null ? consulta : consulta.gt("id", despuesDe)).order("id").limit(limite)
  })
  return filas.flatMap((fila) => (fila.vector ? [{ ...fila, vector: fila.vector }] : []))
}

function sinCambio(fila: SinTema, temaId: string | null, parecido: number | null): boolean {
  if (fila.tema_provisorio_id !== temaId) return false
  if (fila.parecido_provisorio === null || parecido === null) return fila.parecido_provisorio === parecido
  return Math.abs(fila.parecido_provisorio - parecido) < MARGEN
}

/**
 * Change 6c-4: every live claim with a vector and no topic gets its nearest active topic as provisional when the score
 * reaches `calibracion.pilarProvisorio`, or none. Only rows whose value changed are written, and never a claim that
 * entered a topic meanwhile. No provider is called: the vectors are already stored.
 */
export async function asignarTemasProvisorios(db: Db, calibracion: Calibracion): Promise<ResultadoProvisorios> {
  const afirmaciones = await leerSinTema(db)
  const resultado: ResultadoProvisorios = { revisadas: afirmaciones.length, conProvisorio: 0, cambiadas: 0 }
  for (const afirmacion of afirmaciones) {
    const { data: cercano, error } = await db.rpc("tema_mas_cercano", {
      p_vector: afirmacion.vector,
      p_umbral: calibracion.pilarProvisorio,
    })
    if (error) throw falloDeBase("No pude buscar el tema más cercano de una afirmación sin tema", error)
    const mejor = cercano[0]
    if (mejor) resultado.conProvisorio += 1
    const temaId = mejor?.tema_id ?? null
    const parecido = mejor?.similitud ?? null
    if (sinCambio(afirmacion, temaId, parecido)) continue
    const { error: errorEscritura } = await db
      .from("afirmaciones")
      .update({ tema_provisorio_id: temaId, parecido_provisorio: parecido })
      .eq("id", afirmacion.id)
      .is("tema_id", null)
    if (errorEscritura) throw falloDeBase("No pude guardar el tema provisorio", errorEscritura)
    resultado.cambiadas += 1
  }
  return resultado
}
