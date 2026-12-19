import type { SupabaseClient } from "@supabase/supabase-js"
import { z } from "zod"
import {
  ESTADOS_DE_PREGUNTA,
  type PreguntaDeInteres,
  pendientes,
  TIPOS_DE_PREGUNTA,
} from "@/lib/dominio/biblioteca/preguntas-de-interes"
import { REDES } from "@/lib/dominio/pilares"
import type { Database } from "@/lib/supabase/database.types"
import { leerAdivinanzas } from "./interes-adivinado"

type Db = SupabaseClient<Database>

// Checked once here: the generated types say text where the table's checks say a closed set.
const Fila = z.object({
  posicion: z.number().int(),
  tema_id: z.string(),
  red: z.enum(REDES),
  tipo: z.enum(TIPOS_DE_PREGUNTA),
  estado: z.enum(ESTADOS_DE_PREGUNTA),
  renovado_en: z.iso.datetime({ offset: true }).nullable(),
})

/**
 * The week's items, in order. Coni's first read of the week builds the batch, so this is a POST (`rpc` without
 * `get`): a GET runs read-only and would fail on Monday. Anyone but Coni gets `solo_coni`.
 */
async function leerFilas(db: Db) {
  const { data, error } = await db.rpc("preguntas_de_la_semana")
  if (error) throw new Error(`No pude leer las preguntas de la semana: ${error.message}`, { cause: error })
  return z.array(Fila).parse(data)
}

/** Change 3b: the week's questions with the topic's name and, for a pending guess, the guess (3c: and the kind). */
export async function leerPreguntasDeLaSemana(db: Db): Promise<PreguntaDeInteres[]> {
  const filas = await leerFilas(db)
  if (filas.length === 0) return []
  const ids = [...new Set(filas.map((f) => f.tema_id))]
  // One topic per call: a whole network's guess would compute every unrated topic for five.
  const [{ data: temas, error }, adivinanzas] = await Promise.all([
    db.from("temas").select("id, nombre").in("id", ids),
    Promise.all(
      filas.map((f) =>
        f.estado === "pendiente" && f.tipo === "adivinanza"
          ? leerAdivinanzas(db, { red: f.red, tema: f.tema_id }).then((m) => m.get(f.tema_id)?.[f.red] ?? null)
          : null,
      ),
    ),
  ])
  if (error) throw new Error(`No pude leer los temas de las preguntas: ${error.message}`, { cause: error })
  const nombres = new Map((temas ?? []).map((t) => [t.id, t.nombre]))
  return filas.map((f, i) => {
    const nombre = nombres.get(f.tema_id)
    // A question without its topic's name would ask about nothing: the page shows its error screen instead.
    if (nombre === undefined) throw new Error(`No encontré el nombre del tema ${f.tema_id} de las preguntas`)
    return {
      posicion: f.posicion,
      temaId: f.tema_id,
      red: f.red,
      tipo: f.tipo,
      estado: f.estado,
      nombre,
      adivinanza: adivinanzas[i] ?? null,
      renovadoEn: f.renovado_en,
    }
  })
}

/** Inicio opens even when this read fails: logged, counts 0 (same as the label batch). */
export async function contarPreguntasEnInicio(db: Db): Promise<number> {
  try {
    return pendientes(await leerFilas(db))
  } catch (error) {
    console.error("No pude contar las preguntas de interés para Inicio", error)
    return 0
  }
}
