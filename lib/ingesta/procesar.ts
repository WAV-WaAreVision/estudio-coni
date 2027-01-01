import { extname, join } from "node:path"
import type Anthropic from "@anthropic-ai/sdk"
import type { SupabaseClient } from "@supabase/supabase-js"
import { z } from "zod"
import type { Linea } from "@/lib/atribucion/json3"
import { estimarTurnos, turnosDelMaterial } from "@/lib/atribucion/turnos"
import { MOTIVO_GENERICO } from "@/lib/dominio/biblioteca/estado"
import { hablantesDistintos } from "@/lib/dominio/biblioteca/voces"
import { idDeVideo } from "@/lib/dominio/biblioteca/youtube"
import { FallaDeConfiguracion } from "@/lib/dominio/falla"
import { PANTALLAS_POR_VIDEO } from "@/lib/dominio/material-de-lote/estimar"
import { mensajeTecnico } from "@/lib/dominio/pausas"
import { afirmarMaterial, autorDelMaterial, estimarAfirmaciones } from "@/lib/ingesta/afirmar"
import type { bajarAudio } from "@/lib/ingesta/bajar-audio"
import { estimarLectura } from "@/lib/ingesta/estimar-lectura"
import {
  extraerArticulo,
  extraerDocx,
  extraerPdf,
  extraerTexto,
  type PaginaExtraida,
  SinTexto,
} from "@/lib/ingesta/extraer"
import { MaterialNoProcesable, marcarFallido, motivoDefinitivo } from "@/lib/ingesta/falla-material"
import {
  buscarFfmpegBasico,
  deduplicarFotogramas,
  extraerFotogramas,
  FotogramasSinTiempo,
  repartir,
  unirLineasDePantalla,
} from "@/lib/ingesta/fotogramas"
import {
  type Contexto,
  existeMaterial,
  falloDeBase,
  guardarJson,
  LIMITE,
  type Limite,
  leerJson,
  MaterialBorrado,
  pagadoAntes,
  pagar,
  redondear,
} from "@/lib/ingesta/gasto-material"
import { idiomaPorHeuristica } from "@/lib/ingesta/idioma"
import {
  estrofasDeLineas,
  lineasDeTranscripcionDeYoutube,
  partesDeTranscripcionDeYoutube,
} from "@/lib/ingesta/limpiar-transcripcion-youtube"
import { LoteDetenido, loteEnMarcha, soltarDeLote, terminarLote } from "@/lib/ingesta/lote"
import { enCarpeta, extraerAudio, type InfoDeMedio, imagenAJpeg, sondearMedio } from "@/lib/ingesta/medios"
import { bajarOriginal } from "@/lib/ingesta/original-de-enlace"
import { Parte, PistaDeHablante } from "@/lib/ingesta/partes"
import {
  exigirTiempo,
  LLAMADA_A_CLAUDE_MS,
  PANTALLA_DE_VIDEO_MS,
  SigueEnOtraCorrida,
} from "@/lib/ingesta/presupuesto-de-corrida"
import { descargarEnlace, type FetchDeEnlace, type Resolver } from "@/lib/ingesta/red-segura"
import { renderizarPartes } from "@/lib/ingesta/texto-material"
import { estimarVoces, tieneVoces } from "@/lib/ingesta/voces"
import { avisarLimite, TEXTO_LIMITE } from "@/lib/presupuesto/limite"
import type { Almacen } from "@/lib/proveedores/almacen"
import {
  cobroDeFalla,
  costoClaude,
  escribirFicha,
  leerTextoEnImagenes,
  MODELO_POR_TAREA,
  RespuestaCortada,
  type TextoLeido,
} from "@/lib/proveedores/anthropic"
import type { Notificador } from "@/lib/proveedores/avisos"
import { estimarCostoTranscripcion, transcribir } from "@/lib/proveedores/elevenlabs"
import { CuotaDeYoutubeAgotada, type DescripcionDeVideo, leerDescripcion } from "@/lib/proveedores/youtube"
import type { Database } from "@/lib/supabase/database.types"

type Db = SupabaseClient<Database>
type Material = Database["public"]["Tables"]["materiales"]["Row"]

export interface DepsProcesar {
  /** A `service_role` client: only the service updates the state and writes the cards. */
  db: Db
  almacen: Almacen
  /** Tells Coni, once a month, that the hard limit stopped a material (spec 2026-11-02). */
  avisos: Notificador
  fetch: FetchDeEnlace
  /** Change 8b: the audio of a link, to disk. */
  bajarAudio: typeof bajarAudio
  /** DNS, injected so the SSRF guard can be tested without a network. */
  resolver: Resolver
  claude: Anthropic
  /** Read only when there is audio to transcribe, so a PDF does not need the key. */
  llaveElevenlabs: () => Promise<string>
  /** The Voyage key (env `VOYAGE_API_KEY`); without it the claims are left without a vector and maintenance embeds them. */
  llaveVoyage?: () => string | undefined
  /** Issue #166: env `YOUTUBE_API_KEY`, read only to name the speakers of a YouTube video. */
  llaveYoutube?: () => string | undefined
  /** Any ffmpeg that runs (no libass needed); the first one found when absent. */
  ffmpeg?: string
  ahora: () => string
  /** The Trigger.dev run id: the claim on a material belongs to one run. */
  corrida: string
  /**
   * Starts a new run for the material, once per run (change 5c): a long video goes on there, reusing what this run
   * paid. Called after this run released its claim.
   */
  seguir: (materialId: string) => Promise<void>
}

export type ResultadoProcesar =
  | { resultado: "listo" }
  | { resultado: "ya_listo" }
  | { resultado: "fallido"; motivo: string }
  | { resultado: "limite" }
  | { resultado: "en_curso" }
  | { resultado: "borrado" }
  | { resultado: "sigue" }
  | { resultado: "en_pausa" }

