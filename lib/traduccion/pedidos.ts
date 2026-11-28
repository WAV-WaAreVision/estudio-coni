import type { MarcaNormalizada } from "@/lib/dominio/vocabulario"
import { fragmentoTalCual } from "@/lib/ingesta/texto-seguro"
import type { GanchoExtraido, RespuestaDeTraduccion } from "@/lib/proveedores/anthropic"

/** Change 7a: how many old claims one paid request carries. */
export const AFIRMACIONES_POR_PEDIDO = 20

/** A claim extracted before 6a, with the free text it already carries. */
export interface AfirmacionAntigua {
  id: string
  materialId: string
  texto: string
  cita: string
  publico: string | null
  dolor: string | null
  emocion: string | null
  gancho: string | null
}

/** One paid request: up to 20 old claims of one material. `numero` names its checkpoint file. */
export interface Pedido {
  materialId: string
  numero: number
  afirmaciones: AfirmacionAntigua[]
}

export interface Traduccion {
  afirmacion: AfirmacionAntigua
  marcas: MarcaNormalizada[]
  gancho: GanchoExtraido | null
}

export interface Resolucion {
  traducciones: Traduccion[]
  /** Claims Claude did not answer: they stay old. */
  faltantes: string[]
  /** Claims Claude answered more than once: they stay old. */
  repetidas: string[]
  /** dato or caso marks with a blank value and a blank phrase, dropped: the SQL refuses them (`falta_frase`). */
  marcasVacias: number
}

export const tieneGanchoAntiguo = (a: AfirmacionAntigua): a is AfirmacionAntigua & { gancho: string } =>
  a.gancho !== null && a.gancho.trim() !== ""

/** The claims come ordered by material, chunk and id; the requests keep that order, so a rerun builds the same ones. */
export function armarPedidos(afirmaciones: readonly AfirmacionAntigua[]): Pedido[] {
  const porMaterial = new Map<string, AfirmacionAntigua[]>()
  for (const a of afirmaciones) {
    const lista = porMaterial.get(a.materialId)
    if (lista) lista.push(a)
    else porMaterial.set(a.materialId, [a])
  }
  return [...porMaterial].flatMap(([materialId, lista]) =>
    Array.from({ length: Math.ceil(lista.length / AFIRMACIONES_POR_PEDIDO) }, (_, i) => ({
      materialId,
      numero: i + 1,
      afirmaciones: lista.slice(i * AFIRMACIONES_POR_PEDIDO, (i + 1) * AFIRMACIONES_POR_PEDIDO),
    })),
  )
}

/** The requests of each material together (they come grouped from `armarPedidos`). */
export function pedidosPorMaterial(pedidos: readonly Pedido[]): Pedido[][] {
  const grupos: Pedido[][] = []
  for (const p of pedidos) {
    const ultimo = grupos.at(-1)
    if (ultimo?.[0]?.materialId === p.materialId) ultimo.push(p)
    else grupos.push([p])
  }
  return grupos
}

/**
 * An old hook is what Coni already sees in the hooks library: it stays as the exact phrase and Claude only classifies
 * it. Without one, Claude's hook counts only if it is literally in the quote.
 */
function ganchoDe(a: AfirmacionAntigua, propuesto: GanchoExtraido | null): GanchoExtraido | null {
  if (!propuesto || propuesto.fraseSinGancho.trim() === "") return null
  if (tieneGanchoAntiguo(a)) return { ...propuesto, fraseExacta: a.gancho }
  const fraseExacta = fragmentoTalCual(a.cita, propuesto.fraseExacta)
  return fraseExacta === null ? null : { ...propuesto, fraseExacta }
}

const esVacia = (m: MarcaNormalizada) =>
  (m.marca === "dato" || m.marca === "caso") && m.valor.trim() === "" && (m.frase ?? "").trim() === ""

export function resolverRespuestas(pedido: Pedido, respuestas: readonly RespuestaDeTraduccion[]): Resolucion {
  const porId = new Map<string, RespuestaDeTraduccion[]>()
  for (const r of respuestas) {
    const lista = porId.get(r.id)
    if (lista) lista.push(r)
    else porId.set(r.id, [r])
  }
  const resolucion: Resolucion = { traducciones: [], faltantes: [], repetidas: [], marcasVacias: 0 }
  for (const afirmacion of pedido.afirmaciones) {
    const suyas = porId.get(afirmacion.id) ?? []
    const [unica] = suyas
    if (suyas.length > 1) resolucion.repetidas.push(afirmacion.id)
    else if (!unica) resolucion.faltantes.push(afirmacion.id)
    else {
      const marcas = unica.marcas.filter((m) => !esVacia(m))
      resolucion.marcasVacias += unica.marcas.length - marcas.length
      resolucion.traducciones.push({ afirmacion, marcas, gancho: ganchoDe(afirmacion, unica.ganchoDetalle) })
    }
  }
  return resolucion
}
