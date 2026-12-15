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
  type VocesDelMaterial,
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
  origenDelNombre: z.enum(["dicho", "pantalla", "descripcion"]).nullable(),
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

/** What aplicar did with one confirmation; `creado` says this very run created the author. */
export interface ConfirmacionAplicada extends Confirmacion {
  autorId: string | null
  autorNombre: string | null
  creado: boolean
  estado: string
}

type VozConfirmadaEnLaBase = {
  nombre_propuesto: string
  nombre_de_claude: boolean
  certeza: VozPropuesta["certeza"]
  autor_id: string | null
  origen_del_nombre: VozPropuesta["origenDelNombre"]
}

const VozDeLaBase = z.object({
  etiqueta: z.string(),
  estado: z.string(),
  confirmada_en: z.string().nullable(),
  nombre_propuesto: z.string(),
  nombre_de_claude: z.boolean(),
  certeza: VozPropuestaGuardada.shape.certeza,
  autor_id: z.string().nullable(),
  origen_del_nombre: VozPropuestaGuardada.shape.origenDelNombre,
})

/** Everything aplicar needs from one material, read and checked before any material is written. */
interface MaterialParaAplicar {
  id: string
  filas: {
    afirmacion_id: string
    clase: string
    puntaje: number
    segundo_puntaje: number
    etiqueta: string | null
    segundo: number | null
    hasta: number | null
  }[]
  guardado: z.infer<typeof Guardado> | null
  yaConfirmadas: Map<string, VozConfirmadaEnLaBase>
  porConfirmar: Map<string, { voz: VozPropuesta; confirmacion: Confirmacion; existia: boolean }>
}

/** The voices of a material already in the base: those confirmed (by a list or by Coni) and those Coni confirmed. */
async function vocesEnLaBase(db: Db, materialId: string) {
  const { data, error } = await db
    .from("voces")
    .select("etiqueta, estado, confirmada_en, nombre_propuesto, nombre_de_claude, certeza, autor_id, origen_del_nombre")
    .eq("material_id", materialId)
  if (error) throw falloDeBase("No pude leer las voces del material", error)
  const voces = data.map((fila) => {
    const voz = VozDeLaBase.safeParse(fila)
    if (!voz.success)
      throw new Error(`La voz ${fila.etiqueta} del material ${materialId} no se puede leer: ${voz.error.message}`)
    return voz.data
  })
  return {
    yaConfirmadas: new Map(
      voces
        .filter((v) => v.estado === "confirmada")
        .map(({ etiqueta, estado, confirmada_en, ...voz }) => [etiqueta, voz]),
    ),
    deConi: new Set(voces.filter((v) => v.confirmada_en !== null).map((v) => v.etiqueta)),
  }
}

/**
 * The author guardar_voces will take for a confirmed name, refused when it would not end a confirmed person: an
 * organization, an account or Coni herself, or a name held by an author marked for deletion (the voice would stay
 * proposed). Says whether that author already exists.
 */
async function autorParaConfirmar(db: Db, c: Confirmacion, nombre: string): Promise<boolean> {
  const { data, error } = await db.rpc("autor_de_nombre", { p_nombre: nombre })
  if (error) throw falloDeBase("No pude buscar el autor del nombre confirmado", error)
  const [autor] = data
  if (!autor) return false
  const voz = `La voz ${c.etiqueta} del material ${c.materialId}`
  if (autor.borrado)
    throw new Error(`${voz} se llamaría «${autor.nombre}», un autor marcado para borrar: restáuralo o usa otro nombre.`)
  if (autor.tipo !== "persona")
    throw new Error(`${voz} se llamaría «${autor.nombre}», que es ${autor.tipo} y no una persona.`)
  return true
}

/**
 * Reads every material and checks every confirmation before aplicar writes anything: a wrong entry stops the whole run
 * with nothing written. Each confirmed voice is sent as Federico named it; the author is resolved by guardar_voces (an
 * existing author with that name or alias, accents and case aside, or a new one).
 */