/** The task's `maxDuration` (1800 s) plus a margin: a claim older than this belongs to a run that is gone. */
export const VIGENCIA_DE_CORRIDA_SEGUNDOS = 1800 + 300
const MOTIVO_SIN_ACCESO = "El link pide iniciar sesión o no tiene texto: sube el texto o el archivo"
export const MOTIVO_PANTALLA_SIN_TIEMPO =
  "No alcancé a leer la pantalla del video porque es muy largo. Divídelo en partes más cortas y súbelas."
const REDES_QUE_NO_SE_ABREN = ["instagram.com", "tiktok.com"]
const ANFITRIONES_DE_YOUTUBE = ["youtube.com", "youtu.be", "youtube-nocookie.com"]
const IMAGENES_POR_LOTE = 20
const SEGUNDOS_ENTRE_FOTOGRAMAS = 1

// Costs are over-estimated on purpose when reserving; the real cost replaces them on confirming.
const TOKENS_FIJOS_FICHA = 1_500
const TOKENS_DE_SALIDA_FICHA = 2_500
const CARACTERES_POR_TOKEN = 3
const MAXIMO_CARACTERES_PARA_FICHA = 120_000

/** Releases the claim of the run on a material. */
const LIBRE = { corrida_id: null, corrida_desde: null }

const claves = (id: string) => ({
  textoOriginal: `materiales/${id}/texto-original.txt`,
  partesOriginal: `materiales/${id}/partes-original.json`,
  transcripcion: `materiales/${id}/transcripcion.json`,
  lectura: (paso: "pantalla" | "imagen", n: number) => `materiales/${id}/${paso}-${n}.json`,
})

const Extraccion = z.object({
  idioma: z.string().optional(),
  titulo: z.string().nullable(),
  partes: z.array(Parte),
  /** Change 5c: what Gemini said about each speaker, for the voices step (staging extractions only). */
  pistas: z.array(PistaDeHablante).optional(),
  /** Issue #166: title, channel and description of a YouTube video, for the voices step. */
  descripcion: z.string().optional(),
  /** Whether a video's screen was read (8a-1); absent in what was stored before and in every other type. */
  pantalla: z.boolean().optional(),
})
type Extraccion = z.infer<typeof Extraccion>

const Voz = z.object({
  idioma: z.string(),
  // `hasta` and `hablante` are absent in transcriptions stored before change 5a: read them as they are, never pay again.
  segmentos: z.array(
    z.object({
      segundo: z.number(),
      hasta: z.number().optional(),
      hablante: z.string().nullable().optional(),
      texto: z.string(),
    }),
  ),
})
type Voz = z.infer<typeof Voz>

const Lecturas = z.array(z.object({ id: z.string(), texto: z.string(), idioma: z.string() }))

async function leerMaterial(db: Db, id: string): Promise<Material | null> {
  const { data, error } = await db.from("materiales").select("*").eq("id", id).maybeSingle()
  if (error) throw falloDeBase("No pude leer el material", error)
  return data
}

export const MOTIVO_BORRADO_AL_PROCESAR = "Paré de procesarlo porque lo borraste. Toca Reintentar para seguir."

/**
 * Coni deleted it while it was processing. If she brings it back with «Deshacer» it must not wait for ever as
 * «Procesando»: the claim goes and a reason offers «Reintentar». A row already gone changes nothing. Only a claim this
 * run may take is released: a duplicate run must not free a material another live run is paying for, or «Deshacer»
 * plus «Reintentar» would start a second paid run beside it.
 */
async function soltarPorBorrado(deps: DepsProcesar, id: string): Promise<{ resultado: "borrado" }> {
  const { error } = await deps.db
    .from("materiales")
    .update({ motivo_fallo: MOTIVO_BORRADO_AL_PROCESAR, ...LIBRE })
    .eq("id", id)
    .eq("estado", "procesando")
    .or(corridaQuePuedoTomar(deps))
  if (error) throw falloDeBase("No pude soltar el material borrado", error)
  return { resultado: "borrado" }
}

/** Nobody holds the material, this run already does, or the holder is gone (its claim is older than the task can last). */
function corridaQuePuedoTomar(deps: DepsProcesar): string {
  const vencida = new Date(Date.parse(deps.ahora()) - VIGENCIA_DE_CORRIDA_SEGUNDOS * 1000).toISOString()
  return `corrida_id.is.null,corrida_id.eq."${deps.corrida}",corrida_desde.lt.${vencida}`
}

async function actualizarMaterial(
  db: Db,
  id: string,
  cambios: Database["public"]["Tables"]["materiales"]["Update"],
): Promise<void> {
  const { error } = await db.from("materiales").update(cambios).eq("id", id)
  if (error) throw falloDeBase("No pude actualizar el material", error)
}

async function guardarTexto(almacen: Almacen, clave: string, texto: string): Promise<void> {
  await almacen.subir(clave, new TextEncoder().encode(texto), "text/plain; charset=utf-8")
}

async function ffmpegDe(deps: DepsProcesar): Promise<string> {
  const ffmpeg = deps.ffmpeg ?? (await buscarFfmpegBasico())
  if (!ffmpeg) throw new FallaDeConfiguracion("No encuentro ffmpeg para leer el material.")
  return ffmpeg
}

function extensionDe(clave: string): string {
  return extname(clave).slice(1).toLowerCase()
}

const aPartesDePagina = (paginas: PaginaExtraida[]): Parte[] =>
  paginas.map((p) => ({ texto: p.texto, ubicacion: { pagina: p.pagina } }))

