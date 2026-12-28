import type { SupabaseClient } from "@supabase/supabase-js"
import { z } from "zod"
import { VEREDICTOS_DE_DEBATE } from "@/lib/dominio/debates"
import { armarInforme, type InformeDeDebates, type ParRevisado } from "@/lib/dominio/informe-de-debates"
import { falloDeBase } from "@/lib/ingesta/gasto-material"
import type { Database } from "@/lib/supabase/database.types"
import { leerPendientes } from "./revisar"

/** Under PostgREST's max_rows (1,000, supabase/config.toml), so a full page always means there may be another. */
const FILAS_POR_PAGINA = 500

const Veredicto = z.enum(VEREDICTOS_DE_DEBATE)
const IDEA =
  "id, texto, postura, excluida, autor_id, autores ( nombre, borrar_desde ), materiales ( titulo, borrar_desde )"

interface IdeaLeida {
  id: string
  texto: string
  postura: string | null
  excluida: boolean
  autor_id: string | null
  autores: { nombre: string; borrar_desde: string | null } | null
  materiales: { titulo: string | null; borrar_desde: string | null }
}

const deFila = ({ id, texto, postura, autores, materiales }: IdeaLeida) => ({
  id,
  texto,
  postura,
  // A left join on purpose: an idea can lose its author after it was reviewed.
  autor: autores ? autores.nombre : null,
  material: materiales.titulo,
})

const fueraDelInforme = (idea: IdeaLeida) =>
  idea.excluida ||
  idea.materiales.borrar_desde !== null ||
  (idea.autores !== null && idea.autores.borrar_desde !== null)

/** Authors can be merged after a review. An idea with no author is nobody's, so it matches none. */
const yaNoEsDebate = (a: IdeaLeida, b: IdeaLeida) =>
  fueraDelInforme(a) || fueraDelInforme(b) || (a.autor_id !== null && a.autor_id === b.autor_id)

/**
 * Everything in `debate_pares`, whoever saved it and whenever, as the trial's report. Left out: pairs that by now are by
 * one author, have an idea hidden or being deleted, or are pending again because an idea changed, so their verdict is
 * about another text. The database says which those are: the fingerprint lives there only. Pays nothing.
 */
export async function leerInforme(
  db: SupabaseClient<Database>,
  porPagina = FILAS_POR_PAGINA,
): Promise<InformeDeDebates> {
  const vencidos = new Set((await leerPendientes(db, null)).map(({ a, b }) => `${a}|${b}`))
  const pares: ParRevisado[] = []
  for (let desde = 0; ; desde += porPagina) {
    const { data, error } = await db
      .from("debate_pares")
      .select(
        `veredicto, razon, depende_de, seguro, similitud, mismo_tema, a:afirmaciones!debate_pares_afirmacion_a_fkey ( ${IDEA} ), b:afirmaciones!debate_pares_afirmacion_b_fkey ( ${IDEA} )`,
      )
      .order("afirmacion_a")
      .order("afirmacion_b")
      .range(desde, desde + porPagina - 1)
    if (error) throw falloDeBase("No pude leer las comparaciones guardadas", error)
    for (const f of data) {
      if (vencidos.has(`${f.a.id}|${f.b.id}`) || yaNoEsDebate(f.a, f.b)) continue
      pares.push({
        a: deFila(f.a),
        b: deFila(f.b),
        veredicto: Veredicto.parse(f.veredicto),
        razon: f.razon,
        dependeDe: f.depende_de,
        seguro: f.seguro,
        similitud: f.similitud,
        mismoTema: f.mismo_tema,
      })
    }
    if (data.length < porPagina) return armarInforme(pares)
  }
}
