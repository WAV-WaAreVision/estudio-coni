import { z } from "zod"
import {
  enLotes,
  type IdeaDeDebate,
  type ParDeDebate,
  UMBRAL_DE_DEBATE,
  type VeredictoDePar,
} from "@/lib/dominio/debates"
import { type ContextoDePago, falloDeBase, pagarPaso } from "@/lib/ingesta/gasto-material"
import type { DepsTemas } from "@/lib/ingesta/temas"
import {
  cobroDeFalla,
  costoClaude,
  costoDeFallaDeClaude,
  type LoteParaRevisar,
  MODELO_POR_TAREA,
  modeloQueCobra,
  pedidoDeDebates,
  quizaCobrada,
  RechazoDeClaude,
  RespuestaCortada,
  revisarParesDeDebate,
  VERSION_DE_DEBATES,
} from "@/lib/proveedores/anthropic"

/** The database (as `service_role`), the store, the clock and Claude: what the topic jobs already carry. */
export type DepsDebates = DepsTemas

const IDS_POR_CONSULTA = 100

export interface LoteDeDebates extends LoteParaRevisar {
  pares: ParDeDebate[]
  estimadoUsd: number
}

export interface ResultadoDeRevision {
  lotes: number
  /** Pairs Claude answered. */
  revisados: number
  guardados: number
  /** Answered, but one of the two ideas changed or disappeared meanwhile: not saved. */
  omitidos: number
  /** Sent in a batch that was answered, and left out of the answer: they stay pending. */
  sinRespuesta: number
  /** Batches Claude declined, cut or answered unreadably: billed, logged, and their pairs stay pending. */
  lotesFallidos: number
  costoUsd: number
  /** The month's hard limit stopped the run. */
  limite: boolean
  /** The run's own cap stopped it. */
  tope: boolean
}

export const SIN_REVISION: ResultadoDeRevision = {
  lotes: 0,
  revisados: 0,
  guardados: 0,
  omitidos: 0,
  sinRespuesta: 0,
  lotesFallidos: 0,
  costoUsd: 0,
  limite: false,
  tope: false,
}

const Pendientes = z.array(z.object({ a: z.string(), b: z.string(), similitud: z.number(), mismo_tema: z.boolean() }))
const Guardado = z.object({ guardados: z.number(), omitidos: z.number() })

/**
 * What a batch may cost. Input: a token for every 3 characters sent, plus 1,500 for the guide and the schema. Output:
 * 150 tokens a pair (a reason of 400 characters is about 130) plus 200.
 */
export function estimarLote(lote: LoteParaRevisar): number {
  return costoClaude(
    {
      input_tokens: Math.ceil(pedidoDeDebates(lote).length / 3) + 1500,
      output_tokens: lote.pares.length * 150 + 200,
    },
    MODELO_POR_TAREA.revisarParesDeDebate.modelo,
  )
}

/** The pairs still to review, closest first. Null means all of them. */
export async function leerPendientes(db: DepsDebates["db"], limite: number | null): Promise<ParDeDebate[]> {
  const { data, error } = await db.rpc("pares_para_debate", {
    p_umbral: UMBRAL_DE_DEBATE,
    ...(limite === null ? {} : { p_limite: limite }),
  })
  if (error) throw falloDeBase("No pude leer los pares por revisar", error)
  return Pendientes.parse(data).map(({ a, b, similitud, mismo_tema }) => ({ a, b, similitud, mismoTema: mismo_tema }))
}

async function leerIdeas(db: DepsDebates["db"], ids: readonly string[]): Promise<Map<string, IdeaDeDebate>> {
  const ideas = new Map<string, IdeaDeDebate>()
  for (let i = 0; i < ids.length; i += IDS_POR_CONSULTA) {
    const { data, error } = await db
      .from("afirmaciones")
      .select("id, texto, postura, autores ( nombre )")
      .in("id", ids.slice(i, i + IDS_POR_CONSULTA))
    if (error) throw falloDeBase("No pude leer las ideas por comparar", error)
    for (const { id, texto, postura, autores } of data) {
      if (autores) ideas.set(id, { id, texto, postura, autor: autores.nombre })
    }
  }
  return ideas
}

/** The batches with their ideas and estimates. A pair whose idea is gone since the pairs were read is left out. */
export async function prepararLotes(db: DepsDebates["db"], pares: readonly ParDeDebate[]): Promise<LoteDeDebates[]> {
  const ideas = await leerIdeas(db, [...new Set(pares.flatMap((p) => [p.a, p.b]))])
  return enLotes(pares.filter((p) => ideas.has(p.a) && ideas.has(p.b))).map((suyos) => {
    const lote = {
      pares: suyos,
      ideas: [...new Set(suyos.flatMap((p) => [p.a, p.b]))].flatMap((id) => ideas.get(id) ?? []),
    }
    return { ...lote, estimadoUsd: estimarLote(lote) }
  })
}