/** Coni's transcription price (change 5a); a missing settings row fails like every other spend. */
async function precioDeTranscripcion(db: Db): Promise<number> {
  const { data, error } = await db.from("ajustes").select("usd_por_hora_transcripcion").maybeSingle()
  if (error) throw falloDeBase("No pude leer el precio de transcripción", error)
  // Like reserving a spend without it (lib/datos/repositorio.ts): retrying will not create the row.
  if (!data) throw new FallaDeConfiguracion("Falta la fila de ajustes: sin ella no hay límite de gasto que revisar.")
  return Number(data.usd_por_hora_transcripcion)
}

interface MedioLocal {
  archivo: string
  ffmpeg: string
  info: InfoDeMedio
}

/** The original on this machine's disk while `trabajo` runs: the worker's memory never holds a whole video. */
async function conMedioLocal<T>(ctx: Contexto, que: string, trabajo: (medio: MedioLocal) => Promise<T>): Promise<T> {
  const { archivo_clave: clave, audio_url: audioUrl } = ctx.material
  if (!clave && !audioUrl) throw new MaterialNoProcesable(`Falta el archivo del ${que}. Súbelo de nuevo.`)
  const ffmpeg = await ffmpegDe(ctx.deps)
  return enCarpeta(async (carpeta) => {
    let archivo: string
    if (clave) {
      archivo = join(carpeta, `original.${extensionDe(clave)}`)
      await ctx.deps.almacen.bajarAArchivo(clave, archivo)
    } else archivo = await bajarOriginal(ctx, audioUrl ?? "", carpeta)
    return trabajo({ archivo, ffmpeg, info: await sondearMedio({ ffmpeg, archivo }) })
  })
}

/** Scribe on the sound of the file; null when there is no sound to read. `nueva`: this run is the one that paid it. */
async function transcribirAudio(
  ctx: Contexto,
  { archivo: medio, ffmpeg, info }: MedioLocal,
): Promise<Limite | { limite: false; voz: Voz | null; nueva: boolean }> {
  const { deps } = ctx
  const archivo = claves(ctx.material.id).transcripcion
  const previo = await pagadoAntes(ctx, archivo, Voz)
  if (previo) return { limite: false, voz: previo, nueva: false }
  if (!info.conAudio) return { limite: false, voz: null, nueva: false }
  const audio = await extraerAudio({ ffmpeg, archivo: medio })
  const costo = redondear(estimarCostoTranscripcion(info.duracion, await precioDeTranscripcion(deps.db)))
  const pagado = await pagar(ctx, {
    archivo,
    proveedor: "elevenlabs",
    paso: "transcripcion",
    estimadoUsd: costo,
    llamar: async () => ({
      datos: await transcribir({
        clave: await deps.llaveElevenlabs(),
        audio,
        tipo: "audio/mpeg",
      }),
      realUsd: costo,
    }),
  })
  return pagado.limite ? LIMITE : { limite: false, voz: pagado.datos, nueva: true }
}

const aPartesDeVoz = (voz: Voz | null): Parte[] =>
  (voz?.segmentos ?? [])
    .filter((s) => s.texto.trim() !== "")
    .map((s) => ({
      texto: s.texto,
      ubicacion: {
        segundo: s.segundo,
        ...(s.hasta === undefined ? {} : { hasta: s.hasta }),
        ...(s.hablante === undefined ? {} : { hablante: s.hablante }),
        pista: "voz" as const,
      },
    }))

/**
 * Claude vision over the images in batches of 20, each batch reserved, paid and kept on its own. An image is loaded
 * only when its batch is about to be read: 200 photos never sit in memory together, nor are fetched again once paid.
 * `motivoSinAvance`: the reason to end with when this run has no time for even one new batch and the next would not
 * either; without it the material goes on in another run.
 */
async function leerImagenes(
  ctx: Contexto,
  paso: "pantalla" | "imagen",
  imagenes: readonly { id: string; jpeg: () => Promise<Uint8Array> }[],
  motivoSinAvance?: string,
): Promise<Limite | { limite: false; lecturas: TextoLeido[] }> {
  const lecturas: TextoLeido[] = []
  let avanzo = false
  for (let desde = 0, n = 0; desde < imagenes.length; desde += IMAGENES_POR_LOTE, n++) {
    const lote = imagenes.slice(desde, desde + IMAGENES_POR_LOTE)
    const archivo = claves(ctx.material.id).lectura(paso, n)
    const previo = await pagadoAntes(ctx, archivo, Lecturas)
    if (previo) {
      lecturas.push(...previo)
      continue
    }
    try {
      exigirTiempo(ctx, LLAMADA_A_CLAUDE_MS)
    } catch (error) {
      if (error instanceof SigueEnOtraCorrida && motivoSinAvance && !avanzo)
        throw new MaterialNoProcesable(motivoSinAvance)
      throw error
    }
    const cargadas: { id: string; jpeg: Uint8Array }[] = []
    for (const { id, jpeg } of lote) cargadas.push({ id, jpeg: await jpeg() })
    const pagado = await pagar(ctx, {
      archivo,
      proveedor: "anthropic",
      paso,
      estimadoUsd: estimarLectura(lote.length),
      llamar: async () => {
        const r = await leerTextoEnImagenes({ cliente: ctx.deps.claude, imagenes: cargadas })
        return { datos: r.lecturas, realUsd: costoClaude(r.uso, MODELO_POR_TAREA.leerTextoEnImagenes.modelo) }
      },
    })
    if (pagado.limite) return LIMITE
    lecturas.push(...pagado.datos)
    avanzo = true
  }
  return { limite: false, lecturas }
}

/** The language most of the non-empty readings agree on, for the translation step to start from. */
function idiomaMasFrecuente(lecturas: readonly TextoLeido[]): string | undefined {
  const cuentas = new Map<string, number>()
  for (const l of lecturas) if (l.texto.trim() !== "") cuentas.set(l.idioma, (cuentas.get(l.idioma) ?? 0) + 1)
  return [...cuentas.entries()].sort((a, b) => b[1] - a[1])[0]?.[0]
}

