import { createHash } from "node:crypto"
import { z } from "zod"
import { asignarVoces, hablantesDistintos, type RolDeVoz } from "@/lib/dominio/biblioteca/voces"
import {
  type Contexto,
  falloDeBase,
  LIMITE,
  type Limite,
  pagadoAntes,
  pagar,
  redondear,
} from "@/lib/ingesta/gasto-material"
import type { Parte, Ubicacion } from "@/lib/ingesta/partes"
import { costoClaude, MAXIMO_AUTORES_PARA_VOCES, MODELO_POR_TAREA, proponerVoces } from "@/lib/proveedores/anthropic"

const ROLES = ["expositor", "moderador", "publico", "coni"] as const satisfies readonly RolDeVoz[]

/**
 * The reservation for the voice step (change 5b-2): Opus over the speakers' starts and introductions plus up to 300
 * authors, and a short answer per speaker. Over-estimates on purpose.
 */
export const ESTIMADO_VOCES_USD = redondear(
  costoClaude({ input_tokens: 20_000, output_tokens: 2_000 }, MODELO_POR_TAREA.proponerVoces.modelo),
)

/** Only a material with two or more speakers has voices; the others keep the material's author on every claim. */
export const tieneVoces = (partes: readonly Parte[]) => hablantesDistintos(partes).length >= 2

const Propuestas = z.object({
  huella: z.string(),
  voces: z.array(
    z.object({
      etiqueta: z.string(),
      rol: z.enum(ROLES),
      nombre: z.string().nullable(),
      frase: z.string().nullable(),
      fraseSegundo: z.number().nullable(),
      certeza: z.enum(["alta", "media", "baja"]),
      autorExistente: z.string().nullable(),
    }),
  ),
})

const VozGuardada = z.object({
  etiqueta: z.string(),
  voz_id: z.string(),
  // The generated type says string; a proposed voice and the audience have none.
  autor_id: z.string().nullable(),
  rol: z.enum(ROLES),
  estado: z.enum(["propuesta", "confirmada"]),
})

export interface VozDelMaterial {
  id: string
  /** Null while the voice waits for Coni, and always for the audience. */
  autorId: string | null
  rol: RolDeVoz
}

/** The material's voices by the transcription's speaker id. */
export type VocesDelMaterial = ReadonlyMap<string, VozDelMaterial>

type Db = Contexto["deps"]["db"]

async function contextoDeVoces(ctx: Contexto) {
  const { db } = ctx.deps
  const { material } = ctx
  const [coni, autor, fuente, autores] = await Promise.all([
    db.from("autores").select("id").eq("tipo", "coni").single(),
    db.from("autores").select("nombre").eq("id", material.autor_id).single(),
    material.fuente_id
      ? db.from("fuentes").select("nombre").eq("id", material.fuente_id).single()
      : Promise.resolve({ data: null, error: null }),
    db
      .from("autores")
      .select("id, nombre, alias")
      .is("borrar_desde", null)
      .order("creado_en", { ascending: false })
      .limit(MAXIMO_AUTORES_PARA_VOCES),
  ])
  if (coni.error) throw falloDeBase("No pude leer el autor de Coni", coni.error)
  if (autor.error) throw falloDeBase("No pude leer el autor del material", autor.error)
  if (fuente.error) throw falloDeBase("No pude leer el evento del material", fuente.error)
  if (autores.error) throw falloDeBase("No pude leer los autores", autores.error)
  return { coniId: coni.data.id, autor: autor.data.nombre, evento: fuente.data?.nombre ?? null, autores: autores.data }
}

/**
 * Step before the claims, for a material with two or more speakers: Claude proposes who speaks in each voice (one paid
 * request, kept in the store with a fingerprint of the transcription, the event and the upload author, so a retry
 * does not pay again), the sure ones are settled and every voice is written. Null when the material has no voices.
 */
