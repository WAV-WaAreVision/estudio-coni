import type { SupabaseClient } from "@supabase/supabase-js"
import { leerPilares } from "@/lib/datos/pilares"
import {
  guardarSugerencias,
  leerFusiones,
  leerHistorialDelTaller,
  leerIdeasDelMotor,
  leerPares,
  leerSugerenciasDeLaSemana,
  leerSugerenciasDescartadas,
  leerTemasParaSugerir,
  type SugerenciaDelTaller,
} from "@/lib/datos/taller"
import { pilaresParaElegir } from "@/lib/dominio/pilares"
import { avisosDeBalance, delUltimoMes, pilaresDeCombinacion } from "@/lib/dominio/taller/balance"
import { aprender, type CombinacionRegistrada, clave, combinacionesDeConi } from "@/lib/dominio/taller/perfil"
import {
  COMBINACIONES_PARA_SUGERIR,
  type Sugerencia,
  sugerir,
  type TemaParaSugerir,
  textoDelUmbral,
} from "@/lib/dominio/taller/sugerencias"
import type { Database } from "@/lib/supabase/database.types"

type Db = SupabaseClient<Database>

/** `huboSugerencias`: the week was computed and stored, so an empty `lista` means she went through every one. */
export type SugerenciasDelPanel =
  | { tipo: "umbral"; texto: string }
  | { tipo: "listas"; lista: SugerenciaDelTaller[]; huboSugerencias: boolean }

export interface PanelDelTaller {
  sugerencias: SugerenciasDelPanel
  balance: string[]
}

async function calcular(
  db: Db,
  historial: readonly CombinacionRegistrada[],
  temas: ReadonlyMap<string, TemaParaSugerir>,
): Promise<Sugerencia[]> {
  const [pares, ideasDelMotor, sugerenciasDescartadas] = await Promise.all([
    leerPares(db),
    leerIdeasDelMotor(db),
    leerSugerenciasDescartadas(db),
  ])
  const descartadas = new Set(sugerenciasDescartadas.map(([a, b]) => clave(a, b)))
  const perfil = aprender({
    combinaciones: historial,
    ideasDelMotor,
    sugerenciasDescartadas,
    puentes: new Map(pares.map((p) => [clave(p.a, p.b), p.puente])),
    pilaresDeTema: new Map([...temas].map(([id, t]) => [id, new Set(t.pilares.map((p) => `${p.red}:${p.slug}`))])),
  })
  return sugerir({ perfil, pares, temas, descartadas })
}

/**
 * The Taller entry's panel (change 21b): the threshold line, or the week's suggestions computed the first time she
 * opens the Taller that week and reused after; then the month's balance. Free: no provider call. The week is the
 * database's (`semana_del_taller()`, Monday in Santiago); `ahora` only measures the balance's month.
 */
export async function leerPanelDelTaller(db: Db, ahora: number): Promise<PanelDelTaller> {
  const [historial, catalogo, fusiones] = await Promise.all([
    leerHistorialDelTaller(db),
    leerPilares(db),
    leerFusiones(db),
  ])
  const temas = await leerTemasParaSugerir(db, catalogo)
  const activos = pilaresParaElegir(catalogo).flatMap((p) =>
    p.red === null ? [] : [{ slug: p.slug, nombreCorto: p.nombreCorto, red: p.red }],
  )
  const balance =
    historial.length === 0
      ? []
      : avisosDeBalance(
          delUltimoMes(historial, ahora).map((c) => ({ pilares: pilaresDeCombinacion(c.temas, temas, fusiones) })),
          activos,
        )

  const deConi = combinacionesDeConi(historial)
  if (deConi < COMBINACIONES_PARA_SUGERIR) {
    return { sugerencias: { tipo: "umbral", texto: textoDelUmbral(deConi) }, balance }
  }
  let guardadas = await leerSugerenciasDeLaSemana(db)
  if (!guardadas.hay) {
    const nuevas = await calcular(db, historial, temas)
    // Nothing to suggest stores nothing, so a later open tries again (spec amendment 12).
    if (nuevas.length > 0) {
      await guardarSugerencias(db, nuevas)
      guardadas = await leerSugerenciasDeLaSemana(db)
    }
  }
  return { sugerencias: { tipo: "listas", lista: guardadas.nuevas, huboSugerencias: guardadas.hay }, balance }
}