async function bajarArchivo(
  ctx: Contexto,
  clave: string | null,
  que: string,
): Promise<{ bytes: Uint8Array; clave: string }> {
  if (!clave) throw new MaterialNoProcesable(`Falta el archivo del ${que}. Súbelo de nuevo.`)
  return { bytes: await ctx.deps.almacen.bajar(clave), clave }
}

async function extraerDocumento(ctx: Contexto): Promise<Extraccion> {
  const { material } = ctx
  if (material.archivo_clave) {
    const { bytes, clave } = await bajarArchivo(ctx, material.archivo_clave, "documento")
    const extension = extensionDe(clave)
    const paginas =
      extension === "pdf"
        ? await extraerPdf(bytes)
        : extension === "docx"
          ? await extraerDocx(bytes)
          : extension === "txt"
            ? extraerTexto(bytes)
            : null
    if (!paginas)
      throw new MaterialNoProcesable("Ese tipo de archivo no se puede leer. Sube un PDF, un Word o un texto.")
    return { titulo: null, partes: aPartesDePagina(paginas) }
  }
  return { titulo: null, partes: aPartesDePagina(extraerTexto(new TextEncoder().encode(material.texto_pegado ?? ""))) }
}

const esAnfitrionDe = (dominios: string[], anfitrion: string) =>
  dominios.some((d) => anfitrion === d || anfitrion.endsWith(`.${d}`))

export const MOTIVO_SIN_TRANSCRIPCION =
  "Este video llegó sin transcripción. Bórralo y súbelo de nuevo pegando la transcripción."
/** A description longer than this is cut: the names come first in every description seen. */
const MAXIMO_CARACTERES_DE_DESCRIPCION = 6_000

function textoDeDescripcion(video: DescripcionDeVideo): string {
  return `Título: ${video.titulo}\nCanal: ${video.canal}\nDescripción:\n${video.descripcion}`.slice(
    0,
    MAXIMO_CARACTERES_DE_DESCRIPCION,
  )
}

/**
 * Issue #166: the description is a help, never a gate. A missing or refused key, or a video the API does not return,
 * goes on without it (the names then come only from speech), and so does a spent quota; a transient failure is thrown
 * and the run retries.
 */
async function descripcionDelVideo(ctx: Contexto, enlace: string): Promise<DescripcionDeVideo | null> {
  const id = idDeVideo(enlace)
  const llave = ctx.deps.llaveYoutube?.()
  if (!id || !llave) {
    console.warn(
      `Material ${ctx.material.id}: sin descripción de YouTube (${id ? "falta YOUTUBE_API_KEY" : "sin id"}).`,
    )
    return null
  }
  try {
    const video = await leerDescripcion({ llave }, id)
    if (!video) console.warn(`Material ${ctx.material.id}: YouTube no devolvió el video ${id}, sigo sin descripción.`)
    return video
  } catch (error) {
    if (error instanceof FallaDeConfiguracion) {
      console.warn(`Material ${ctx.material.id}: YouTube rechazó la llave, sigo sin descripción. ${error.message}`)
      return null
    }
    // The quota comes back only at midnight Pacific time: waiting for it would hold the material for hours.
    if (error instanceof CuotaDeYoutubeAgotada) {
      console.warn(`Material ${ctx.material.id}: se agotó la cuota de YouTube, sigo sin descripción. ${error.message}`)
      return null
    }
    throw error
  }
}

/** Issue #166: a YouTube video from its pasted transcript: lines, the description, paid turns, stanzas with speaker. */
async function extraerDeYoutube(ctx: Contexto, enlace: string): Promise<Limite | Extraccion> {
  const texto = ctx.material.texto_pegado
  if (!texto) throw new MaterialNoProcesable(MOTIVO_SIN_TRANSCRIPCION)
  const { inicio, lineas } = lineasDeTranscripcionDeYoutube(texto)
  if (lineas.length === 0) {
    // Only a material uploaded before #166 can lack clocks: its single part, without turns or voices, as before.
    const partes = partesDeTranscripcionDeYoutube(texto)
    // Only clocks, cards or sound labels: nothing was said, as before 5a.
    if (partes.length === 0) throw new SinTexto()
    return { titulo: null, partes }
  }
  const video = await descripcionDelVideo(ctx, enlace)
  // Written before the turns are paid, so the Biblioteca shows a number during the call and when the limit stops it.
  await actualizarMaterial(ctx.deps.db, ctx.material.id, { costo_estimado_usd: estimarTurnos(lineas) })
  const turnos = await hablantesDeLasLineas(ctx, lineas)
  if (turnos.limite) return LIMITE
  const sinMinuto: Parte[] = inicio === "" ? [] : [{ texto: inicio, ubicacion: { pagina: null } }]
  return {
    titulo: video?.titulo.trim() || null,
    partes: [...sinMinuto, ...estrofasDeLineas(lineas, turnos.hablantes ?? undefined)],
    ...(video ? { descripcion: textoDeDescripcion(video) } : {}),
  }
}

/**
 * Who speaks each caption line (5e's paid turns step). Null when Claude's answer was cut at max_tokens: it would be cut
 * again at the same place, so the material goes on with one author and no voices (pagar already confirmed the cost).
 */
async function hablantesDeLasLineas(
  ctx: Contexto,
  lineas: readonly Linea[],
): Promise<Limite | { limite: false; hablantes: (string | null)[] | null }> {
  try {
    const turnos = await turnosDelMaterial(ctx, lineas)
    if (turnos.limite) return LIMITE
    const hablantes = turnos.partes.map((p) => ("hablante" in p.ubicacion ? (p.ubicacion.hablante ?? null) : null))
    return { limite: false, hablantes }
  } catch (error) {
    if (!(error instanceof RespuestaCortada)) throw error
    console.warn(`Material ${ctx.material.id}: Claude cortó los turnos (${error.message}); sigo sin voces.`)
    return { limite: false, hablantes: null }
  }
}

