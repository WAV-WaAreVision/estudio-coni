import type { SupabaseClient } from "@supabase/supabase-js"
import { ANTELACION_DE_AGENDA_MS, ESTADOS_FECHADOS, fechasTomadas, propuestaVigente } from "@/lib/calendario/propuestas"
import { leerPausasDeInicio } from "@/lib/datos/pausas"
import { destinosDe, pendientesDe } from "@/lib/dominio/destinos"
import { tipoDePieza } from "@/lib/dominio/estados"
import { diaCorto } from "@/lib/dominio/fechas"
import type { IdeaDelBanco } from "@/lib/dominio/ideas"
import type { MotivoDePausa, ProveedorConPausa } from "@/lib/dominio/pausas"
import { etiquetaDeSiguiente, rutaDeFirma, siguientePorFirmar } from "@/lib/dominio/siguiente-por-firmar"
import { ESPERAN_FIRMA, type PiezaDeInicio } from "@/lib/inicio/modelo"
import type { Database } from "@/lib/supabase/database.types"

type Db = SupabaseClient<Database>

export interface IdeaLeidaParaInicio extends IdeaDelBanco {
  gancho: string
  angulo_id: string | null
}

export interface DatosDeInicio {
  piezas: PiezaDeInicio[]
  /** Pillars of the pieces started in the last 30 days, one per piece. */
  recientes: IdeaDelBanco["pilar"][]
  banco: IdeaLeidaParaInicio[]
  /** Each piece's angle id, when its idea has one. */
  angulos: ReadonlyMap<string, string>
  zona: string
  /** The weekly engine's switch (Ajustes › Presupuesto): off, Inicio promises no new ideas. */
  motorSemanalActivo: boolean
  /** The open provider pauses, oldest first (A10). */
  pausas: { proveedor: ProveedorConPausa; motivo: MotivoDePausa }[]
}

const DIAS_RECIENTES_MS = 30 * 24 * 60 * 60 * 1000
const PIEZAS_A_LEER = 80

function fallo(contexto: string, error: { message: string }): Error {
  return new Error(`${contexto}: ${error.message}`, { cause: error })
}

// The column is checked in the database; this narrows the type and fails loudly if that ever changes.
function fuerzaDe(valor: string): IdeaDelBanco["fuerza"] {
  if (valor === "alta" || valor === "media" || valor === "baja") return valor
  throw new Error(`Fuerza de idea desconocida: ${valor}`)
}

/** Everything Inicio shows, through Coni's session: row level security decides what she can read. */
export async function leerDatosDeInicio(db: Db, ahora: number): Promise<DatosDeInicio> {
  const [piezas, ideas, ajustes, pausas] = await Promise.all([
    db
      .from("piezas")
      .select(
        "id, tipo, titulo, estado, explicacion, guion, puerta2_publicar_en, permalink, actualizada_en, creada_en, destinos, ideas(pilar, angulo_id), publicaciones(destino, estado)",
      )
      .not("estado", "in", "(idea,descartado)")
      .order("actualizada_en", { ascending: false })
      .limit(PIEZAS_A_LEER),
    db.from("ideas").select("id, gancho, pilar, angulo_id, fuerza, numero, fijada_en").eq("estado", "idea"),
    db.from("ajustes").select("zona, motor_semanal_activo").maybeSingle(),
    leerPausasDeInicio(db),
  ])
  if (piezas.error) throw fallo("No pude leer las piezas", piezas.error)
  if (ideas.error) throw fallo("No pude leer las ideas", ideas.error)
  if (ajustes.error) throw fallo("No pude leer los ajustes", ajustes.error)

  const desde = ahora - DIAS_RECIENTES_MS
  return {
    pausas,
    piezas: piezas.data.map((fila) => ({
      tipo: tipoDePieza(fila.tipo),
      id: fila.id,
      titulo: fila.titulo,
      estado: fila.estado,
      explicacion: fila.explicacion,
      guion: fila.guion,
      pilar: fila.ideas?.pilar ?? null,
      publicarEn: fila.puerta2_publicar_en,
      permalink: fila.permalink,
      actualizadaEn: fila.actualizada_en,
      destinos: destinosDe(fila.destinos),
      pendientes: pendientesDe(fila.publicaciones),
    })),
    recientes: piezas.data.flatMap((fila) =>
      fila.ideas && Date.parse(fila.creada_en) >= desde ? [fila.ideas.pilar] : [],
    ),
    banco: ideas.data.map(({ fijada_en, ...idea }) => ({
      ...idea,
      fuerza: fuerzaDe(idea.fuerza),
      fijada: fijada_en !== null,
    })),
    angulos: new Map(
      piezas.data.flatMap((fila) => (fila.ideas?.angulo_id ? [[fila.id, fila.ideas.angulo_id] as const] : [])),
    ),
    zona: ajustes.data?.zona ?? "America/Santiago",
    motorSemanalActivo: ajustes.data?.motor_semanal_activo ?? true,
  }
}

/**
 * «Siguiente: …» after a signature: where to go and what it says, or null when nothing else waits (change 28b). A stored
 * proposal counts only while it holds, by the Agenda's rule: at least its margin ahead and on no signed piece's time.
 * One that passed or was taken is no date, so it is neither named nor sorted first.
 */
export async function leerSiguientePorFirmar(
  db: Db,
  firmadaId: string,
  ahora: number = Date.now(),
): Promise<{ href: string; etiqueta: string } | null> {
  const [piezas, firmadas, ajustes] = await Promise.all([
    db
      .from("piezas")
      .select("id, tipo, estado, creada_en, fechas_propuestas(publicar_en)")
      .in("estado", [...ESPERAN_FIRMA])
      .neq("id", firmadaId),
    db
      .from("piezas")
      .select("estado, puerta2_publicar_en")
      .in("estado", [...ESTADOS_FECHADOS]),
    db.from("ajustes").select("zona").maybeSingle(),
  ])
  if (piezas.error) throw fallo("No pude leer las piezas por firmar", piezas.error)
  if (firmadas.error) throw fallo("No pude leer las horas firmadas", firmadas.error)
  if (ajustes.error) throw fallo("No pude leer los ajustes", ajustes.error)
  const tomadas = new Set(
    fechasTomadas(firmadas.data.map((fila) => ({ estado: fila.estado, publicarEn: fila.puerta2_publicar_en }))).map(
      (iso) => Date.parse(iso),
    ),
  )
  const siguiente = siguientePorFirmar(
    piezas.data.map((fila) => ({
      id: fila.id,
      tipo: tipoDePieza(fila.tipo),
      estado: fila.estado,
      creadaEn: fila.creada_en,
      fechaPropuesta: propuestaVigente(fila.fechas_propuestas?.publicar_en ?? null, {
        ahora,
        tomadas,
        antelacionMs: ANTELACION_DE_AGENDA_MS,
      }),
    })),
    firmadaId,
  )
  if (siguiente === null) return null
  const zona = ajustes.data?.zona ?? "America/Santiago"
  const dia = siguiente.fechaPropuesta ? diaCorto(siguiente.fechaPropuesta, zona) : null
  return { href: rutaDeFirma(siguiente), etiqueta: etiquetaDeSiguiente(siguiente, dia) }
}
