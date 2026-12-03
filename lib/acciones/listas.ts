import type { SupabaseClient } from "@supabase/supabase-js"
import { z } from "zod"
import { leerLista } from "@/lib/datos/listas"
import { RECHAZOS_DE_ETIQUETA } from "@/lib/dominio/biblioteca/etiquetas-de-afirmacion"
import { Falla } from "@/lib/dominio/falla"
import {
  ACTIVACIONES,
  aplicarOperacion,
  type Cambio,
  CLAVES_DE_LISTA,
  type ListaEditable,
  listaDeClave,
  RECHAZOS_DE_LISTA,
  TEXTOS_DE_LISTAS,
} from "@/lib/dominio/listas"
import type { ValorGuardado } from "@/lib/dominio/vocabulario"
import type { Database, Json } from "@/lib/supabase/database.types"
import { exigirConi } from "./biblioteca"
import { aResultado, ERROR_SOLO_CONI, type Resultado } from "./resultado"

type Db = SupabaseClient<Database>

const CLAVE = z.enum(CLAVES_DE_LISTA)
const VALOR = z.string().min(1).max(120)
const CAMPOS = {
  etiqueta: z.string().max(120),
  descripcion: z.string().max(500),
  grupo: z.enum(["problema", "puente", "solucion", "respaldo"]).optional(),
  activacion: z.enum(ACTIVACIONES).optional(),
}
const MARCAS = z.array(z.uuid()).min(1).max(200)

export const OperacionDeLista = z.discriminatedUnion("accion", [
  z.object({ accion: z.literal("agrega"), ...CAMPOS, marcas: MARCAS.optional() }),
  z.object({ accion: z.literal("edita"), valor: VALOR, ...CAMPOS }),
  z.object({ accion: z.literal("retira"), valor: VALOR }),
  z.object({ accion: z.literal("fusiona"), valor: VALOR, destino: VALOR }),
])
const REVISION = z.number().int().min(0)
export const CambioDeLista = z.object({
  clave: CLAVE,
  operacion: OperacionDeLista,
  /** The revision of the draft on the screen she edited (0 with none): a stale tab is refused, never merged. */
  revision: REVISION.optional(),
})
export const DescarteDeLista = z.object({
  clave: CLAVE,
  /** The revision of the draft in the banner she read: she never discards changes she did not see. */
  revision: REVISION.min(1).optional(),
})
export const PublicacionDeLista = z.object({
  clave: CLAVE,
  motivo: z.string().max(500),
  /** The revision of the draft in the banner she read: she never publishes changes she did not see. */
  revision: REVISION.min(1).optional(),
})
export const VueltaDeLista = z.object({ clave: CLAVE, versionId: z.number().int().positive() })
export const AsignacionDeOtros = z.object({ marcas: MARCAS, valor: VALOR })
export const ConfirmacionDeOtros = z.object({ marcas: MARCAS })

const SESION = ["solo_coni_publica", "solo_coni_corrige", "solo_coni_o_wav"]

/** A database refusal in her words (6d's or 6c-1's, which `asignar_otro` reuses), or the error for WAV's log. */
export function rechazoDeLista(que: string, error: { message: string }): Error {
  if (SESION.includes(error.message)) return new Falla(ERROR_SOLO_CONI)
  // Own keys only: a message such as `toString` must not read the prototype.
  const texto = Object.hasOwn(RECHAZOS_DE_LISTA, error.message)
    ? RECHAZOS_DE_LISTA[error.message]
    : Object.hasOwn(RECHAZOS_DE_ETIQUETA, error.message)
      ? RECHAZOS_DE_ETIQUETA[error.message]
      : undefined
  return texto ? new Falla(texto) : new Error(`${que}: ${error.message}`, { cause: error })
}

function exigirLista(clave: string): ListaEditable {
  const lista = listaDeClave(clave)
  if (!lista) throw new Error(`Lista desconocida: ${clave}`)
  return lista
}

// The stored shape, with no null and no false: an untouched value must be byte-equal in meaning to the vigente one,
// or lista_validar reads it as an edit without its operation.
const valorAJson = (v: ValorGuardado): Json => ({
  valor: v.valor,
  etiqueta: v.etiqueta,
  ...(v.descripcion != null && { descripcion: v.descripcion }),
  ...(v.grupo != null && { grupo: v.grupo }),
  ...(v.activacion != null && { activacion: v.activacion }),
  ...(v.retirado === true && { retirado: true }),
})

const cambioAJson = (c: Cambio): Json => ({
  accion: c.accion,
  valor: c.valor,
  destino: c.destino,
  ...(c.marcas ? { marcas: c.marcas } : {}),
})

