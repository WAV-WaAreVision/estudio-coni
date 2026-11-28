import { leerVocabulario } from "@/lib/datos/vocabulario"
import type { Vocabulario } from "@/lib/dominio/vocabulario"
import { falloDeBase, MaterialBorrado, redondear } from "@/lib/ingesta/gasto-material"
import { estimarResto, filaDelInforme, type InformeDeTraduccion, totalesDe } from "./informe"
import {
  armarPedidos,
  elegirMuestra,
  muestraIncompleta,
  type Pedido,
  pedidosDeLaMuestra,
  pedidosPorMaterial,
  type Traduccion,
} from "./pedidos"
import { type DepsTraduccion, leerAfirmacionesAntiguas, type PedidoTraducido, traducirPedido } from "./traducir"

/** A material deleted during the run is not an error: its claims stay old and the run goes on. */
async function traducirSiSigue(
  deps: DepsTraduccion,
  pedido: Pedido,
  vocabulario: Vocabulario,
): Promise<PedidoTraducido | null> {
  try {
    return await traducirPedido(deps, pedido, vocabulario)
  } catch (error) {
    if (!(error instanceof MaterialBorrado)) throw error
    console.warn(`El material ${pedido.materialId} se borró durante la traducción: sus afirmaciones quedan antiguas.`)
    return null
  }
}

/**
 * `probar-traduccion`: a sample of ten old claims, the requests that hold them paid (or reused) and a report. Writes
 * nothing to marks, hooks or claims.
 */
export async function probarTraduccion(deps: DepsTraduccion): Promise<InformeDeTraduccion> {
  const vocabulario = await leerVocabulario(deps.db)
  const antiguas = await leerAfirmacionesAntiguas(deps.db)
  const pedidos = armarPedidos(antiguas)
  const muestra = elegirMuestra(pedidos)
  const enMuestra = new Set(muestra.map((a) => a.id))
  const traducidas = new Map<string, Traduccion>()
  const sinTraducir: string[] = []
  let costoUsd = 0
  let costoDeLoPagado = 0
  let pagadas = 0
  for (const pedido of pedidosDeLaMuestra(pedidos, muestra)) {
    const r = await traducirSiSigue(deps, pedido, vocabulario)
    if (!r) {
      sinTraducir.push(...pedido.afirmaciones.filter((a) => enMuestra.has(a.id)).map((a) => a.id))
      continue
    }
    costoUsd += r.costoUsd
    costoDeLoPagado += r.realUsd
    pagadas += pedido.afirmaciones.length
    for (const t of r.resolucion.traducciones) if (enMuestra.has(t.afirmacion.id)) traducidas.set(t.afirmacion.id, t)
    sinTraducir.push(...[...r.resolucion.faltantes, ...r.resolucion.repetidas].filter((id) => enMuestra.has(id)))
  }
  const enOrden = muestra.flatMap((a) => {
    const t = traducidas.get(a.id)
    return t ? [t] : []
  })
  return {
    afirmacionesAntiguas: antiguas.length,
    muestra: enOrden.map(filaDelInforme),
    muestraIncompleta: muestraIncompleta(muestra),
    sinTraducir,
    totales: totalesDe(enOrden, sinTraducir.length),
    costoUsd: redondear(costoUsd),
    estimadoRestoUsd: estimarResto(costoDeLoPagado, pagadas, antiguas.length - pagadas),
  }
}

export interface ResultadoDeAplicar {
  aplicadas: number
  /** No longer old when written, or their material was deleted during the run. */
  omitidas: number
  /** Claude skipped them or answered them twice: the next run asks again. */
  quedanAntiguas: number
  /** The base refused their translation as invalid (22023): they stay old and the run goes on. */
  rechazadas: number
  costoUsd: number
}

type Aplicada = "aplicada" | "omitida" | "rechazada"
const CUENTA = { aplicada: "aplicadas", omitida: "omitidas", rechazada: "rechazadas" } as const

async function aplicarUna(deps: DepsTraduccion, t: Traduccion): Promise<Aplicada> {
  const { data, error } = await deps.db.rpc("aplicar_traduccion", {
    p_afirmacion: t.afirmacion.id,
    p_marcas: t.marcas.map((m) => ({
      marca: m.marca,
      red: m.red,
      valor: m.valor,
      frase: m.frase,
      certeza: m.certeza,
      por_que: m.porQue,
    })),
    p_gancho: t.gancho
      ? {
          frase_exacta: t.gancho.fraseExacta,
          frase_sin_gancho: t.gancho.fraseSinGancho,
          tipo: t.gancho.tipo,
          certeza: t.gancho.certeza,
        }
      : null,
  })
  if (error?.code === "22023") {
    console.warn(
      `La base rechazó la traducción de la afirmación ${t.afirmacion.id} (${error.code} ${error.message}): queda antigua.`,
    )
    return "rechazada"
  }
  if (error) throw falloDeBase(`No pude aplicar la traducción de la afirmación ${t.afirmacion.id}`, error)
  return data === true ? "aplicada" : "omitida"
}

/**
 * `aplicar-traduccion`: every old claim translated (requests the test paid are reused) and written one claim at a time.
 * A material is written only once all its requests are paid, so a crashed run rebuilds the same requests and pays
 * only what is missing.
 */
export async function aplicarTraduccion(deps: DepsTraduccion): Promise<ResultadoDeAplicar> {
  const vocabulario = await leerVocabulario(deps.db)
  const pedidos = armarPedidos(await leerAfirmacionesAntiguas(deps.db))
  const resultado: ResultadoDeAplicar = { aplicadas: 0, omitidas: 0, quedanAntiguas: 0, rechazadas: 0, costoUsd: 0 }
  for (const delMaterial of pedidosPorMaterial(pedidos)) {
    const traducidos: PedidoTraducido[] = []
    for (const pedido of delMaterial) {
      const r = await traducirSiSigue(deps, pedido, vocabulario)
      if (!r) break
      traducidos.push(r)
    }
    if (traducidos.length < delMaterial.length) {
      resultado.omitidas += delMaterial.reduce((n, p) => n + p.afirmaciones.length, 0)
      continue
    }
    for (const r of traducidos) {
      resultado.costoUsd += r.costoUsd
      resultado.quedanAntiguas += r.resolucion.faltantes.length + r.resolucion.repetidas.length
      for (const t of r.resolucion.traducciones) {
        resultado[CUENTA[await aplicarUna(deps, t)]] += 1
      }
    }
  }
  return { ...resultado, costoUsd: redondear(resultado.costoUsd) }
}

/** `revertir-traduccion`: what was translated since `desde`, on claims Coni has not touched since. Pays nothing. */
export async function revertirTraduccion(
  deps: Pick<DepsTraduccion, "db">,
  entrada: { desde: string },
): Promise<{ revertidas: number; omitidas: number }> {
  const { data, error } = await deps.db.rpc("revertir_traduccion", { p_desde: entrada.desde })
  if (error) throw falloDeBase("No pude revertir la traducción de etiquetas", error)
  const [fila] = data
  if (!fila) throw new Error("revertir_traduccion no devolvió su resultado.")
  return { revertidas: fila.revertidas, omitidas: fila.omitidas }
}
