import { z } from "zod"
import { calzar, palabrasDe } from "@/lib/atribucion/calce"
import { decidir } from "@/lib/atribucion/decidir"
import {
  type LineaDeVoz,
  type Muestra,
  muestras,
  type NoSegura,
  noSeguras,
  resumenPorVoz,
} from "@/lib/atribucion/informe"
import { type Linea, subtitulosDe } from "@/lib/atribucion/subtitulos"
import { estimarTurnos, turnosDelMaterial } from "@/lib/atribucion/turnos"
import { idDeVideo } from "@/lib/dominio/biblioteca/youtube"
import { type Contexto, falloDeBase, guardarJson, leerJson, redondear } from "@/lib/ingesta/gasto-material"
import { Parte, PistaDeHablante } from "@/lib/ingesta/partes"
import type { DepsProcesar } from "@/lib/ingesta/procesar"
import {
  contarAfirmacionesDeVoces,
  estimarVoces,
  guardarVoces,
  proponerVocesDelMaterial,
  type VozPropuesta,
} from "@/lib/ingesta/voces"
import { type MarcasDeTurnos, RespuestaCortada } from "@/lib/proveedores/anthropic"

/** The 6 AI4MH Symposium 2026 materials in prod (2026-10-08). Staging passes its own ids. */
export const MATERIALES_DEL_SIMPOSIO: readonly string[] = [
  "028ddabd-f82e-4f38-913d-81b1474d5bd1", // Opening Remarks - AI4MH Symposium 2026
  "d271ba38-3058-42a2-8877-b81af7747be0", // Keynote Panel - AI4MH Symposium 2026
  "2116f854-c75a-4f86-bcda-187d4bf6144b", // Academic Research: Foundations & Frontiers - AI4MH Symposium 2026
  "35c9bf13-ff22-48fb-9c61-2c3ba48675f6", // Industry & Translation: What It Takes to Deploy - AI4MH Symposium 2026
  "cb6200af-0e48-4dac-a0ce-dd4442b00098", // Policy & Ethics: Governing AI in Mental Health - AI4MH Symposium 2026
  "48f64a9c-20d9-4778-89a3-8e1f1aaf1a4d", // Closing Remarks - AI4MH Symposium 2026
]

const MUESTRAS = 20
/** A panel rarely has more speakers than this; the estimate prices the voices request for that many. */
const HABLANTES_ESTIMADOS = 8

const clave = (id: string) => `materiales/${id}/atribucion/transcripcion.json`

/** A proposed voice as `probar` keeps it in the store: parsed on the way back, not trusted. */
const VozPropuestaGuardada = z.object({
  etiqueta: z.string(),
  rol: z.enum(["expositor", "moderador", "publico", "coni"]),
  nombrePropuesto: z.string(),
  nombreDeClaude: z.boolean(),
  frase: z.string().nullable(),
  fraseSegundo: z.number().nullable(),
  certeza: z.enum(["alta", "media", "baja"]),
  estado: z.enum(["propuesta", "confirmada"]),
  autor: z.union([z.object({ id: z.string() }), z.object({ crear: z.string() })]).nullable(),
  origenDelNombre: z.enum(["dicho", "pantalla"]).nullable(),
  primerSegundo: z.number().nullable(),
}) satisfies z.ZodType<VozPropuesta>

const Guardado = z.object({
  partes: z.array(Parte),
  pistas: z.array(PistaDeHablante),
  voces: z.array(VozPropuestaGuardada).nullable(),
})

const CLASES = ["seguro", "dudoso", "sin_calce"] as const

export interface InformeDeMaterial {
  materialId: string
  titulo: string | null
  afirmaciones: number
  porVoz: LineaDeVoz[]
  muestras: Muestra[]
  /** The doubtful and unmatched claims: they keep today's author and minute. */
  noSeguras: NoSegura[]
  /** Claude's speaker changes against YouTube's «>>» marks: many unmarked or ignored ones point to a bad split. */
  turnos: MarcasDeTurnos
  costoUsd: number
}

export interface InformeDeAtribucion {
  materiales: InformeDeMaterial[]
  omitidos: { materialId: string; motivo: string }[]
  /** The monthly hard limit stopped a paid step: rerun next month or after raising it. */
  limite: boolean
  costoUsd: number
}

type Db = DepsProcesar["db"]

async function leerMaterial(db: Db, id: string) {
  const { data, error } = await db.from("materiales").select("*").eq("id", id).single()
  if (error) throw falloDeBase("No pude leer el material", error)
  return data
}

async function citas(db: Db, materialId: string) {
  const { data, error } = await db.from("afirmaciones").select("id, cita").eq("material_id", materialId)
  if (error) throw falloDeBase("No pude leer las afirmaciones del material", error)
  return data
}