async function prepararAplicar(
  deps: Pick<DepsProcesar, "db" | "almacen">,
  materiales: readonly string[],
  confirmar: readonly Confirmacion[],
): Promise<MaterialParaAplicar[]> {
  for (const c of confirmar)
    if (!materiales.includes(c.materialId))
      throw new Error(`La confirmación de ${c.etiqueta} es del material ${c.materialId}, que no está en materiales.`)
  const preparados: MaterialParaAplicar[] = []
  for (const id of materiales) {
    const suyas = confirmar.filter((c) => c.materialId === id)
    const { data: filas, error } = await deps.db
      .from("atribuciones")
      .select("afirmacion_id, clase, puntaje, segundo_puntaje, etiqueta, segundo, hasta")
      .eq("material_id", id)
    if (error) throw falloDeBase("No pude leer la atribución", error)
    const guardado = filas.length > 0 ? await leerJson(deps.almacen, clave(id), Guardado) : null
    if (suyas.length > 0 && filas.length === 0)
      throw new Error(`El material ${id} no tiene atribución registrada: corre probar-atribucion antes de confirmar.`)
    if (suyas.length > 0 && !guardado?.voces)
      throw new Error(`El material ${id} no tiene voces guardadas por probar-atribucion: córrelo antes de confirmar.`)
    // Read now, written later: if Coni confirms a voice in between, guardar_voces still leaves hers as she left it.
    const { yaConfirmadas, deConi } = await vocesEnLaBase(deps.db, id)
    const porConfirmar: MaterialParaAplicar["porConfirmar"] = new Map()
    for (const c of suyas) {
      const voz = guardado?.voces?.find((v) => v.etiqueta === c.etiqueta)
      if (!voz) throw new Error(`El material ${id} no tiene la voz ${c.etiqueta}.`)
      if (voz.rol === "publico" || voz.rol === "coni")
        throw new Error(`La voz ${c.etiqueta} del material ${id} es del público o de Coni: no lleva nombre.`)
      if (deConi.has(c.etiqueta))
        throw new Error(`Coni ya confirmó la voz ${c.etiqueta} del material ${id} en la app: corrígela ahí.`)
      const nombre = c.nombre.trim()
      if (nombre === "") throw new Error(`La voz ${c.etiqueta} del material ${id} tiene un nombre vacío.`)
      if (nombre.includes("\u2014"))
        throw new Error(`El nombre de la voz ${c.etiqueta} del material ${id} lleva una raya: «${nombre}».`)
      if (porConfirmar.has(c.etiqueta))
        throw new Error(`La voz ${c.etiqueta} del material ${id} viene dos veces en confirmar.`)
      const existia = await autorParaConfirmar(deps.db, c, nombre)
      // origenDelNombre null: the name came from Federico, neither said with a phrase nor read on screen.
      porConfirmar.set(c.etiqueta, {
        confirmacion: c,
        existia,
        voz: {
          ...voz,
          estado: "confirmada",
          certeza: "alta",
          nombrePropuesto: nombre,
          nombreDeClaude: false,
          autor: { crear: nombre },
          origenDelNombre: null,
        },
      })
    }
    preparados.push({ id, filas, guardado, yaConfirmadas, porConfirmar })
  }
  return preparados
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
    certeza: enLaBase.certeza,
    nombrePropuesto: enLaBase.nombre_propuesto,
    nombreDeClaude: enLaBase.nombre_de_claude,
    autor: { id: enLaBase.autor_id },
    origenDelNombre: enLaBase.origen_del_nombre,
  }
}

async function nombresDeAutores(db: Db, ids: readonly string[]): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map()
  const { data, error } = await db
    .from("autores")
    .select("id, nombre")
    .in("id", [...ids])
  if (error) throw falloDeBase("No pude leer los autores confirmados", error)
  return new Map(data.map((a) => [a.id, a.nombre]))
}

/** `aplicar-atribucion`: free. Saves the voices and writes each safe match; a rerun only writes what changed. */
export async function aplicarAtribucion(
  deps: Pick<DepsProcesar, "db" | "almacen">,
  entrada: { materiales: readonly string[]; confirmar?: readonly Confirmacion[] },
): Promise<{
  conAutor: number
  soloMinuto: number
  omitidos: InformeDeAtribucion["omitidos"]
  confirmadas: ConfirmacionAplicada[]
}> {
  const r = {
    conAutor: 0,
    soloMinuto: 0,
    omitidos: [] as InformeDeAtribucion["omitidos"],
    confirmadas: [] as ConfirmacionAplicada[],
  }
  const preparados = await prepararAplicar(deps, entrada.materiales, entrada.confirmar ?? [])
  for (const { id, filas, guardado, yaConfirmadas, porConfirmar } of preparados) {
    // The rows first: without them (reverted, or probar stopped before recording) saving voices would leave voices
    // and authors that revertir skips and that make probar refuse.
    if (filas.length === 0) {
      r.omitidos.push({ materialId: id, motivo: "No tiene atribución registrada: corre probar-atribucion primero." })
      continue
    }
    if (!guardado) {
      r.omitidos.push({ materialId: id, motivo: "Falta la transcripción de probar-atribucion: córrelo de nuevo." })
      continue
    }
    const propuestas =
      guardado.voces?.map(
        (v) => porConfirmar.get(v.etiqueta)?.voz ?? conLoConfirmado(v, yaConfirmadas.get(v.etiqueta)),
      ) ?? null
    const voces = propuestas ? await guardarVoces(deps.db, id, propuestas, "guardar_voces_de_atribucion") : null
    const decisiones = filas.flatMap((f) => {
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
    r.confirmadas.push(...(await informeDeConfirmadas(deps.db, porConfirmar, voces)))
  }
  return r
}

/**
 * Reported, not thrown: prepararAplicar already refused every case known to keep a voice from ending confirmed, and by
 * now the material is written, so throwing would only stop the next materials. A voice that still ends otherwise shows
 * its estado here.
 */
async function informeDeConfirmadas(
  db: Db,
  porConfirmar: MaterialParaAplicar["porConfirmar"],
  voces: VocesDelMaterial | null,
): Promise<ConfirmacionAplicada[]> {
  const guardadas = [...porConfirmar.values()].map(({ confirmacion, existia }) => {
    const voz = voces?.get(confirmacion.etiqueta) ?? null
    return { confirmacion, existia, autorId: voz?.autorId ?? null }
  })
  const nombres = await nombresDeAutores(
    db,
    guardadas.flatMap((g) => (g.autorId ? [g.autorId] : [])),
  )
  return guardadas.map(({ confirmacion, existia, autorId }) => ({
    ...confirmacion,
    autorId,
    autorNombre: autorId ? (nombres.get(autorId) ?? null) : null,
    creado: autorId !== null && !existia,
    estado: autorId ? "confirmada" : "propuesta",
  }))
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
