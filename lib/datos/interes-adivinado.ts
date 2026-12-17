import type { SupabaseClient } from "@supabase/supabase-js"
import { z } from "zod"
import { diaLocal } from "@/lib/dominio/fechas"
import { NIVELES_DE_INTERES } from "@/lib/dominio/interes"
import { type AdivinanzasDeTema, MOTIVOS_DE_ADIVINANZA } from "@/lib/dominio/interes-adivinado"
import { REDES, type Red } from "@/lib/dominio/pilares"
import type { Database } from "@/lib/supabase/database.types"
import { leerPorRangos } from "./paginas"

type Db = SupabaseClient<Database>

const Fila = z.object({
  tema_id: z.string(),
  nivel: z.enum(NIVELES_DE_INTERES).nullable(),
  territorio_nuevo: z.boolean(),
  // numeric may arrive as a string through PostgREST.
  seguridad: z
    .union([z.number(), z.string()])
    .nullable()
    .transform((s) => (s === null ? null : Number(s))),
  vecinos: z.array(z.string()),
  motivo: z.enum(MOTIVOS_DE_ADIVINANZA),
})

/**
 * Change 3b: the guesses for Coni's unrated live topics, per network, from `adivinar_interes` (one call computes a
 * whole network; the view `tema_interes_adivinado` would compute both even for one topic). A rated topic is absent.
 */
export async function leerAdivinanzas(
  db: Db,
  filtro: { red?: Red; tema?: string } = {},
): Promise<Map<string, AdivinanzasDeTema>> {
  const redes = filtro.red ? [filtro.red] : REDES
  const porRed = await Promise.all(
    redes.map(async (red) => {
      const filas = await leerPorRangos(`las adivinanzas de interés en ${red}`, (desde, hasta) =>
        db
          .rpc("adivinar_interes", filtro.tema ? { p_red: red, p_tema: filtro.tema } : { p_red: red })
          .order("tema_id")
          .range(desde, hasta),
      )
      return { red, filas }
    }),
  )
  const mapa = new Map<string, AdivinanzasDeTema>()
  for (const { red, filas } of porRed) {
    for (const cruda of filas) {
      // Asked by id, the function answers «calificado» for a rated topic; the map leaves it out.
      if (cruda.motivo === "calificado") continue
      const fila = Fila.parse(cruda)
      mapa.set(fila.tema_id, {
        ...mapa.get(fila.tema_id),
        [red]: {
          nivel: fila.nivel,
          territorioNuevo: fila.territorio_nuevo,
          seguridad: fila.seguridad,
          vecinos: fila.vecinos,
          motivo: fila.motivo,
        },
      })
    }
  }
  return mapa
}

/** «Acerté» for the Santiago month that contains `ahora`. */
export async function leerAciertos(db: Db, red: Red, ahora: number): Promise<{ aciertos: number; total: number }> {
  const mes = `${diaLocal(ahora, "America/Santiago").slice(0, 7)}-01`
  const { data, error } = await db.rpc("aciertos_del_mes", { p_red: red, p_mes: mes })
  if (error) throw new Error(`No pude leer los aciertos de ${red}: ${error.message}`, { cause: error })
  const fila = z.array(z.object({ aciertos: z.number(), total: z.number() })).parse(data)[0]
  return fila ?? { aciertos: 0, total: 0 }
}

/** «Llevas N»: the ratings the guess learns from in `red` (`calificados_para_adivinar`, the guess's own base). */
export async function leerCalificadosParaAdivinar(db: Db, red: Red): Promise<number> {
  const { data, error } = await db.rpc("calificados_para_adivinar", { p_red: red })
  if (error) throw new Error(`No pude contar los temas calificados de ${red}: ${error.message}`, { cause: error })
  return z.number().int().parse(data)
}