async function extraerLink(ctx: Contexto): Promise<Limite | Extraccion> {
  const { material, deps } = ctx
  if (!material.origen_url) {
    if (material.texto_pegado)
      return { titulo: null, partes: aPartesDePagina(extraerTexto(new TextEncoder().encode(material.texto_pegado))) }
    throw new MaterialNoProcesable("Falta el link del material.")
  }
  const anfitrion = (() => {
    try {
      return new URL(material.origen_url).hostname.toLowerCase()
    } catch {
      // A malformed link is reported by the guard below, with its own message.
      return ""
    }
  })()
  if (esAnfitrionDe(ANFITRIONES_DE_YOUTUBE, anfitrion)) {
    // Third-party video: never downloaded; only its pasted transcript (#166).
    return extraerDeYoutube(ctx, material.origen_url)
  }
  if (esAnfitrionDe(REDES_QUE_NO_SE_ABREN, anfitrion)) {
    throw new MaterialNoProcesable("Instagram y TikTok no dejan leer sus páginas: pega el texto o sube el archivo.")
  }
  const respuesta = await descargarEnlace({ url: material.origen_url, fetch: deps.fetch, resolver: deps.resolver })
  if (respuesta.estado === 401 || respuesta.estado === 403) throw new MaterialNoProcesable(MOTIVO_SIN_ACCESO)
  if (respuesta.estado >= 500 || respuesta.estado === 408 || respuesta.estado === 429) {
    throw new Error(`El link respondió HTTP ${respuesta.estado}.`)
  }
  if (respuesta.estado >= 400) {
    throw new MaterialNoProcesable(
      `No pude abrir el link (respondió HTTP ${respuesta.estado}). Sube el texto o el archivo.`,
    )
  }
  if (respuesta.tipo === "text/plain") return { titulo: null, partes: aPartesDePagina(extraerTexto(respuesta.bytes)) }
  if (respuesta.tipo !== "" && !/html|xml/.test(respuesta.tipo)) {
    throw new MaterialNoProcesable("El link no es una página con texto. Sube el texto o el archivo.")
  }
  try {
    const articulo = await extraerArticulo(new TextDecoder("utf-8").decode(respuesta.bytes), respuesta.url)
    return { titulo: articulo.titulo, partes: aPartesDePagina(articulo.paginas) }
  } catch (error) {
    if (error instanceof SinTexto) throw new MaterialNoProcesable(MOTIVO_SIN_ACCESO)
    throw error
  }
}

/** The sound of the original; one already paid is neither downloaded nor opened again. */
async function transcribirOriginal(ctx: Contexto, que: string): Promise<Limite | { limite: false; voz: Voz | null }> {
  const previo = await pagadoAntes(ctx, claves(ctx.material.id).transcripcion, Voz)
  if (previo) return { limite: false, voz: previo }
  return conMedioLocal(ctx, que, (medio) => transcribirAudio(ctx, medio))
}

async function extraerAudioDeMaterial(ctx: Contexto): Promise<Limite | Extraccion> {
  const r = await transcribirOriginal(ctx, "audio")
  if (r.limite) return LIMITE
  const partes = aPartesDeVoz(r.voz)
  if (partes.length === 0) throw new SinTexto()
  return { titulo: null, idioma: r.voz?.idioma, partes }
}

/** Fewer words a minute than this is no talk (people say about 150): what the video says is on its screen. */
const PALABRAS_POR_MINUTO_CON_VOZ = 20

export function casiSinVoz(textos: readonly string[], duracion: number): boolean {
  const palabras = textos.reduce((suma, texto) => suma + texto.split(/\s+/).filter(Boolean).length, 0)
  return palabras < (PALABRAS_POR_MINUTO_CON_VOZ * duracion) / 60 || palabras === 0
}

/**
 * The screen costs more than the speech and mostly repeats it: only when there is no speech, or when Coni asked. A run
 * that just paid the transcription leaves the screen to the next one unless it has plenty of time; a run that did
 * nothing else and still reads no group ends the material, because every other run would go the same way.
 */
async function leerPantalla(ctx: Contexto, medio: MedioLocal, transcripcionNueva: boolean) {
  const { ffmpeg } = medio
  if (transcripcionNueva) exigirTiempo(ctx, PANTALLA_DE_VIDEO_MS)
  const fotogramas = repartir(
    await deduplicarFotogramas(
      await extraerFotogramas(medio.archivo, {
        cadaSegundos: SEGUNDOS_ENTRE_FOTOGRAMAS,
        duracion: medio.info.duracion,
        ffmpeg,
      }).catch((error: unknown) => {
        throw error instanceof FotogramasSinTiempo ? new MaterialNoProcesable(MOTIVO_PANTALLA_SIN_TIEMPO) : error
      }),
      { ffmpeg },
    ),
    { duracion: medio.info.duracion, maximo: PANTALLAS_POR_VIDEO },
  )
  return leerImagenes(
    ctx,
    "pantalla",
    fotogramas.map((f) => ({ id: String(f.segundo), jpeg: () => Promise.resolve(f.jpeg) })),
    transcripcionNueva ? undefined : MOTIVO_PANTALLA_SIN_TIEMPO,
  )
}

async function extraerVideo(ctx: Contexto): Promise<Limite | Extraccion> {
  return conMedioLocal(ctx, "video", (medio) => leerVideo(ctx, medio))
}

/** The material page offers «Leer también la pantalla» by this column: here it was read without her asking. */
async function anotarPantallaLeida({ deps, material }: Contexto): Promise<void> {
  const { error } = await deps.db.from("materiales").update({ leer_pantalla: true }).eq("id", material.id)
  if (error)
    throw new Error(`No pude anotar la pantalla del material ${material.id}: ${error.message}`, { cause: error })
}