/** registrar_atribucion refuses a material with voices: checked before paying, not after. */
async function tieneVoces(db: Db, materialId: string): Promise<boolean> {
  const { count, error } = await db
    .from("voces")
    .select("id", { count: "exact", head: true })
    .eq("material_id", materialId)
  if (error) throw falloDeBase("No pude leer las voces del material", error)
  return (count ?? 0) > 0
}

/** Of the claims aplicar changed, those the database gave an author through their voice. */
async function conAutorDeVoz(db: Db, ids: readonly string[]): Promise<number> {
  if (ids.length === 0) return 0
  const { data, error } = await db
    .from("afirmaciones")
    .select("id")
    .in("id", [...ids])
    .not("voz_id", "is", null)
    .not("autor_id", "is", null)
  if (error) throw falloDeBase("No pude leer las afirmaciones aplicadas", error)
  return data.length
}

async function costoDesde(db: Db, materialId: string, desde: string): Promise<number> {
  const { data, error } = await db
    .from("gastos")
    .select("real_usd")
    .like("clave", `material:${materialId}:%`)
    .eq("estado", "confirmado")
    .gte("creado_en", desde)
  if (error) throw falloDeBase("No pude leer el gasto del material", error)
  return redondear(data.reduce((s, g) => s + Number(g.real_usd ?? 0), 0))
}

/**
 * `probar-atribucion`: reads the committed YouTube captions, pays the speakers' turns and the voices, records the match
 * of every claim and writes nothing on the claims.
 */
export async function probarAtribucion(
  deps: DepsProcesar,
  entrada: {
    materiales: readonly string[]
    topeUsd: number
    /** Where a video's captions come from; the committed files when absent. */
    subtitulos?: (idVideo: string) => Linea[] | null
  },
): Promise<InformeDeAtribucion> {
  const inicio = deps.ahora()
  const subtitulos = entrada.subtitulos ?? subtitulosDe
  const informe: InformeDeAtribucion = { materiales: [], omitidos: [], limite: false, costoUsd: 0 }

  const porProcesar: { material: Awaited<ReturnType<typeof leerMaterial>>; lineas: Linea[] }[] = []
  let estimado = 0
  for (const id of entrada.materiales) {
    const material = await leerMaterial(deps.db, id)
    if (await tieneVoces(deps.db, id))
      throw new Error(
        `El material ${id} ya tiene voces (¿se aplicó?): corre revertir-atribucion antes de probar de nuevo. No se pagó nada.`,
      )
    const idVideo = material.origen_url ? idDeVideo(material.origen_url) : null
    if (!idVideo) {
      informe.omitidos.push({ materialId: id, motivo: "No es un video de YouTube." })
      continue
    }
    const lineas = subtitulos(idVideo)
    if (!lineas || lineas.length === 0) {
      informe.omitidos.push({ materialId: id, motivo: "No hay subtítulos guardados para este video." })
      continue
    }
    estimado += estimarTurnos(lineas) + estimarVoces(HABLANTES_ESTIMADOS)
    porProcesar.push({ material, lineas })
  }
  if (estimado > entrada.topeUsd)
    throw new Error(
      `El estimado (US$ ${redondear(estimado)}) supera el tope de US$ ${entrada.topeUsd}. No se pagó nada.`,
    )

  for (const { material, lineas } of porProcesar) {
    const ctx: Contexto = { deps, material }
    let t: Awaited<ReturnType<typeof turnosDelMaterial>>
    try {
      t = await turnosDelMaterial(ctx, lineas)
    } catch (error) {
      // A cut answer would be cut again at the same place: the material keeps today's authors and the rest go on.
      // pagar already confirmed what Claude billed for it.
      if (!(error instanceof RespuestaCortada)) throw error
      informe.omitidos.push({
        materialId: material.id,
        motivo: `${error.message} Sus subtítulos son demasiado largos para un solo pedido de turnos.`,
      })
      informe.costoUsd = redondear(informe.costoUsd + (await costoDesde(deps.db, material.id, inicio)))
      continue
    }
    if (t.limite) {
      informe.limite = true
      break
    }
    const v = await proponerVocesDelMaterial(ctx, t.partes, [])
    if (v.limite) {
      informe.limite = true
      break
    }
    const palabras = palabrasDe(t.partes)
    const filas = (await citas(deps.db, material.id)).map((a) => ({
      afirmacionId: a.id,
      cita: a.cita,
      ...calzar(a.cita, palabras),
    }))
    const vocesDelInforme = (v.voces ?? []).map((voz) => ({
      etiqueta: voz.etiqueta,
      nombrePropuesto: voz.nombrePropuesto,
      estado: voz.estado,
      origenDelNombre: voz.origenDelNombre,
    }))
    const { error } = await deps.db.rpc("registrar_atribucion", {
      p_material: material.id,
      p_filas: filas.map((f) => ({
        afirmacion_id: f.afirmacionId,
        clase: f.clase,
        puntaje: f.puntaje,
        segundo_puntaje: f.segundoPuntaje,
        etiqueta: f.etiqueta,
        segundo: f.segundo,
        hasta: f.hasta,
      })),
    })
    if (error) throw falloDeBase("No pude registrar la atribución", error)
    // Only after the rows exist: aplicar reads them first, so a transcription without rows never saves voices.
    await guardarJson(deps.almacen, clave(material.id), { partes: t.partes, pistas: [], voces: v.voces })
    const costoUsd = await costoDesde(deps.db, material.id, inicio)
    informe.costoUsd = redondear(informe.costoUsd + costoUsd)
    informe.materiales.push({
      materialId: material.id,
      titulo: material.titulo,
      afirmaciones: filas.length,
      porVoz: resumenPorVoz(vocesDelInforme, filas),
      muestras: muestras(filas, vocesDelInforme, material.origen_url ?? "", MUESTRAS),
      noSeguras: noSeguras(filas, material.origen_url ?? ""),
      turnos: t.turnos,
      costoUsd,
    })
  }
  return informe
}