async function guardar(
  db: DepsDebates["db"],
  lote: LoteDeDebates,
  veredictos: readonly VeredictoDePar[],
  modelo: string,
): Promise<z.infer<typeof Guardado>> {
  const leida = new Map(lote.ideas.map(({ id, texto, postura }) => [id, { id, texto, postura }]))
  const deEstePar = new Map(lote.pares.map((p) => [`${p.a}|${p.b}`, p]))
  const filas = veredictos.flatMap((v) => {
    const par = deEstePar.get(`${v.a}|${v.b}`)
    const a = leida.get(v.a)
    const b = leida.get(v.b)
    if (!par || !a || !b) return []
    return [
      {
        a,
        b,
        veredicto: v.veredicto,
        razon: v.razon,
        depende_de: v.dependeDe,
        seguro: v.seguro,
        similitud: par.similitud,
        mismo_tema: par.mismoTema,
        modelo,
        version_prompt: VERSION_DE_DEBATES,
      },
    ]
  })
  const { data, error } = await db.rpc("guardar_pares_de_debate", { p_pares: filas })
  if (error) throw falloDeBase("No pude guardar las comparaciones", error)
  return Guardado.parse(data)
}

/** A code for the log: an unreadable answer carries Claude's words in its cause, so the error itself never goes there. */
function codigoDeFalla(error: unknown): string {
  if (error instanceof RechazoDeClaude) return "rechazo"
  return error instanceof RespuestaCortada ? "cortada" : "ilegible"
}

/**
 * Pays and saves one batch after the other, so a run that dies keeps what it paid for. A batch Claude answered badly
 * (declined, cut, unreadable) is billed, logged by ids and left pending while the rest go on. Anything else (a provider
 * pause, the network, the database) stops the run by throwing. `topeUsd` counts what was really billed, failures
 * included, plus the next batch's estimate.
 */
export async function revisarLotes(
  deps: DepsDebates,
  lotes: readonly LoteDeDebates[],
  topeUsd: number | null,
): Promise<ResultadoDeRevision> {
  const resultado: ResultadoDeRevision = { ...SIN_REVISION, lotes: lotes.length }
  const contexto: ContextoDePago = {
    db: deps.db,
    almacen: deps.almacen,
    ahora: deps.ahora,
    clave: () => `debates:${crypto.randomUUID()}`,
    verificar: async () => {},
  }
  // The nightly client retries, and a retried call can be billed twice while only one is counted.
  const claude = deps.claude.withOptions({ maxRetries: 0 })
  for (const lote of lotes) {
    if (topeUsd !== null && resultado.costoUsd + lote.estimadoUsd > topeUsd) {
      resultado.tope = true
      break
    }
    try {
      const pagado = await pagarPaso(contexto, {
        proveedor: "anthropic",
        paso: "debates",
        estimadoUsd: lote.estimadoUsd,
        // A call that timed out may have been billed: it counts as its estimate.
        cobroDeFalla: (error) => (quizaCobrada(error) ? lote.estimadoUsd : costoDeFallaDeClaude(error)),
        llamar: async () => {
          const { veredictos, uso, modelo } = await revisarParesDeDebate({ cliente: claude, ...lote })
          const realUsd = costoClaude(uso, modeloQueCobra(modelo))
          return { datos: { veredictos, modelo, realUsd }, realUsd }
        },
      })
      if (pagado.limite) {
        resultado.limite = true
        break
      }
      const { veredictos, modelo, realUsd } = pagado.datos
      resultado.costoUsd += realUsd
      const { guardados, omitidos } = await guardar(deps.db, lote, veredictos, modelo)
      resultado.revisados += veredictos.length
      resultado.sinRespuesta += lote.pares.length - veredictos.length
      resultado.guardados += guardados
      resultado.omitidos += omitidos
    } catch (error) {
      if (cobroDeFalla(error) === null) throw error
      resultado.costoUsd += costoDeFallaDeClaude(error)
      resultado.lotesFallidos += 1
      console.error(
        `Un lote de debates quedó pendiente (${codigoDeFalla(error)}): ${lote.pares.map((p) => `${p.a}|${p.b}`).join(", ")}`,
      )
    }
  }
  return resultado
}