async function leerVideo(ctx: Contexto, medio: MedioLocal): Promise<Limite | Extraccion> {
  const voz = await transcribirAudio(ctx, medio)
  if (voz.limite) return LIMITE
  const sinVoz = casiSinVoz(voz.voz?.segmentos.map((s) => s.texto) ?? [], medio.info.duracion)
  const conPantalla = ctx.material.leer_pantalla || sinVoz
  const pantalla = conPantalla
    ? await leerPantalla(ctx, medio, voz.nueva)
    : { limite: false as const, lecturas: [] as TextoLeido[] }
  if (pantalla.limite) return LIMITE
  if (sinVoz && !ctx.material.leer_pantalla) await anotarPantallaLeida(ctx)
  const lineas = unirLineasDePantalla(pantalla.lecturas.map((l) => ({ segundo: Number(l.id), texto: l.texto })))
  const partes: Parte[] = [
    ...aPartesDeVoz(voz.voz),
    ...lineas.map((l): Parte => ({ texto: l.texto, ubicacion: { segundo: l.desde, pista: "pantalla" } })),
  ]
  if (partes.length === 0) throw new MaterialNoProcesable("No encontré voz ni texto en el video")
  return {
    titulo: null,
    idioma: voz.voz?.idioma ?? idiomaMasFrecuente(pantalla.lecturas),
    partes,
    pantalla: conPantalla,
  }
}

async function archivosDeImagen(ctx: Contexto): Promise<{ orden: number; clave: string }[]> {
  const { data, error } = await ctx.deps.db
    .from("materiales_archivos")
    .select("orden, archivo_clave")
    .eq("material_id", ctx.material.id)
    .order("orden")
  if (error) throw falloDeBase("No pude leer las imágenes del material", error)
  if (data.length > 0) return data.map((a) => ({ orden: a.orden, clave: a.archivo_clave }))
  return ctx.material.archivo_clave ? [{ orden: 1, clave: ctx.material.archivo_clave }] : []
}

async function extraerImagenes(ctx: Contexto): Promise<Limite | Extraccion> {
  const archivos = await archivosDeImagen(ctx)
  if (archivos.length === 0) throw new MaterialNoProcesable("Faltan las imágenes del material. Súbelas de nuevo.")
  const ffmpeg = await ffmpegDe(ctx.deps)
  const imagenes = archivos.map(({ orden, clave }) => ({
    id: String(orden),
    jpeg: async () =>
      imagenAJpeg({ ffmpeg, bytes: await ctx.deps.almacen.bajar(clave), extension: extensionDe(clave) }),
  }))
  const leidas = await leerImagenes(ctx, "imagen", imagenes)
  if (leidas.limite) return LIMITE
  const partes = leidas.lecturas
    .filter((l) => l.texto.trim() !== "")
    .map((l): Parte => ({ texto: l.texto, ubicacion: { imagen: Number(l.id) } }))
  if (partes.length === 0) throw new SinTexto()
  return { titulo: null, idioma: idiomaMasFrecuente(leidas.lecturas), partes }
}

async function extraerPost(ctx: Contexto): Promise<Limite | Extraccion> {
  const { material } = ctx
  const partes: Parte[] = []
  const pegado = material.texto_pegado?.trim() ?? ""
  if (pegado !== "") partes.push({ texto: pegado, ubicacion: { pagina: null } })
  let idioma: string | undefined
  if (material.archivo_clave) {
    const voz = await transcribirOriginal(ctx, "video")
    if (voz.limite) return LIMITE
    partes.push(...aPartesDeVoz(voz.voz))
    idioma = voz.voz?.idioma
  }
  if (partes.length === 0)
    throw new MaterialNoProcesable("El post no trae texto ni voz. Pega el texto o sube su video.")
  return { titulo: null, idioma, partes }
}

async function extraer(ctx: Contexto): Promise<Limite | Extraccion> {
  switch (ctx.material.tipo) {
    case "documento":
      return extraerDocumento(ctx)
    case "link":
      return extraerLink(ctx)
    case "audio":
      return extraerAudioDeMaterial(ctx)
    case "video":
      return extraerVideo(ctx)
    case "imagen":
      return extraerImagenes(ctx)
    case "post":
      return extraerPost(ctx)
    default:
      throw new FallaDeConfiguracion(`Tipo de material desconocido: ${ctx.material.tipo}`)
  }
}

/** A final reason, or an answer Claude billed that is of no use: asking again would most likely pay for the same one. */
function laPantallaNoSeLeera(error: unknown): boolean {
  return motivoDefinitivo(error) !== null || error instanceof RespuestaCortada || cobroDeFalla(error) !== null
}

/**
 * The screen Coni asked for later cannot be read, and trying again will not change that. Asking for it dropped the
 * ideas of the speech, so the material goes on with the extraction it had. The request is taken back in the row: the
 * next run of the chain does not try the screen again, and the button is offered as before.
 */
async function seguirSinPantalla(ctx: Contexto, guardada: Extraccion, error: unknown): Promise<Extraccion> {
  console.warn(`Material ${ctx.material.id}: sigo sin la pantalla del video. ${mensajeTecnico(error)}`)
  await actualizarMaterial(ctx.deps.db, ctx.material.id, { leer_pantalla: false })
  return guardada
}

/** Step 1: the text of the source, as parts. Kept in the store, so what a crash leaves behind is not read (or paid) twice. */
async function extraccionDe(ctx: Contexto): Promise<Limite | Extraccion> {
  const { almacen } = ctx.deps
  const k = claves(ctx.material.id)
  const guardada = await leerJson(almacen, k.partesOriginal, Extraccion)
  // Coni asked for the screen of a video that was only heard: the transcription is reused, the screen is new.
  if (guardada && !(ctx.material.leer_pantalla && guardada.pantalla === false)) return guardada
  let extraida: Limite | Extraccion
  try {
    extraida = await extraer(ctx)
  } catch (error) {
    if (!guardada || !laPantallaNoSeLeera(error)) throw error
    return seguirSinPantalla(ctx, guardada, error)
  }
  if ("limite" in extraida) return extraida
  await guardarJson(almacen, k.partesOriginal, extraida)
  return extraida
}

