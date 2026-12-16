import type { SupabaseClient } from "@supabase/supabase-js"
import { z } from "zod"
import { type AfirmacionLeida, CAMPOS } from "@/lib/dominio/biblioteca/etiquetas-de-afirmacion"
import {
  type ItemDeLote,
  MOTIVOS_DE_DUDA,
  pendientesDeLote,
  type TarjetaDeEtiqueta,
  tarjetaDeItem,
  type VozDeLaSemana,
  vozDeLaSemana,
} from "@/lib/dominio/biblioteca/lote-de-etiquetas"
import type { Database } from "@/lib/supabase/database.types"
import { leerAfirmacion } from "./afirmaciones"
import { leerVocesConMaterial } from "./biblioteca"
import { leerCatalogoDeEtiquetas } from "./vocabulario"

type Db = SupabaseClient<Database>

// Checked once here: the generated types say text where the table's checks say a closed set.
const FilaDeLote = z.object({
  posicion: z.number().int(),
  afirmacion_id: z.string(),
  campo: z.enum(CAMPOS),
  red: z.enum(["linkedin", "instagram", "todas"]),
  marca_id: z.string().nullable(),
  motivo: z.enum(MOTIVOS_DE_DUDA),
  hecha: z.boolean(),
})

/** The week's batch (spec 6c-2), in order. Coni's first read of the week builds it. */
export async function leerLoteDeLaSemana(db: Db): Promise<ItemDeLote[]> {
  const { data, error } = await db.rpc("lote_de_la_semana")
  if (error) throw new Error(`No pude leer el lote de etiquetas de la semana: ${error.message}`, { cause: error })
  return z
    .array(FilaDeLote)
    .parse(data)
    .map((fila) => ({
      posicion: fila.posicion,
      afirmacionId: fila.afirmacion_id,
      campo: fila.campo,
      red: fila.red,
      marcaId: fila.marca_id,
      motivo: fila.motivo,
      hecha: fila.hecha,
    }))
}

const FilaDeVozDelLote = z.object({ posicion: z.number().int(), voz_id: z.string(), hecha: z.boolean() })

/**
 * The week's voices (spec 5d-3), in order. `voces_de_la_semana` never builds the batch: call this only after
 * `leerLoteDeLaSemana` answered, which builds it on the week's first read.
 */
export async function leerVocesDeLaSemana(db: Db): Promise<VozDeLaSemana[]> {
  const { data, error } = await db.rpc("voces_de_la_semana")
  if (error) throw new Error(`No pude leer las voces de la semana: ${error.message}`, { cause: error })
  const filas = z.array(FilaDeVozDelLote).parse(data)
  if (filas.length === 0) return []
  const voces = await leerVocesConMaterial(
    db,
    filas.map((fila) => fila.voz_id),
  )
  return filas.flatMap((fila) => {
    const leida = voces.get(fila.voz_id)
    return leida ? [vozDeLaSemana(fila, leida)] : []
  })
}

/** Inicio opens even when this read fails (as the merges line): the failure is logged and counts 0. */
export async function contarParaRevisarEnInicio(db: Db): Promise<number> {
  try {
    const { tarjetas, voces } = await leerTarjetas(db)
    return pendientesDeLote(tarjetas, voces)
  } catch (error) {
    console.error("No pude contar lo que hay para revisar para Inicio", error)
    return 0
  }
}

export type RevisionDeEtiquetas =
  | { estado: "lista"; items: ItemDeLote[]; tarjetas: TarjetaDeEtiqueta[]; voces: VozDeLaSemana[] }
  | { estado: "error" }

/** The batch with one card per item; a failure is logged and the page says it in her words. */
export async function leerRevisionDeEtiquetas(db: Db): Promise<RevisionDeEtiquetas> {
  try {
    return { estado: "lista", ...(await leerTarjetas(db)) }
  } catch (error) {
    console.error("No pude cargar las etiquetas para revisar", error)
    return { estado: "error" }
  }
}

async function leerTarjetas(
  db: Db,
): Promise<{ items: ItemDeLote[]; tarjetas: TarjetaDeEtiqueta[]; voces: VozDeLaSemana[] }> {
  // In sequence, never in one Promise.all: the tags' read builds the week's batch, voices included.
  const items = await leerLoteDeLaSemana(db)
  const voces = await leerVocesDeLaSemana(db)
  if (items.length === 0) return { items, tarjetas: [], voces }
  const ids = [...new Set(items.map((item) => item.afirmacionId))]
  const [afirmaciones, catalogo] = await Promise.all([
    Promise.all(ids.map((id) => leerAfirmacion(db, id))),
    leerCatalogoDeEtiquetas(db),
  ])
  const porId = new Map<string, AfirmacionLeida>(
    afirmaciones.flatMap((afirmacion) => (afirmacion ? [[afirmacion.id, afirmacion] as const] : [])),
  )
  const tarjetas = items.flatMap((item) => {
    const tarjeta = tarjetaDeItem(item, porId.get(item.afirmacionId) ?? null, catalogo)
    return tarjeta ? [tarjeta] : []
  })
  return { items, tarjetas, voces }
}
