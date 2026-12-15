import { createHash } from "node:crypto"
import { z } from "zod"
import {
  asignarVoces,
  hablantesDistintos,
  type OrigenDelNombre,
  origenDelNombre,
  primerosSegundos,
  type RolDeVoz,
  type VozAsignada,
} from "@/lib/dominio/biblioteca/voces"
import {
  type Contexto,
  falloDeBase,
  LIMITE,
  type Limite,
  pagadoAntes,
  pagar,
  redondear,
} from "@/lib/ingesta/gasto-material"
import type { Parte, PistaDeHablante, Ubicacion } from "@/lib/ingesta/partes"
import { costoClaude, MAXIMO_AUTORES_PARA_VOCES, MODELO_POR_TAREA, proponerVoces } from "@/lib/proveedores/anthropic"

const ROLES = ["expositor", "moderador", "publico", "coni"] as const satisfies readonly RolDeVoz[]

/**
 * Worst-case tokens of the voice request (change 5b-2), from the provider's caps: each speaker sends up to 1500
 * characters of its start and 10 introductions of 400 (5500 characters, about 2000 tokens at a pessimistic 3 characters
 * per token); each author sends its id, name and aliases (about 50 tokens); the instructions and the event are fixed.
 */
const TOKENS_FIJOS = 2_000
const TOKENS_POR_HABLANTE = 2_000
const TOKENS_POR_AUTOR = 50
const TOKENS_DE_RESPUESTA_POR_HABLANTE = 250

/**
 * The reservation for the voice step: grows with the speakers and the authors sent (capped like the request). Before
 * processing, the estimate takes the full author cap, so the reservation never exceeds what Coni was shown.
 */
export function estimarVoces(hablantes: number, autores: number = MAXIMO_AUTORES_PARA_VOCES): number {
  const enviados = Math.min(autores, MAXIMO_AUTORES_PARA_VOCES)
  return redondear(
    costoClaude(
      {
        input_tokens: TOKENS_FIJOS + hablantes * TOKENS_POR_HABLANTE + enviados * TOKENS_POR_AUTOR,
        output_tokens: hablantes * TOKENS_DE_RESPUESTA_POR_HABLANTE,
      },
      MODELO_POR_TAREA.proponerVoces.modelo,
    ),
  )
}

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
  de_coni: z.boolean(),
})

export interface VozDelMaterial {
  id: string
  /** Null while the voice waits for Coni, and always for the audience. */
  autorId: string | null
  rol: RolDeVoz
  /** Coni confirmed it (confirmar_voz): its claims are kept even as the audience, without author. */
  deConi: boolean
}

/** The material's voices by the transcription's speaker id. */
export type VocesDelMaterial = ReadonlyMap<string, VozDelMaterial>

/** A voice Claude proposed and the rules settled, before guardar_voces writes it (change 5e keeps it in the store). */
export type VozPropuesta = VozAsignada & { origenDelNombre: OrigenDelNombre | null; primerSegundo: number | null }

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
 * The paid half of the voice step: Claude's proposal (kept in the store with its fingerprint, so a retry does not pay
 * again) settled by the rules. Writes nothing in the base. Null when the material has fewer than two speakers.
 */
