import type { SupabaseClient } from "@supabase/supabase-js"
import { esNivelDeInteres, type InteresDeTema } from "@/lib/dominio/interes"
import { esRed, type Red } from "@/lib/dominio/pilares"
import type { Database } from "@/lib/supabase/database.types"
import { leerPorRangos } from "./paginas"

type Db = SupabaseClient<Database>

/**
 * Change 3a: each live topic's current rating per network (`tema_interes_vigente`), narrowed to one network or one
 * topic. The only reader of the view: Temas, the topic page and the Taller go through it.
 */
export async function leerInteres(
  db: Db,
  filtro: { red?: Red; tema?: string } = {},
): Promise<Map<string, InteresDeTema>> {
  const filas = await leerPorRangos("el interés de los temas", (desde, hasta) => {
    let consulta = db.from("tema_interes_vigente").select("tema_id, red, nivel, creada_en")
    if (filtro.red) consulta = consulta.eq("red", filtro.red)
    if (filtro.tema) consulta = consulta.eq("tema_id", filtro.tema)
    return consulta.order("tema_id").order("red").range(desde, hasta)
  })
  const interes = new Map<string, InteresDeTema>()
  for (const fila of filas) {
    // A view's columns read as nullable; a row that breaks the table's checks is a bug to see, not to skip.
    if (fila.tema_id === null || fila.creada_en === null || !esRed(fila.red) || !esNivelDeInteres(fila.nivel)) {
      throw new Error(`Calificación inesperada en tema_interes_vigente: ${JSON.stringify(fila)}`)
    }
    interes.set(fila.tema_id, {
      ...interes.get(fila.tema_id),
      [fila.red]: { nivel: fila.nivel, creadaEn: fila.creada_en },
    })
  }
  return interes
}
