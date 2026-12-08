import type Anthropic from "@anthropic-ai/sdk"
import type { SupabaseClient } from "@supabase/supabase-js"
import { z } from "zod"
import { ESTIMADO_COMBINAR_USD } from "@/lib/dominio/estimados"
import { pilaresParaElegir } from "@/lib/dominio/pilares"
import {
  type CandidataDeTaller,
  type OpcionPropuesta,
  type OpcionRevisada,
  revisarOpciones,
} from "@/lib/dominio/taller/opciones"
import { falloDeBase, pagadoAntesEn, pagarPaso, redondear } from "@/lib/ingesta/gasto-material"
import { contextoEditorial } from "@/lib/motor/semanal"
import { TEXTO_LIMITE } from "@/lib/presupuesto/limite"
import type { Almacen } from "@/lib/proveedores/almacen"
import {
  cobroDeFalla,
  costoClaude,
  escribirOpcionesTaller,
  MODELO_POR_TAREA,
  salidaDelTaller,
} from "@/lib/proveedores/anthropic"
import type { Database, Json } from "@/lib/supabase/database.types"

type Db = SupabaseClient<Database>

export interface DepsDelTaller {
  db: Db
  claude: Anthropic
  almacen: Almacen
  ahora: () => string
}

export type ResultadoDeRonda =
  | { resultado: "omitida" }
  | { resultado: "fallida"; motivo: string }
  | { resultado: "lista"; visibles: number; rechazadas: number; costoUsd: number }

export const OPCIONES_POR_RONDA = 5
const AFIRMACIONES_POR_TEMA = 8
export const SIN_AFIRMACIONES =
  "Estos temas todavía no tienen afirmaciones. Sube material sobre ellos antes de combinarlos."

/** Where a round's paid answer is checkpointed: a retry, or a run under a pause, stores it without paying again. */
export const archivoDeOpciones = (rondaId: string) => `taller/${rondaId}/opciones.json`

const PAGADO = z.object({ propuestas: salidaDelTaller.shape.opciones, costoUsd: z.number() })
type Pagado = { propuestas: readonly OpcionPropuesta[]; costoUsd: number }

/** The options as the plain JSON `guardar_opciones_taller` reads. */
function opcionesAJson(opciones: readonly OpcionRevisada[]): Json {
  return opciones.map((o) => ({
    orden: o.orden,
    enfoque: o.enfoque,
    red: o.red,
    formato: o.formato,
    pilar: o.pilar,
    nivelEvidencia: o.nivelEvidencia,
    advertencias: o.advertencias,
    gancho: o.gancho,
    desarrollo: o.desarrollo,
    respaldo: o.respaldo.map((r) => ({ afirmacionId: r.afirmacionId, aporte: r.aporte })),
    visible: o.visible,
    motivoRechazo: o.motivoRechazo,
  }))
}

/** Ends an attempt as failed. Only the attempt that owns the round writes it. */
export async function marcarFallida(db: Db, rondaId: string, intento: number, motivo: string): Promise<void> {
  const { error } = await db
    .from("rondas_taller")
    .update({ estado: "fallida", motivo_fallo: motivo, terminada_en: new Date().toISOString() })
    .eq("id", rondaId)
    .eq("intento", intento)
    .in("estado", ["pedida", "generando"])
  if (error) throw falloDeBase("No pude marcar la ronda como fallida", error)
}

async function tomarRonda(deps: DepsDelTaller, rondaId: string, intento: number) {
  const { data, error } = await deps.db
    .from("rondas_taller")
    .update({ estado: "generando", tomada_en: deps.ahora() })
    .eq("id", rondaId)
    .eq("intento", intento)
    .in("estado", ["pedida", "generando"])
    .select("numero, combinacion_id, combinaciones(temas)")
    .maybeSingle()
  if (error) throw falloDeBase("No pude tomar la ronda", error)
  return data
}

async function candidatasDe(db: Db, temas: readonly string[]): Promise<CandidataDeTaller[]> {
  const porId = new Map<string, CandidataDeTaller>()
  for (const tema of temas) {
    const { data, error } = await db.rpc("motor_afirmaciones_de_tema", {
      p_tema: tema,
      p_limite: AFIRMACIONES_POR_TEMA,
    })
    if (error) throw falloDeBase("No pude leer las afirmaciones del tema", error)
    for (const a of data)
      porId.set(a.id, { id: a.id, autor: a.autor, texto: a.texto, cita: a.cita, evidencia: a.evidencia })
  }
  return [...porId.values()]
}