export async function proponerVocesDelMaterial(
  ctx: Contexto,
  partes: readonly Parte[],
  pistas: readonly PistaDeHablante[] = [],
  /** Issue #166: title, channel and description of a YouTube video. */
  descripcion: string | null = null,
): Promise<Limite | { limite: false; voces: VozPropuesta[] | null }> {
  if (!tieneVoces(partes)) return { limite: false, voces: null }
  const { deps, material } = ctx
  const datos = await contextoDeVoces(ctx)
  const modelo = MODELO_POR_TAREA.proponerVoces.modelo
  // The author list stays out of the fingerprint: this very step adds authors, and a retry must not pay again for it.
  // Gemini's hints and the video description join the fingerprint only when there are some, so fingerprints stored
  // before 5c and #166 still match.
  const huella = createHash("sha256")
    .update(
      [
        modelo,
        datos.evento ?? "",
        datos.autor,
        JSON.stringify(partes),
        ...(pistas.length ? [JSON.stringify(pistas)] : []),
        ...(descripcion ? [descripcion] : []),
      ].join("\0"),
    )
    .digest("hex")
  const archivo = `materiales/${material.id}/voces.json`
  const previo = await pagadoAntes(ctx, archivo, Propuestas)
  let propuestas = previo?.huella === huella ? previo.voces : null
  if (!propuestas) {
    const pagado = await pagar(ctx, {
      archivo,
      proveedor: "anthropic",
      paso: "voces",
      estimadoUsd: estimarVoces(hablantesDistintos(partes).length, datos.autores.length),
      llamar: async () => {
        const r = await proponerVoces({
          cliente: deps.claude,
          partes,
          evento: datos.evento,
          autorDelMaterial: datos.autor,
          autores: datos.autores,
          pistas,
          descripcion,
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
  const primeros = primerosSegundos(partes)
  const conOrigen = asignadas.map((voz) => ({
    ...voz,
    origenDelNombre: origenDelNombre(voz, pistas, descripcion),
    primerSegundo: primeros.get(voz.etiqueta) ?? null,
  }))
  return { limite: false, voces: conOrigen }
}

/**
 * Step before the claims, for a material with two or more speakers: Claude proposes who speaks in each voice (one paid
 * request, kept in the store with a fingerprint of the transcription, the event and the upload author, so a retry
 * does not pay again), the sure ones are settled and every voice is written. Null when the material has no voices.
 */
export async function vocesDelMaterial(
  ctx: Contexto,
  partes: readonly Parte[],
  /** Change 5c: names and hints Gemini gave each speaker. */
  pistas: readonly PistaDeHablante[] = [],
  /** Issue #166: title, channel and description of a YouTube video. */
  descripcion: string | null = null,
): Promise<Limite | { limite: false; voces: VocesDelMaterial | null }> {
  const { deps, material } = ctx
  if (!tieneVoces(partes)) {
    // A reprocess that hears one speaker now: the old voices go, and every claim takes the material's author.
    const { error } = await deps.db.from("voces").delete().eq("material_id", material.id)
    if (error) throw falloDeBase("No pude borrar las voces anteriores del material", error)
    return { limite: false, voces: null }
  }
  const propuestas = await proponerVocesDelMaterial(ctx, partes, pistas, descripcion)
  if (propuestas.limite) return LIMITE
  return { limite: false, voces: propuestas.voces && (await guardarVoces(deps.db, material.id, propuestas.voces)) }
}

export async function guardarVoces(
  db: Db,
  materialId: string,
  asignadas: readonly VozPropuesta[],
  /** Change 5e's variant also records the authors it creates, so its revert deletes only those. */
  funcion: "guardar_voces" | "guardar_voces_de_atribucion" = "guardar_voces",
): Promise<VocesDelMaterial> {
  const { data, error } = await db.rpc(funcion, {
    p_material: materialId,
    p_voces: asignadas.map((voz) => ({
      etiqueta: voz.etiqueta,
      rol: voz.rol,
      nombre_propuesto: voz.nombrePropuesto,
      nombre_de_claude: voz.nombreDeClaude,
      frase: voz.frase,
      frase_segundo: voz.fraseSegundo,
      certeza: voz.certeza,
      estado: voz.estado,
      autor_id: voz.autor && "id" in voz.autor ? voz.autor.id : null,
      crear: voz.autor && "crear" in voz.autor ? voz.autor.crear : null,
      origen_del_nombre: voz.origenDelNombre,
      primer_segundo: voz.primerSegundo,
    })),
  })
  if (error) throw falloDeBase("No pude guardar las voces del material", error)
  const filas = z.array(VozGuardada).parse(data)
  return new Map(
    filas.map((fila) => [
      fila.etiqueta,
      {
        id: fila.voz_id,
        autorId: fila.estado === "confirmada" ? fila.autor_id : null,
        rol: fila.rol,
        deConi: fila.de_coni,
      },
    ]),
  )
}

/** The voice of a claim, from the speaker where its quote starts; null without voices or without a speaker. */
export function vozDeLaCita(ubicacion: Ubicacion, voces: VocesDelMaterial | null): VozDelMaterial | null {
  if (!voces || !("hablante" in ubicacion) || typeof ubicacion.hablante !== "string") return null
  return voces.get(ubicacion.hablante) ?? null
}

/**
 * A claim of a voice Claude marked as the audience is not kept (nor embedded). One Coni marked herself stays, without
 * author, so it comes back if she names a person for the voice.
 */
export function esDelPublico(ubicacion: Ubicacion, voces: VocesDelMaterial | null): boolean {
  const voz = vozDeLaCita(ubicacion, voces)
  return voz !== null && voz.rol === "publico" && !voz.deConi
}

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