/** A name Federico approves for one voice after reading probar's report (captions garble names, so few come sure). */
export interface Confirmacion {
  materialId: string
  etiqueta: string
  nombre: string
}

/**
 * The confirmations as voices, checked against what probar stored, all before aplicar writes anything. The author is
 * resolved by guardar_voces: an existing author with that name or alias (accents and case aside), or a new one.
 */
async function vocesConfirmadas(
  almacen: DepsProcesar["almacen"],
  materiales: readonly string[],
  confirmar: readonly Confirmacion[],
): Promise<Map<string, Map<string, VozPropuesta>>> {
  const porMaterial = new Map<string, Map<string, VozPropuesta>>()
  for (const c of confirmar) {
    if (!materiales.includes(c.materialId))
      throw new Error(`La confirmación de ${c.etiqueta} es del material ${c.materialId}, que no está en materiales.`)
    const guardado = await leerJson(almacen, clave(c.materialId), Guardado)
    if (!guardado?.voces)
      throw new Error(
        `El material ${c.materialId} no tiene voces guardadas por probar-atribucion: córrelo antes de confirmar.`,
      )
    const voz = guardado.voces.find((v) => v.etiqueta === c.etiqueta)
    if (!voz) throw new Error(`El material ${c.materialId} no tiene la voz ${c.etiqueta}.`)
    if (voz.rol === "publico" || voz.rol === "coni")
      throw new Error(`La voz ${c.etiqueta} del material ${c.materialId} es del público o de Coni: no lleva nombre.`)
    const nombre = c.nombre.trim()
    if (nombre === "") throw new Error(`La voz ${c.etiqueta} del material ${c.materialId} tiene un nombre vacío.`)
    if (nombre.includes("\u2014"))
      throw new Error(`El nombre de la voz ${c.etiqueta} del material ${c.materialId} lleva una raya: «${nombre}».`)
    const delMaterial = porMaterial.get(c.materialId) ?? new Map<string, VozPropuesta>()
    if (delMaterial.has(c.etiqueta))
      throw new Error(`La voz ${c.etiqueta} del material ${c.materialId} viene dos veces en confirmar.`)
    // origenDelNombre null: the name came from Federico, neither said with a phrase nor read on screen.
    delMaterial.set(c.etiqueta, {
      ...voz,
      estado: "confirmada",
      certeza: "alta",
      nombrePropuesto: nombre,
      nombreDeClaude: false,
      autor: { crear: nombre },
      origenDelNombre: null,
    })
    porMaterial.set(c.materialId, delMaterial)
  }
  return porMaterial
}

type VozConfirmadaEnLaBase = {
  nombre_propuesto: string
  nombre_de_claude: boolean
  certeza: string
  autor_id: string | null
  origen_del_nombre: string | null
}

/** The voices of a material already confirmed in the base, by a list on an earlier aplicar or by Coni. */
async function vocesYaConfirmadas(db: Db, materialId: string): Promise<Map<string, VozConfirmadaEnLaBase>> {
  const { data, error } = await db
    .from("voces")
    .select("etiqueta, nombre_propuesto, nombre_de_claude, certeza, autor_id, origen_del_nombre")
    .eq("material_id", materialId)
    .eq("estado", "confirmada")
  if (error) throw falloDeBase("No pude leer las voces confirmadas del material", error)
  return new Map(data.map(({ etiqueta, ...voz }) => [etiqueta, voz]))
}

/**
 * guardar_voces rewrites a voice from the stored proposal unless Coni confirmed it in the app, so a name confirmed by
 * list on an earlier aplicar would fall back to «propuesta» and its claims would lose their author: it is sent as is.
 */
