import { extname } from "node:path"
import type Anthropic from "@anthropic-ai/sdk"
import type { SupabaseClient } from "@supabase/supabase-js"
import { z } from "zod"
import { hablantesDistintos } from "@/lib/dominio/biblioteca/voces"
import { idDeVideo } from "@/lib/dominio/biblioteca/youtube"
import { FallaDeConfiguracion } from "@/lib/dominio/falla"
import { afirmarMaterial, autorDelMaterial, estimarAfirmaciones } from "@/lib/ingesta/afirmar"
import {
  extraerArticulo,
  extraerDocx,
  extraerPdf,
  extraerTexto,
  type PaginaExtraida,
  SinTexto,
} from "@/lib/ingesta/extraer"
import { MaterialNoProcesable, MOTIVO_GENERICO, marcarFallido, motivoDefinitivo } from "@/lib/ingesta/falla-material"
import {
  buscarFfmpegBasico,
  deduplicarFotogramas,
  extraerFotogramas,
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
import { transcribirConGemini } from "@/lib/ingesta/gemini"
import { idiomaPorHeuristica } from "@/lib/ingesta/idioma"
import { partesDeTranscripcionDeYoutube } from "@/lib/ingesta/limpiar-transcripcion-youtube"
import { extraerAudio, imagenAJpeg, sondearMedio } from "@/lib/ingesta/medios"
import { Parte, PistaDeHablante } from "@/lib/ingesta/partes"
import { exigirTiempo, LLAMADA_A_CLAUDE_MS, SigueEnOtraCorrida } from "@/lib/ingesta/presupuesto-de-corrida"
import { descargarEnlace, type FetchDeEnlace, type Resolver } from "@/lib/ingesta/red-segura"
import { renderizarPartes } from "@/lib/ingesta/texto-material"
import { estimarVoces, tieneVoces } from "@/lib/ingesta/voces"
import { avisarLimite, TEXTO_LIMITE } from "@/lib/presupuesto/limite"
import type { Almacen } from "@/lib/proveedores/almacen"
import {
  costoClaude,
  escribirFicha,
  leerTextoEnImagenes,
  MODELO_POR_TAREA,
  type TextoLeido,
} from "@/lib/proveedores/anthropic"
import type { Notificador } from "@/lib/proveedores/avisos"
import { estimarCostoTranscripcion, transcribir } from "@/lib/proveedores/elevenlabs"
import { estimarGemini, RechazoDeVideoDeGemini } from "@/lib/proveedores/gemini"
import { leerVideo, MOTIVO_ENLACE_NO_RECONOCIDO } from "@/lib/proveedores/youtube"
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
  /** DNS, injected so the SSRF guard can be tested without a network. */
  resolver: Resolver
  claude: Anthropic
  /** Read only when there is audio to transcribe, so a PDF does not need the key. */
  llaveElevenlabs: () => Promise<string>
  /** The Voyage key (env `VOYAGE_API_KEY`); without it the claims are left without a vector and maintenance embeds them. */
  llaveVoyage?: () => string | undefined
  /** Change 5c: env `GEMINI_API_KEY` and `YOUTUBE_API_KEY`, read only for a YouTube link without a pasted transcript. */
  llaveGemini?: () => string | undefined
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

/** The task's `maxDuration` (1800 s) plus a margin: a claim older than this belongs to a run that is gone. */
export const VIGENCIA_DE_CORRIDA_SEGUNDOS = 1800 + 300
const SEGUNDOS_MAXIMOS_DE_VIDEO = 4 * 3600
export const MOTIVO_VIDEO_LARGO = "Este video dura más de 4 horas. Pega la transcripción o súbelo en partes."
const MOTIVO_SIN_ACCESO = "El link pide iniciar sesión o no tiene texto: sube el texto o el archivo"
const REDES_QUE_NO_SE_ABREN = ["instagram.com", "tiktok.com"]
const ANFITRIONES_DE_YOUTUBE = ["youtube.com", "youtu.be", "youtube-nocookie.com"]
const IMAGENES_POR_LOTE = 20
const SEGUNDOS_ENTRE_FOTOGRAMAS = 1

// Costs are over-estimated on purpose when reserving; the real cost replaces them on confirming.
const TOKENS_FIJOS_FICHA = 1_500
const TOKENS_DE_SALIDA_FICHA = 2_500
const CARACTERES_POR_TOKEN = 3
const MAXIMO_CARACTERES_PARA_FICHA = 120_000
const TOKENS_POR_IMAGEN = 1_600
const TOKENS_DE_SALIDA_POR_IMAGEN = 300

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
  /** Change 5c: what Gemini said about each speaker, for the voices step. */
  pistas: z.array(PistaDeHablante).optional(),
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

const TIPO_DE_AUDIO: Record<string, string> = { mp3: "audio/mpeg", m4a: "audio/mp4", wav: "audio/wav" }

/** Scribe on the audio of `bytes`; null when there is no speech track to read (no audio stream). */
async function transcribirAudio(
  ctx: Contexto,
  entrada: { bytes: Uint8Array; esVideo: boolean; tipo: string },
): Promise<Limite | { limite: false; voz: Voz | null }> {
  const { deps } = ctx
  const archivo = claves(ctx.material.id).transcripcion
  const previo = await pagadoAntes(ctx, archivo, Voz)
  if (previo) return { limite: false, voz: previo }
  const ffmpeg = await ffmpegDe(deps)
  const info = await sondearMedio({ ffmpeg, bytes: entrada.bytes })
  if (!info.conAudio) return { limite: false, voz: null }
  const audio = entrada.esVideo ? await extraerAudio({ ffmpeg, video: entrada.bytes }) : entrada.bytes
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
        tipo: entrada.esVideo ? "audio/mpeg" : entrada.tipo,
      }),
      realUsd: costo,
    }),
  })
  return pagado.limite ? LIMITE : { limite: false, voz: pagado.datos }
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