export async function vocesDelMaterial(
  ctx: Contexto,
  partes: readonly Parte[],
): Promise<Limite | { limite: false; voces: VocesDelMaterial | null }> {
  if (!tieneVoces(partes)) return { limite: false, voces: null }
  const { deps, material } = ctx
  const datos = await contextoDeVoces(ctx)
  const modelo = MODELO_POR_TAREA.proponerVoces.modelo
  // The author list stays out of the fingerprint: this very step adds authors, and a retry must not pay again for it.
  const huella = createHash("sha256")
    .update([modelo, datos.evento ?? "", datos.autor, JSON.stringify(partes)].join("\0"))
    .digest("hex")
  const archivo = `materiales/${material.id}/voces.json`
  const previo = await pagadoAntes(ctx, archivo, Propuestas)
  let propuestas = previo?.huella === huella ? previo.voces : null
  if (!propuestas) {
    const pagado = await pagar(ctx, {
      archivo,
      proveedor: "anthropic",
      paso: "voces",
      estimadoUsd: ESTIMADO_VOCES_USD,
      llamar: async () => {
        const r = await proponerVoces({
          cliente: deps.claude,
          partes,
          evento: datos.evento,
          autorDelMaterial: datos.autor,
          autores: datos.autores,
        })
        if (r.avisos.length > 0) console.warn(`Voces del material ${material.id}: ${JSON.stringify(r.avisos)}`)
        return { datos: { huella, voces: r.voces }, realUsd: costoClaude(r.uso, modelo) }
      },
    })
    if (pagado.limite) return LIMITE
    propuestas = pagado.datos.voces
  }
  const asignadas = asignarVoces(propuestas, {
    coniId: datos.coniId,
    evento: datos.evento,
    ordenDeAparicion: hablantesDistintos(partes),
  })
  return { limite: false, voces: await guardarVoces(deps.db, material.id, asignadas) }
}

async function guardarVoces(
  db: Db,
  materialId: string,
  asignadas: ReturnType<typeof asignarVoces>,
): Promise<VocesDelMaterial> {
  const { data, error } = await db.rpc("guardar_voces", {
    p_material: materialId,
    p_voces: asignadas.map((voz) => ({
      etiqueta: voz.etiqueta,
      rol: voz.rol,
      nombre_propuesto: voz.nombrePropuesto,
      frase: voz.frase,
      frase_segundo: voz.fraseSegundo,
      certeza: voz.certeza,
      estado: voz.estado,
      autor_id: voz.autor && "id" in voz.autor ? voz.autor.id : null,
      crear: voz.autor && "crear" in voz.autor ? voz.autor.crear : null,
    })),
  })
  if (error) throw falloDeBase("No pude guardar las voces del material", error)
  const filas = z.array(VozGuardada).parse(data)
  return new Map(
    filas.map((fila) => [
      fila.etiqueta,
      { id: fila.voz_id, autorId: fila.estado === "confirmada" ? fila.autor_id : null, rol: fila.rol },
    ]),
  )
}

/** The voice of a claim, from the speaker where its quote starts; null without voices or without a speaker. */
export function vozDeLaCita(ubicacion: Ubicacion, voces: VocesDelMaterial | null): VozDelMaterial | null {
  if (!voces || !("hablante" in ubicacion) || typeof ubicacion.hablante !== "string") return null
  return voces.get(ubicacion.hablante) ?? null
}

/** The audience never says a claim. */
export const esDelPublico = (ubicacion: Ubicacion, voces: VocesDelMaterial | null) =>
  vozDeLaCita(ubicacion, voces)?.rol === "publico"

/** Author and voice of a claim: its voice's author (null until Coni confirms it), else the material's author. */
export function autoriaDe(
  ubicacion: Ubicacion,
  voces: VocesDelMaterial | null,
  autorDelMaterial: string,
): { autor_id: string | null; voz_id: string | null } {
  const voz = vozDeLaCita(ubicacion, voces)
  return voz ? { autor_id: voz.autorId, voz_id: voz.id } : { autor_id: autorDelMaterial, voz_id: null }
}

export async function contarAfirmacionesDeVoces(db: Db, materialId: string): Promise<void> {
  const { error } = await db.rpc("contar_afirmaciones_de_voces", { p_material: materialId })
  if (error) throw falloDeBase("No pude contar las afirmaciones de las voces", error)
}