function conLoConfirmado(voz: VozPropuesta, enLaBase: VozConfirmadaEnLaBase | undefined): VozPropuesta {
  if (!enLaBase || enLaBase.autor_id === null) return voz
  return {
    ...voz,
    estado: "confirmada",
    certeza: VozPropuestaGuardada.shape.certeza.parse(enLaBase.certeza),
    nombrePropuesto: enLaBase.nombre_propuesto,
    nombreDeClaude: enLaBase.nombre_de_claude,
    autor: { id: enLaBase.autor_id },
    origenDelNombre: VozPropuestaGuardada.shape.origenDelNombre.parse(enLaBase.origen_del_nombre),
  }
}

/** `aplicar-atribucion`: free. Saves the voices and writes each safe match; a rerun only writes what changed. */
export async function aplicarAtribucion(
  deps: Pick<DepsProcesar, "db" | "almacen">,
  entrada: { materiales: readonly string[]; confirmar?: readonly Confirmacion[] },
): Promise<{ conAutor: number; soloMinuto: number; omitidos: InformeDeAtribucion["omitidos"] }> {
  const r = { conAutor: 0, soloMinuto: 0, omitidos: [] as InformeDeAtribucion["omitidos"] }
  const confirmadas = await vocesConfirmadas(deps.almacen, entrada.materiales, entrada.confirmar ?? [])
  for (const id of entrada.materiales) {
    // The rows first: without them (reverted, or probar stopped before recording) saving voices would leave voices
    // and authors that revertir skips and that make probar refuse.
    const { data, error } = await deps.db
      .from("atribuciones")
      .select("afirmacion_id, clase, puntaje, segundo_puntaje, etiqueta, segundo, hasta")
      .eq("material_id", id)
    if (error) throw falloDeBase("No pude leer la atribución", error)
    if (data.length === 0) {
      r.omitidos.push({ materialId: id, motivo: "No tiene atribución registrada: corre probar-atribucion primero." })
      continue
    }
    const guardado = await leerJson(deps.almacen, clave(id), Guardado)
    if (!guardado) {
      r.omitidos.push({ materialId: id, motivo: "Falta la transcripción de probar-atribucion: córrelo de nuevo." })
      continue
    }
    const delMaterial = confirmadas.get(id)
    const yaConfirmadas = await vocesYaConfirmadas(deps.db, id)
    const propuestas =
      guardado.voces?.map((v) => delMaterial?.get(v.etiqueta) ?? conLoConfirmado(v, yaConfirmadas.get(v.etiqueta))) ??
      null
    const voces = propuestas ? await guardarVoces(deps.db, id, propuestas, "guardar_voces_de_atribucion") : null
    const decisiones = data.flatMap((f) => {
      const d = decidir(
        {
          clase: z.enum(CLASES).parse(f.clase),
          puntaje: Number(f.puntaje),
          segundoPuntaje: Number(f.segundo_puntaje),
          etiqueta: f.etiqueta,
          segundo: f.segundo,
          hasta: f.hasta,
        },
        f.etiqueta ? (voces?.get(f.etiqueta) ?? null) : null,
      )
      if (d.tipo === "nada") return []
      return [
        {
          afirmacion_id: f.afirmacion_id,
          ubicacion: d.ubicacion,
          voz_id: d.tipo === "autor" ? d.vozId : null,
        },
      ]
    })
    const { data: cambiadas, error: e2 } = await deps.db.rpc("aplicar_atribucion", {
      p_material: id,
      p_decisiones: decisiones,
    })
    if (e2) throw falloDeBase("No pude aplicar la atribución", e2)
    const conAutor = await conAutorDeVoz(deps.db, cambiadas)
    r.conAutor += conAutor
    r.soloMinuto += cambiadas.length - conAutor
    if (voces) await contarAfirmacionesDeVoces(deps.db, id)
    // Once the claims follow their voices: an author 5e created for a name a later list corrected is left unused.
    const { error: e3 } = await deps.db.rpc("borrar_autores_sueltos_de_atribucion")
    if (e3) throw falloDeBase("No pude borrar los autores que la atribución dejó sin uso", e3)
  }
  return r
}

/** `revertir-atribucion`: free. Puts the claims back as they were before `aplicar`. */
export async function revertirAtribucion(
  deps: Pick<DepsProcesar, "db">,
  entrada: { materiales: readonly string[] },
): Promise<{ revertidas: number; voces: number; autores: number }> {
  const { data, error } = await deps.db.rpc("revertir_atribucion", { p_materiales: [...entrada.materiales] })
  if (error) throw falloDeBase("No pude revertir la atribución", error)
  const [fila] = data
  if (!fila) throw new Error("revertir_atribucion no devolvió su resultado.")
  return fila
}