export function estimarFicha(partes: readonly Parte[]): number {
  const caracteres = Math.min(
    MAXIMO_CARACTERES_PARA_FICHA,
    partes.reduce((total, p) => total + p.texto.length, 0),
  )
  return redondear(
    costoClaude(
      {
        input_tokens: Math.ceil(caracteres / CARACTERES_POR_TOKEN) + TOKENS_FIJOS_FICHA,
        output_tokens: TOKENS_DE_SALIDA_FICHA,
      },
      MODELO_POR_TAREA.escribirFicha.modelo,
    ),
  )
}

async function existeFicha(db: Db, id: string): Promise<boolean> {
  const { data, error } = await db.from("fichas").select("material_id").eq("material_id", id).maybeSingle()
  if (error) throw falloDeBase("No pude leer la ficha", error)
  return data !== null
}

/** Step 2 for `estrategia`: the card, written once from the extracted text, and the material is ready. */
async function fichaDe(
  ctx: Contexto,
  partes: readonly Parte[],
  titulo: string | null,
): Promise<Limite | { limite: false }> {
  const { deps, material } = ctx
  const { nombre: autorDado } = await autorDelMaterial(deps.db, material.autor_id)
  if (!(await existeFicha(deps.db, material.id))) {
    const tituloDeFicha = material.titulo?.trim() || titulo || "Sin título"
    const pagado = await pagar(ctx, {
      archivo: `materiales/${material.id}/ficha.json`,
      proveedor: "anthropic",
      paso: "ficha",
      estimadoUsd: estimarFicha(partes),
      llamar: async () => {
        const f = await escribirFicha({
          cliente: deps.claude,
          titulo: tituloDeFicha,
          autor: autorDado,
          partes,
        })
        return { datos: f, realUsd: costoClaude(f.uso, MODELO_POR_TAREA.escribirFicha.modelo) }
      },
    })
    if (pagado.limite) return LIMITE
    const f = pagado.datos
    const { error } = await deps.db.from("fichas").insert({
      material_id: material.id,
      resumen: f.resumen,
      ideas_clave: f.ideasClave,
      citas: f.citas,
      fuente: {
        autor: f.fuente.autor ?? autorDado,
        anio: f.fuente.anio,
        enlace: f.fuente.enlace ?? material.origen_url,
      },
    })
    if (error) throw falloDeBase("No pude guardar la ficha", error)
  }
  await actualizarMaterial(deps.db, material.id, materialListo(material, titulo))
  return { limite: false }
}

/** What every ready material gets, whatever its role: no links to resolve, the original text as its text, the claim released. */
function materialListo(
  material: Material,
  titulo: string | null,
): Database["public"]["Tables"]["materiales"]["Update"] {
  return {
    estado: "listo",
    texto_clave: claves(material.id).textoOriginal,
    motivo_fallo: null,
    ...LIBRE,
    ...(material.titulo?.trim() || !titulo ? {} : { titulo }),
  }
}

/** Step 2 for the other roles: claims with characteristics, embedded and grouped into topics. */
async function afirmacionesDe(
  ctx: Contexto,
  original: Extraccion,
  idiomaConocido: string | null,
): Promise<Limite | { limite: false }> {
  const hechas = await afirmarMaterial(ctx, original.partes, original.pistas, original.descripcion ?? null)
  if ("limite" in hechas && hechas.limite) return LIMITE
  const idioma = idiomaConocido ?? ("idioma" in hechas ? hechas.idioma : null)
  await actualizarMaterial(ctx.deps.db, ctx.material.id, {
    ...materialListo(ctx.material, original.titulo),
    ...(idioma ? { idioma_original: idioma } : {}),
  })
  return { limite: false }
}

/**
 * What the steps after the extraction will cost: the card for `estrategia`, and for every other role one claim
 * request per chunk plus the embeddings, and the voice step when two or more speakers talk (change 5b-2).
 * Over-estimates, like the reservations.
 */
export function estimarCostoRestante(partes: readonly Parte[], rol: string): number {
  if (rol === "estrategia") return estimarFicha(partes)
  return redondear(
    estimarAfirmaciones(partes) + (tieneVoces(partes) ? estimarVoces(hablantesDistintos(partes).length) : 0),
  )
}

export { ESTIMADO_POR_TRAMO_USD } from "@/lib/ingesta/afirmar"
export { estimarLectura } from "@/lib/ingesta/estimar-lectura"

/**
 * Every material gets what the rest will cost, right after the extraction and before the paid steps, and the run goes
 * on: the Biblioteca says it while it works (spec 2026-11-06, decisions 1 and 2). Runaway spend is held by the spend
 * alarm and the hard limit, not by a stop here.
 */
async function anotarEstimado(ctx: Contexto, original: Extraccion): Promise<void> {
  await actualizarMaterial(ctx.deps.db, ctx.material.id, {
    costo_estimado_usd: estimarCostoRestante(original.partes, ctx.material.rol),
  })
}

/** The two-letter code the extraction reported, or the one the stopwords make clear; null when neither does. */
function idiomaDeLaFuente(original: Extraccion): string | null {
  const dicho = original.idioma ?? idiomaPorHeuristica(original.partes)
  return dicho && /^[a-z]{2}$/.test(dicho) ? dicho : null
}

