import type { SupabaseClient } from "@supabase/supabase-js"
import { z } from "zod"
import { Falla } from "@/lib/dominio/falla"
import { NIVELES_GUARDADOS, TEMA_NO_DISPONIBLE } from "@/lib/dominio/interes"
import { limiteDeAnclas, RITMOS_DE_INTERES, TEXTOS_DE_ANCLA } from "@/lib/dominio/interes-con-peso"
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

export const TemaEnRed = z.object({ temaId: z.uuid(), red: z.enum(REDES) })
export const CambioDeRitmo = z.object({ red: z.enum(REDES), meses: z.literal(RITMOS_DE_INTERES) })

type TemaEnRedLeido = z.output<typeof TemaEnRed>

/** One of 3c's functions on a topic in a network; the errors Coni can meet are said in her words. */
function sobreTema(nombre: string, funcion: "anclar_tema" | "soltar_tema" | "confirmar_interes") {
  return (deps: { db: Db }, t: TemaEnRedLeido): Promise<Resultado> =>
    aResultado(nombre, async () => {
      const { error } = await deps.db.rpc(funcion, { p_tema: t.temaId, p_red: t.red })
      if (error?.message === "tema_no_disponible") throw new Falla(TEMA_NO_DISPONIBLE)
      if (error?.message === "limite_de_anclas") throw new Falla(limiteDeAnclas(t.red))
      if (error?.message === "sin_calificar") throw new Falla(TEXTOS_DE_ANCLA.sinCalificar)
      if (error?.message === "no_es_alto") throw new Falla(TEXTOS_DE_ANCLA.yaNoEsAlto)
      if (error) throw new Error(`No pude ${nombre} ${t.temaId} en ${t.red}: ${error.message}`, { cause: error })
      return {}
    })
}

/** Change 3c: an anchored topic never fades in that network (up to 10 per network). */
export const anclarTema = sobreTema("anclarTema", "anclar_tema")
export const soltarTema = sobreTema("soltarTema", "soltar_tema")
/** «Sí, me sigue interesando»: a new «alto» with origin confirmacion. */
export const confirmarInteres = sobreTema("confirmarInteres", "confirmar_interes")

/** Ajustes › «Tu interés»: one network's rhythm. */
export function cambiarRitmo(deps: { db: Db }, c: z.output<typeof CambioDeRitmo>): Promise<Resultado> {
  return aResultado("cambiarRitmo", async () => {
    const { error } = await deps.db.rpc("cambiar_ritmo_de_interes", { p_red: c.red, p_meses: c.meses })
    if (error) throw new Error(`No pude cambiar el ritmo de ${c.red}: ${error.message}`, { cause: error })
    return {}
  })
}