export function estimarLectura(imagenes: number): number {
  return redondear(
    costoClaude(
      {
        input_tokens: 800 + TOKENS_POR_IMAGEN * imagenes,
        output_tokens: 150 + TOKENS_DE_SALIDA_POR_IMAGEN * imagenes,
      },
      MODELO_POR_TAREA.leerTextoEnImagenes.modelo,
    ),
  )
}

/** Claude vision over the images in batches of 20, each batch reserved, paid and kept on its own. */
async function leerImagenes(
  ctx: Contexto,
  paso: "pantalla" | "imagen",
  imagenes: readonly { id: string; jpeg: Uint8Array }[],
): Promise<Limite | { limite: false; lecturas: TextoLeido[] }> {
  const lecturas: TextoLeido[] = []
  for (let desde = 0, n = 0; desde < imagenes.length; desde += IMAGENES_POR_LOTE, n++) {
    const lote = imagenes.slice(desde, desde + IMAGENES_POR_LOTE)
    const archivo = claves(ctx.material.id).lectura(paso, n)
    const previo = await pagadoAntes(ctx, archivo, Lecturas)
    if (previo) {
      lecturas.push(...previo)
      continue
    }
    const pagado = await pagar(ctx, {
      archivo,
      proveedor: "anthropic",
      paso,
      estimadoUsd: estimarLectura(lote.length),
      llamar: async () => {
        const r = await leerTextoEnImagenes({ cliente: ctx.deps.claude, imagenes: lote })
        return { datos: r.lecturas, realUsd: costoClaude(r.uso, MODELO_POR_TAREA.leerTextoEnImagenes.modelo) }
      },
    })
    if (pagado.limite) return LIMITE
    lecturas.push(...pagado.datos)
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

/** Speech runs about 15 characters a second; the estimate before Gemini assumes two voices talking all along. */
const CARACTERES_POR_SEGUNDO = 15
const SEGUNDOS_POR_PARTE_SUPUESTA = 30
const HABLANTES_SUPUESTOS = 2

/**
 * Change 5c: what a YouTube video read by Gemini will cost before anything is paid: Gemini at the date's price plus the
 * card, or the claims and the voices, of a transcription as long as the video. Over-estimates, like the reservations.
 */
export function estimarAntesDeGemini(segundos: number, rol: string, fecha: Date): number {
  const supuestas: Parte[] = []
  for (let segundo = 0, n = 0; segundo < segundos; segundo += SEGUNDOS_POR_PARTE_SUPUESTA, n++) {
    const hasta = Math.min(segundo + SEGUNDOS_POR_PARTE_SUPUESTA, segundos)
    supuestas.push({
      texto: "x".repeat((hasta - segundo) * CARACTERES_POR_SEGUNDO),
      ubicacion: { segundo, hasta, hablante: `Hablante ${(n % HABLANTES_SUPUESTOS) + 1}`, pista: "voz" },
    })
  }
  return redondear(estimarGemini(segundos, fecha) + estimarCostoRestante(supuestas, rol))
}

/**
 * Change 5e: what `probar-atribucion` pays for a YouTube video before anything is paid: only Gemini and the voices,
 * under the same assumptions as `estimarAntesDeGemini`; it never extracts claims. Over-estimates, like the reservations.
 */
export function estimarTranscripcionYVoces(segundos: number, fecha: Date): number {
  return redondear(estimarGemini(segundos, fecha) + estimarVoces(HABLANTES_SUPUESTOS))
}

function exigirLlave(leer: (() => string | undefined) | undefined, nombre: string): string {
  const llave = leer?.()
  if (!llave) throw new FallaDeConfiguracion(`Falta ${nombre} en este ambiente de Trigger.dev.`)
  return llave
}

/** Change 5c: a YouTube link without a pasted transcript. The Data API is read (free) before Gemini is paid. */
async function extraerConGemini(ctx: Contexto, enlace: string): Promise<Limite | Extraccion> {
  const { deps, material } = ctx
  const id = idDeVideo(enlace)
  if (!id) throw new MaterialNoProcesable(MOTIVO_ENLACE_NO_RECONOCIDO)
  const llaveGemini = exigirLlave(deps.llaveGemini, "GEMINI_API_KEY")
  const llaveYoutube = exigirLlave(deps.llaveYoutube, "YOUTUBE_API_KEY")
  const video = await leerVideo({ llave: llaveYoutube }, id)
  if (video.segundos > SEGUNDOS_MAXIMOS_DE_VIDEO) throw new MaterialNoProcesable(MOTIVO_VIDEO_LARGO)
  await actualizarMaterial(deps.db, material.id, {
    costo_estimado_usd: estimarAntesDeGemini(video.segundos, material.rol, new Date(deps.ahora())),
  })
  const r = await transcribirConGemini(ctx, { llave: llaveGemini, idVideo: id, segundos: video.segundos })
  if (r.limite) return LIMITE
  return { titulo: video.titulo.trim() || null, partes: r.partes, pistas: r.pistas }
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
    // Third-party video: it is never downloaded. A pasted transcript wins (5a); otherwise Gemini watches it (5c).
    if (material.texto_pegado) {
      const partes = partesDeTranscripcionDeYoutube(material.texto_pegado)
      // Only clocks, cards or sound labels: nothing was said, as before 5a.
      if (partes.length === 0) throw new SinTexto()
      return { titulo: null, partes }
    }
    return extraerConGemini(ctx, material.origen_url)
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

async function extraerAudioDeMaterial(ctx: Contexto): Promise<Limite | Extraccion> {
  const { bytes, clave } = await bajarArchivo(ctx, ctx.material.archivo_clave, "audio")
  const r = await transcribirAudio(ctx, {
    bytes,
    esVideo: false,
    tipo: TIPO_DE_AUDIO[extensionDe(clave)] ?? "audio/mpeg",
  })
  if (r.limite) return LIMITE
  const partes = aPartesDeVoz(r.voz)
  if (partes.length === 0) throw new SinTexto()
  return { titulo: null, idioma: r.voz?.idioma, partes }
}

async function extraerVideo(ctx: Contexto): Promise<Limite | Extraccion> {
  const { deps, material } = ctx
  const { bytes } = await bajarArchivo(ctx, material.archivo_clave, "video")
  const voz = await transcribirAudio(ctx, { bytes, esVideo: true, tipo: "audio/mpeg" })
  if (voz.limite) return LIMITE
  const ffmpeg = await ffmpegDe(deps)
  const fotogramas = await deduplicarFotogramas(
    await extraerFotogramas(bytes, { cadaSegundos: SEGUNDOS_ENTRE_FOTOGRAMAS, ffmpeg }),
    { ffmpeg },
  )
  const pantalla = await leerImagenes(
    ctx,
    "pantalla",
    fotogramas.map((f) => ({ id: String(f.segundo), jpeg: f.jpeg })),
  )
  if (pantalla.limite) return LIMITE
  const lineas = unirLineasDePantalla(pantalla.lecturas.map((l) => ({ segundo: Number(l.id), texto: l.texto })))
  const partes: Parte[] = [
    ...aPartesDeVoz(voz.voz),
    ...lineas.map((l): Parte => ({ texto: l.texto, ubicacion: { segundo: l.desde, pista: "pantalla" } })),
  ]
  if (partes.length === 0) throw new MaterialNoProcesable("No encontré voz ni texto en el video")
  return { titulo: null, idioma: voz.voz?.idioma ?? idiomaMasFrecuente(pantalla.lecturas), partes }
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
  const imagenes: { id: string; jpeg: Uint8Array }[] = []
  for (const { orden, clave } of archivos) {
    const bytes = await ctx.deps.almacen.bajar(clave)
    imagenes.push({ id: String(orden), jpeg: await imagenAJpeg({ ffmpeg, bytes, extension: extensionDe(clave) }) })
  }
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
    const { bytes } = await bajarArchivo(ctx, material.archivo_clave, "video")
    const voz = await transcribirAudio(ctx, { bytes, esVideo: true, tipo: "audio/mpeg" })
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

/** Step 1: the text of the source, as parts. Kept in the store, so what a crash leaves behind is not read (or paid) twice. */
async function extraccionDe(ctx: Contexto): Promise<Limite | Extraccion> {
  const { almacen } = ctx.deps
  const k = claves(ctx.material.id)
  const guardada = await leerJson(almacen, k.partesOriginal, Extraccion)
  if (guardada) return guardada
  const extraida = await extraer(ctx)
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
  const hechas = await afirmarMaterial(ctx, original.partes, original.pistas)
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
  // A long extraction (Gemini windows, an hour of audio) may leave too little for what follows: the voices step and the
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
  // Deleted, or marked with «Deshacer»: finished without error, nothing more spent (spec decision 5).
  if (leido === null) return { resultado: "borrado" }
  if (leido.borrar_desde !== null) return soltarPorBorrado(deps, materialId)
  if (leido.estado === "listo") return { resultado: "ya_listo" }
  // A late run (a retry that outlived a failure) must not revive a material that already failed: retrying it sets
  // it back to procesando first.
  if (leido.estado === "fallido") return { resultado: "fallido", motivo: leido.motivo_fallo ?? MOTIVO_GENERICO }
  const material = await tomarMaterial(deps, materialId)
  if (!material) return { resultado: "en_curso" }
  try {
    return await procesar({ deps, material })
  } catch (error) {
    if (error instanceof MaterialBorrado || !(await existeMaterial(deps.db, materialId))) {
      return soltarPorBorrado(deps, materialId)
    }
    if (error instanceof SigueEnOtraCorrida) return seguirEnOtraCorrida(deps, materialId)
    const motivo = motivoDefinitivo(error)
    if (motivo === null) throw error
    await marcarFallido(deps.db, materialId, motivo)
    // Coni reads that Gemini could not read the video; WAV gets what the API said, to tell a video from a bug of ours.
    if (error instanceof RechazoDeVideoDeGemini) {
      await deps.avisos.aWav("Gemini rechazó un video", [`Material: ${materialId}`, error.detalle].join("\n"))
    }
    return { resultado: "fallido", motivo }
  }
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
    .update({ corrida_id: deps.corrida, corrida_desde: deps.ahora() })
    .eq("id", id)
    .eq("estado", "procesando")
    .or(corridaQuePuedoTomar(deps))
    .select("*")
    .maybeSingle()
  if (error) throw falloDeBase("No pude tomar el material", error)
  return data
}