async function procesar(ctx: Contexto): Promise<ResultadoProcesar> {
  const { deps, material } = ctx
  const original = await extraccionDe(ctx)
  if ("limite" in original) return detenidoPorLimite(ctx)
  // A long extraction (an hour of audio, many images) may leave too little for what follows: the voices step and the
  // first chunk of claims (or the card) are two Claude calls; each further chunk checks again before paying.
  exigirTiempo(ctx, 2 * LLAMADA_A_CLAUDE_MS)
  await anotarEstimado(ctx, original)
  await guardarTexto(deps.almacen, claves(material.id).textoOriginal, renderizarPartes(original.partes))
  const idioma = idiomaDeLaFuente(original)
  if (idioma) await actualizarMaterial(deps.db, material.id, { idioma_original: idioma })
  const terminado =
    material.rol === "estrategia"
      ? await fichaDe(ctx, original.partes, original.titulo)
      : await afirmacionesDe(ctx, original, idioma)
  if (terminado.limite) return detenidoPorLimite(ctx)
  return { resultado: "listo" }
}

/**
 * The month's limit stops the run without failing it: the material waits as it is, with the reason, and Reintentar
 * picks it up after she reactivates. No provider is called; Coni is told once a month.
 */
async function detenidoPorLimite(ctx: Contexto): Promise<ResultadoProcesar> {
  await actualizarMaterial(ctx.deps.db, ctx.material.id, { motivo_fallo: TEXTO_LIMITE, ...LIBRE })
  await avisarLimite(ctx.deps, ctx.deps.ahora())
  return { resultado: "limite" }
}

/**
 * Turns an uploaded material into a card (`estrategia`) or into claims grouped in topics (every other role). Idempotent: a ready material is left alone, and
 * what a crashed run already paid for (transcription, vision, claims, embeddings, card) is read back from the store.
 * A final error (nothing to read, a refused link) marks the material failed; any other error goes up so Trigger.dev
 * retries, and the `onFailure` hook marks it failed only once the retries are over.
 */
export async function procesarMaterial(deps: DepsProcesar, materialId: string): Promise<ResultadoProcesar> {
  const leido = await leerMaterial(deps.db, materialId)
  const resultado = await procesarLeido(deps, materialId, leido)
  if (leido?.lote_id && !SIN_TERMINAR.has(resultado.resultado)) await terminarLote(deps.db, leido.lote_id)
  return resultado
}

/** The material still has work ahead, here or in another run, so its folder cannot have ended. */
const SIN_TERMINAR: ReadonlySet<ResultadoProcesar["resultado"]> = new Set(["en_curso", "sigue", "en_pausa"])

async function procesarLeido(
  deps: DepsProcesar,
  materialId: string,
  leido: Material | null,
): Promise<ResultadoProcesar> {
  // Deleted, or marked with «Deshacer»: finished without error, nothing more spent (spec decision 5).
  if (leido === null) return { resultado: "borrado" }
  if (leido.borrar_desde !== null) return soltarPorBorrado(deps, materialId)
  if (leido.estado === "listo") return { resultado: "ya_listo" }
  // A late run (a retry that outlived a failure) must not revive a material that already failed: retrying it sets
  // it back to procesando first.
  if (leido.estado === "fallido") return { resultado: "fallido", motivo: leido.motivo_fallo ?? MOTIVO_GENERICO }
  // Before taking it: taking clears the reason, and a queued run of a paused folder must leave no trace.
  if (leido.lote_id && !(await loteEnMarcha(deps.db, materialId))) return detenidoPorLote(deps, materialId)
  const material = await tomarMaterial(deps, materialId)
  if (!material) return { resultado: "en_curso" }
  try {
    return await procesar({ deps, material })
  } catch (error) {
    if (error instanceof MaterialBorrado || !(await existeMaterial(deps.db, materialId))) {
      return soltarPorBorrado(deps, materialId)
    }
    if (error instanceof LoteDetenido) return detenidoPorLote(deps, materialId)
    if (error instanceof SigueEnOtraCorrida) return seguirEnOtraCorrida(deps, materialId)
    const motivo = motivoDefinitivo(error)
    if (motivo === null) throw error
    await marcarFallido(deps.db, materialId, motivo)
    return { resultado: "fallido", motivo }
  }
}

/** The folder is paused: the material waits with the reason. If she went on while this run was stopping, a new run takes it. */
async function detenidoPorLote(deps: DepsProcesar, id: string): Promise<ResultadoProcesar> {
  if (await soltarDeLote(deps.db, id, deps.corrida)) return { resultado: "en_pausa" }
  await deps.seguir(id)
  return { resultado: "sigue" }
}

/**
 * Releases this run's claim, then starts the next run: in that order, so the new run can take the material. If
 * starting it fails, the error goes up and Trigger.dev retries this run, which takes the free material again.
 * `corrida_desde` keeps the time of the hand-off: if the new run never starts, the dead-run rescue finds it.
 */
async function seguirEnOtraCorrida(deps: DepsProcesar, id: string): Promise<{ resultado: "sigue" }> {
  const { error } = await deps.db
    .from("materiales")
    .update({ corrida_id: null, corrida_desde: deps.ahora() })
    .eq("id", id)
    .eq("estado", "procesando")
    .eq("corrida_id", deps.corrida)
  if (error) throw falloDeBase("No pude soltar el material para la corrida siguiente", error)
  await deps.seguir(id)
  return { resultado: "sigue" }
}

/**
 * Takes the material for this run: only when it is still processing and nobody holds it, this run already does (a
 * retry of the same run), or the holder is gone (its claim is older than the task can last). Null when another run has it.
 */
async function tomarMaterial(deps: DepsProcesar, id: string): Promise<Material | null> {
  const { data, error } = await deps.db
    .from("materiales")
    .update({ corrida_id: deps.corrida, corrida_desde: deps.ahora(), motivo_fallo: null })
    .eq("id", id)
    .eq("estado", "procesando")
    .or(corridaQuePuedoTomar(deps))
    .select("*")
    .maybeSingle()
  if (error) throw falloDeBase("No pude tomar el material", error)
  return data
}
