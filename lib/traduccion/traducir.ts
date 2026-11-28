import { randomUUID } from "node:crypto"
import type Anthropic from "@anthropic-ai/sdk"
import type { SupabaseClient } from "@supabase/supabase-js"
import { z } from "zod"
import { FallaDeConfiguracion } from "@/lib/dominio/falla"
import type { Vocabulario } from "@/lib/dominio/vocabulario"
import { GanchoGuardado, huellaDe, MarcaGuardada } from "@/lib/ingesta/afirmar"
import { exigirMaterial, falloDeBase, pagadoAntesEn, pagarPaso, redondear } from "@/lib/ingesta/gasto-material"
import type { Almacen } from "@/lib/proveedores/almacen"
import {
  costoClaude,
  guiaDeTraduccion,
  MODELO_POR_TAREA,
  traducirEtiquetas,
  versionDeExtraccion,
} from "@/lib/proveedores/anthropic"
import type { Database } from "@/lib/supabase/database.types"
import { type AfirmacionAntigua, type Pedido, type Resolucion, resolverRespuestas } from "./pedidos"

type Db = SupabaseClient<Database>
type FilaAntigua = Pick<
  Database["public"]["Tables"]["afirmaciones"]["Row"],
  "id" | "material_id" | "texto" | "cita" | "publico" | "dolor" | "emocion" | "gancho"
>

/** What the translation tasks need: a `service_role` client, the store, Claude and the clock. */
export interface DepsTraduccion {
  db: Db
  almacen: Almacen
  claude: Anthropic
  ahora: () => string
}

const PAGINA = 200
const IDS_POR_CONSULTA = 100

/** The reservation for one request: about 9k tokens in (cached guide plus 20 claims) and 12k out. Over-estimates on purpose. */
export const ESTIMADO_POR_PEDIDO_USD = redondear(
  costoClaude({ input_tokens: 9_000, output_tokens: 12_000 }, MODELO_POR_TAREA.extraerAfirmaciones.modelo),
)

// `realUsd` is kept so a later run can price the rest from a request it reused.
const Traducido = z.object({
  huella: z.string(),
  realUsd: z.number(),
  respuestas: z.array(
    z.object({ id: z.string(), marcas: z.array(MarcaGuardada), ganchoDetalle: GanchoGuardado.nullable() }),
  ),
})

export const archivoDePedido = (p: Pedido) =>
  `materiales/${p.materialId}/traduccion/${String(p.numero).padStart(3, "0")}.json`

async function materialesVisibles(db: Db, ids: readonly string[]): Promise<Set<string>> {
  const visibles = new Set<string>()
  for (let desde = 0; desde < ids.length; desde += IDS_POR_CONSULTA) {
    const { data, error } = await db
      .from("materiales")
      .select("id")
      .in("id", ids.slice(desde, desde + IDS_POR_CONSULTA))
      .is("borrar_desde", null)
    if (error) throw falloDeBase("No pude leer los materiales de las afirmaciones antiguas", error)
    for (const m of data) visibles.add(m.id)
  }
  return visibles
}

/** Every old claim of a material not marked for deletion, ordered by material, chunk and id (the request order). */
export async function leerAfirmacionesAntiguas(db: Db): Promise<AfirmacionAntigua[]> {
  const filas: FilaAntigua[] = []
  for (let desde = 0; ; desde += PAGINA) {
    const { data, error } = await db
      .from("afirmaciones")
      .select("id, material_id, texto, cita, publico, dolor, emocion, gancho")
      .eq("etiquetas_antiguas", true)
      .order("material_id")
      .order("tramo")
      .order("id")
      .range(desde, desde + PAGINA - 1)
    if (error) throw falloDeBase("No pude leer las afirmaciones antiguas", error)
    filas.push(...data)
    if (data.length < PAGINA) break
  }
  const visibles = await materialesVisibles(db, [...new Set(filas.map((f) => f.material_id))])
  return filas
    .filter((f) => visibles.has(f.material_id))
    .map((f) => ({
      id: f.id,
      materialId: f.material_id,
      texto: f.texto,
      cita: f.cita,
      publico: f.publico,
      dolor: f.dolor,
      emocion: f.emocion,
      gancho: f.gancho,
    }))
}

export interface PedidoTraducido {
  resolucion: Resolucion
  /** Paid by this call: 0 when the checkpoint was reused. */
  costoUsd: number
  /** What the request cost when it was paid, now or before. */
  realUsd: number
}

/**
 * One paid request, kept in `materiales/<material_id>/traduccion/<nnn>.json` with a fingerprint of its claims, the
 * model, the extraction version and the translation guide, so a rerun pays only what is missing or changed. The month's
 * limit fails the run. A material deleted meanwhile throws `MaterialBorrado` (from `exigirMaterial`) before paying.
 */
export async function traducirPedido(
  deps: DepsTraduccion,
  pedido: Pedido,
  vocabulario: Vocabulario,
): Promise<PedidoTraducido> {
  const modelo = MODELO_POR_TAREA.extraerAfirmaciones.modelo
  const huella = huellaDe(
    modelo,
    versionDeExtraccion(vocabulario),
    guiaDeTraduccion(vocabulario),
    ...pedido.afirmaciones.map((a) => JSON.stringify([a.id, a.texto, a.cita, a.publico, a.dolor, a.emocion, a.gancho])),
  )
  const archivo = archivoDePedido(pedido)
  const previo = await pagadoAntesEn(deps, archivo, Traducido)
  if (previo && previo.huella === huella) {
    return { resolucion: resolverRespuestas(pedido, previo.respuestas), costoUsd: 0, realUsd: previo.realUsd }
  }
  const pagado = await pagarPaso(
    {
      db: deps.db,
      almacen: deps.almacen,
      ahora: deps.ahora,
      clave: () => `traduccion:${pedido.materialId}:${randomUUID()}`,
      verificar: () => exigirMaterial(deps.db, pedido.materialId),
    },
    {
      archivo,
      proveedor: "anthropic",
      paso: "traduccion",
      estimadoUsd: ESTIMADO_POR_PEDIDO_USD,
      llamar: async () => {
        const r = await traducirEtiquetas({ cliente: deps.claude, afirmaciones: pedido.afirmaciones, vocabulario })
        if (r.valoresFueraDeLista.length > 0) {
          console.warn(
            `Marcas fuera de la lista guardadas como otro u otra en ${archivo}: ${JSON.stringify(r.valoresFueraDeLista)}`,
          )
        }
        const realUsd = redondear(costoClaude(r.uso, modelo))
        return { datos: { huella, realUsd, respuestas: r.respuestas }, realUsd }
      },
    },
  )
  if (pagado.limite) {
    throw new FallaDeConfiguracion(
      "El límite de gasto del mes no deja traducir las etiquetas: súbelo en Ajustes › Presupuesto o espera al mes que viene.",
    )
  }
  const resolucion = resolverRespuestas(pedido, pagado.datos.respuestas)
  if (resolucion.faltantes.length > 0 || resolucion.repetidas.length > 0) {
    console.warn(
      `Afirmaciones que quedan antiguas en ${archivo}: faltantes ${JSON.stringify(resolucion.faltantes)}, repetidas ${JSON.stringify(resolucion.repetidas)}`,
    )
  }
  if (resolucion.marcasVacias > 0) {
    console.warn(`Marcas de dato o caso sin valor ni frase descartadas en ${archivo}: ${resolucion.marcasVacias}`)
  }
  return { resolucion, costoUsd: pagado.datos.realUsd, realUsd: pagado.datos.realUsd }
}
