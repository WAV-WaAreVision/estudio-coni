import type { SupabaseClient } from "@supabase/supabase-js"
import { z } from "zod"
import { NIVELES_DE_INTERES } from "@/lib/dominio/interes"
import type { PesosDeTema } from "@/lib/dominio/interes-con-peso"
import { REDES, type Red } from "@/lib/dominio/pilares"
import type { Database } from "@/lib/supabase/database.types"
import { leerPorRangos } from "./paginas"

type Db = SupabaseClient<Database>

// numeric may arrive as a string through PostgREST.
const numero = z.union([z.number(), z.string()]).transform(Number)
const Fila = z.object({
  tema_id: z.string(),
  red: z.enum(REDES),
  nivel: z.enum(NIVELES_DE_INTERES),
  peso: numero,
  valor: numero,
  anclado: z.boolean(),
  renovado_en: z.iso.datetime({ offset: true }),
  se_apaga: z.boolean(),
})

/**
 * Change 3c: each live rated topic's current weight per network (`interes_con_peso`), narrowed to one network or one
 * topic. Callers degrade on failure: Temas without marks, the Taller with bare levels.
 */
export async function leerPesos(db: Db, filtro: { red?: Red; tema?: string } = {}): Promise<Map<string, PesosDeTema>> {
  const filas = await leerPorRangos("el peso del interés", (desde, hasta) => {
    let consulta = db.rpc("interes_con_peso", filtro.red ? { p_red: filtro.red } : {})
    if (filtro.tema) consulta = consulta.eq("tema_id", filtro.tema)
    return consulta.order("tema_id").order("red").range(desde, hasta)
  })
  const pesos = new Map<string, PesosDeTema>()
  for (const cruda of filas) {
    const f = Fila.parse(cruda)
    pesos.set(f.tema_id, {
      ...pesos.get(f.tema_id),
      [f.red]: {
        nivel: f.nivel,
        peso: f.peso,
        valor: f.valor,
        anclado: f.anclado,
        renovadoEn: f.renovado_en,
        seApaga: f.se_apaga,
      },
    })
  }
  return pesos
}