/** Every action on a list's values: applied to the draft (created from the vigente version on the first one). */
export function cambiarLista(deps: { db: Db }, c: z.output<typeof CambioDeLista>): Promise<Resultado> {
  return aResultado("cambiarLista", async () => {
    await exigirConi(deps.db)
    const lista = exigirLista(c.clave)
    const leida = await leerLista(deps.db, lista)
    const revision = leida.borrador?.revision ?? 0
    if (c.revision !== undefined && c.revision !== revision) throw new Falla(RECHAZOS_DE_LISTA.borrador_cambiado)
    const actual = leida.borrador
      ? { valores: leida.borrador.valores, cambios: leida.borrador.cambios }
      : { valores: leida.vigente.valores, cambios: [] }
    const nueva = aplicarOperacion(
      { lista: lista.lista, vigente: leida.vigente.valores, actual, ocupadas: new Set(leida.ocupadas) },
      c.operacion,
    )
    // An edit that leaves the value as it is changes nothing: no save, so no new revision for the other tabs.
    if (nueva === actual) return {}
    const { error } = await deps.db.rpc("guardar_borrador_de_lista", {
      p_lista: lista.lista,
      p_red: lista.red,
      p_valores: nueva.valores.map(valorAJson),
      p_cambios: nueva.cambios.map(cambioAJson),
      p_motivo: leida.borrador?.motivo ?? "",
      // What the edit was built on: the database refuses it when another save changed the draft since.
      p_revision: revision,
    })
    if (error) throw rechazoDeLista(`No pude guardar el borrador de ${lista.clave}`, error)
    return {}
  })
}

export function descartarBorrador(deps: { db: Db }, d: z.output<typeof DescarteDeLista>): Promise<Resultado> {
  return aResultado("descartarBorrador", async () => {
    await exigirConi(deps.db)
    const lista = exigirLista(d.clave)
    const { error } = await deps.db.rpc("descartar_borrador_de_lista", {
      p_lista: lista.lista,
      p_red: lista.red,
      // The draft the banner showed: the database refuses it, under the list's lock, if a save changed it since.
      ...(d.revision !== undefined && { p_revision: d.revision }),
    })
    if (error) throw rechazoDeLista(`No pude descartar el borrador de ${lista.clave}`, error)
    return {}
  })
}

const Movidas = z.array(z.object({ movidas: z.number() }))

export function publicarLista(
  deps: { db: Db },
  p: z.output<typeof PublicacionDeLista>,
): Promise<Resultado<{ movidas: number }>> {
  return aResultado("publicarLista", async () => {
    await exigirConi(deps.db)
    const lista = exigirLista(p.clave)
    const motivo = p.motivo.trim()
    if (motivo === "") throw new Falla(TEXTOS_DE_LISTAS.faltaMotivo)
    const { data, error } = await deps.db.rpc("publicar_lista", {
      p_lista: lista.lista,
      p_red: lista.red,
      p_motivo: motivo,
      // The draft the banner showed: the database refuses it, under its lock, if a save changed it since.
      ...(p.revision !== undefined && { p_revision: p.revision }),
    })
    if (error) throw rechazoDeLista(`No pude publicar la lista ${lista.clave}`, error)
    return { movidas: Movidas.parse(data).reduce((total, m) => total + m.movidas, 0) }
  })
}

export function volverAVersion(deps: { db: Db }, v: z.output<typeof VueltaDeLista>): Promise<Resultado> {
  return aResultado("volverAVersion", async () => {
    await exigirConi(deps.db)
    const lista = exigirLista(v.clave)
    // The function checks the version is `anterior`; this checks it is one of this list.
    const leida = await leerLista(deps.db, lista)
    if (!leida.anteriores.some((a) => a.id === v.versionId)) throw new Falla(TEXTOS_DE_LISTAS.versionNoDisponible)
    const { error } = await deps.db.rpc("volver_a_version", { p_version_id: v.versionId })
    if (error) throw rechazoDeLista(`No pude volver a la versión ${v.versionId}`, error)
    return {}
  })
}

export function asignarOtros(
  deps: { db: Db },
  a: z.output<typeof AsignacionDeOtros>,
): Promise<Resultado<{ movidas: number }>> {
  return aResultado("asignarOtros", async () => {
    await exigirConi(deps.db)
    const { data, error } = await deps.db.rpc("asignar_otro", { p_marcas: a.marcas, p_valor: a.valor })
    if (error) throw rechazoDeLista("No pude asignar las etiquetas de Otro", error)
    return { movidas: z.number().parse(data) }
  })
}

export function confirmarOtros(
  deps: { db: Db },
  c: z.output<typeof ConfirmacionDeOtros>,
): Promise<Resultado<{ confirmadas: number }>> {
  return aResultado("confirmarOtros", async () => {
    await exigirConi(deps.db)
    const { data, error } = await deps.db.rpc("confirmar_otros", { p_marcas: c.marcas })
    if (error) throw rechazoDeLista("No pude confirmar las etiquetas de Otro", error)
    return { confirmadas: z.number().parse(data) }
  })
}