async function ganchosAnteriores(db: Db, combinacionId: string, numero: number): Promise<string[]> {
  const { data, error } = await db
    .from("opciones_taller")
    .select("gancho, rondas_taller!inner(combinacion_id, numero)")
    .eq("rondas_taller.combinacion_id", combinacionId)
    .lt("rondas_taller.numero", numero)
    .eq("visible", true)
  if (error) throw falloDeBase("No pude leer las opciones anteriores", error)
  return data.map((o) => o.gancho)
}

/**
 * One attempt of one round. The paid answer is checkpointed per round, so a retry after a run that paid reuses it
 * instead of paying again (plan amendment 1); a failed call releases its reservation and is retried by Trigger.
 */
export async function generarRonda(
  deps: DepsDelTaller,
  entrada: { rondaId: string; intento: number },
): Promise<ResultadoDeRonda> {
  const { db } = deps
  const { rondaId, intento } = entrada
  const ronda = await tomarRonda(deps, rondaId, intento)
  if (!ronda?.combinaciones) return { resultado: "omitida" }
  const idsDeTemas = ronda.combinaciones.temas

  const fallar = async (motivo: string): Promise<ResultadoDeRonda> => {
    await marcarFallida(db, rondaId, intento, motivo)
    return { resultado: "fallida", motivo }
  }

  const candidatas = await candidatasDe(db, idsDeTemas)
  if (candidatas.length === 0) return fallar(SIN_AFIRMACIONES)

  const { data: filas, error } = await db.from("temas").select("id, nombre").in("id", idsDeTemas)
  if (error) throw falloDeBase("No pude leer los temas", error)
  const temas = idsDeTemas.flatMap((id) => filas.filter((t) => t.id === id))
  const contexto = await contextoEditorial(db)
  const archivo = archivoDeOpciones(rondaId)

  let pagado: Pagado | null = await pagadoAntesEn({ db, almacen: deps.almacen }, archivo, PAGADO)
  if (!pagado) {
    const yaPropuestas = await ganchosAnteriores(db, ronda.combinacion_id, ronda.numero)
    const pago = await pagarPaso(
      {
        db,
        almacen: deps.almacen,
        ahora: deps.ahora,
        clave: (paso) => `${paso}:${rondaId}:${intento}:${crypto.randomUUID()}`,
        verificar: () => Promise.resolve(),
      },
      {
        archivo,
        proveedor: "anthropic",
        paso: "taller",
        estimadoUsd: ESTIMADO_COMBINAR_USD,
        llamar: async () => {
          const r = await escribirOpcionesTaller({
            cliente: deps.claude,
            pedido: { temas, candidatas, yaPropuestas, contexto, cantidad: OPCIONES_POR_RONDA },
          })
          const costoUsd = costoClaude(r.uso, MODELO_POR_TAREA.escribirOpcionesTaller.modelo)
          return { datos: { propuestas: r.propuestas, costoUsd }, realUsd: costoUsd }
        },
        cobroDeFalla: (e) => {
          const c = cobroDeFalla(e)
          return c ? costoClaude(c.uso, c.modelo) : 0
        },
      },
    )
    if (pago.limite) return fallar(TEXTO_LIMITE)
    pagado = pago.datos
  }

  const revisadas = revisarOpciones(pagado.propuestas, {
    candidatas,
    pilares: pilaresParaElegir(contexto.pilares).map((p) => ({
      slug: p.slug,
      red: p.red === "instagram" || p.red === "linkedin" ? p.red : null,
    })),
  })
  const costoUsd = redondear(pagado.costoUsd)
  const guardado = await db.rpc("guardar_opciones_taller", {
    p_ronda: rondaId,
    p_intento: intento,
    p_opciones: opcionesAJson(revisadas),
    p_costo: costoUsd,
  })
  if (guardado.error) throw falloDeBase("No pude guardar las opciones", guardado.error)
  if (!guardado.data) return { resultado: "omitida" }
  const visibles = revisadas.filter((o) => o.visible).length
  return { resultado: "lista", visibles, rechazadas: revisadas.length - visibles, costoUsd }
}
