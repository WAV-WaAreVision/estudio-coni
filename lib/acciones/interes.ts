import type { SupabaseClient } from "@supabase/supabase-js"
import { z } from "zod"
import { Falla } from "@/lib/dominio/falla"
import { NIVELES_GUARDADOS, TEMA_NO_DISPONIBLE } from "@/lib/dominio/interes"
import { REDES } from "@/lib/dominio/pilares"
import type { Database } from "@/lib/supabase/database.types"
import { aResultado, type Resultado } from "./resultado"

type Db = SupabaseClient<Database>

export const CalificacionDeTema = z.object({
  temaId: z.uuid(),
  red: z.enum(REDES),
  nivel: z.enum(NIVELES_GUARDADOS),
  /** Change 3b: «preguntas» from the weekly page; Temas and the topic page send nothing. */
  origen: z.enum(["temas", "preguntas"]).default("temas"),
})

/** One tap on a topic's interest (change 3a). `calificar_tema` checks it is Coni and that the topic is still live. */
export function calificarTema(deps: { db: Db }, c: z.output<typeof CalificacionDeTema>): Promise<Resultado> {
  return aResultado("calificarTema", async () => {
    const { error } = await deps.db.rpc("calificar_tema", {
      p_tema: c.temaId,
      p_red: c.red,
      p_nivel: c.nivel,
      p_origen: c.origen,
    })
    if (error?.message === "tema_no_disponible") throw new Falla(TEMA_NO_DISPONIBLE)
    if (error) throw new Error(`No pude calificar el tema ${c.temaId}: ${error.message}`, { cause: error })
    return {}
  })
}
