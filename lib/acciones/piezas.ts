import type { SupabaseClient } from "@supabase/supabase-js"
import { laminasAJson, leerCarruselVigente, leerVersion, leerVersionVigente } from "@/lib/datos/carrusel"
import { leerInstagramConectado, leerPresupuesto } from "@/lib/datos/pantallas"
import { exigirSinPausa } from "@/lib/datos/pausas"
import { cambiosDesdePieza, piezaDesdeFila } from "@/lib/datos/piezas"
import {
  actualizarPieza,
  type CambiosDePieza,
  type FilaDePieza,
  leerIdea,
  leerPieza,
  leerProduccion,
  leerPublicaciones,
  revisionAJson,
} from "@/lib/datos/repositorio"
import { leerRespaldo } from "@/lib/datos/respaldo"
import { esJuicioDeClaude, leerRevision } from "@/lib/datos/revision"
import { MAXIMO_DEL_PEDIDO, TEXTO_SIN_CAMBIOS_DE_TEXTO } from "@/lib/dominio/carrusel"
import { canonicos, destinosValidos, esDestino, resumenDePublicaciones } from "@/lib/dominio/destinos"
import { aplicarCambioDeDiseno, type CambioDeDiseno, DisenoInvalido } from "@/lib/dominio/diseno-carrusel"
import { enlaceDeInstagram } from "@/lib/dominio/enlace-instagram"
import { enlaceDeLinkedIn } from "@/lib/dominio/enlace-linkedin"
import {
  ArtefactoCambio,
  type Estado,
  type Evento,
  instanteEstricto,
  MARGEN_DE_RELOJ_MS,
  piezaTrabajando,
  restoDeVentana,
  TEXTO_DESHACER_TARDE,
  type TipoDePieza,
  TransicionInvalida,
  transicionar,
  VENTANA_DESHACER_MS,
} from "@/lib/dominio/estados"
import { Falla } from "@/lib/dominio/falla"
import { ANTICIPACION_MINIMA_MS, MOTIVOS_DE_HORA } from "@/lib/dominio/fechas"
import { esReintentoDeFirma } from "@/lib/dominio/firma-repetida"
import { MAXIMO_DE_IDEAS } from "@/lib/dominio/ideas"
import { cuantasAlcanzan } from "@/lib/dominio/lote"
import { hashPuerta1, hashTextoDeCarrusel, hashTextoDePuerta2 } from "@/lib/dominio/puertas"
import { ajenoDelRespaldo, huellaDeRespaldo } from "@/lib/dominio/respaldo"
import {
  type Hallazgo,
  hallazgosDeLaAprobacion,
  MAXIMO_TEXTO_LINKEDIN,
  pideLineasDeAyuda,
  revisarGuion,
  revisarLinkedinSiHay,
  sinLinkedin,
} from "@/lib/dominio/revision"
import { vozDelGuion } from "@/lib/dominio/voz"
import { TEXTO_LIMITE } from "@/lib/presupuesto/limite"
import { ESTIMADO_POR_GUION_USD } from "@/lib/produccion/comun"
import { huellaDelGuion, TEXTO_SIN_VOZ } from "@/lib/produccion/voz"
import { type AvatarElegible, type ConfigElevenlabs, leerConfigProduccion } from "@/lib/proveedores/config"
import type { Database } from "@/lib/supabase/database.types"
import { claveArmar, claveGrabar, claveProducir, claveVoz, type Disparos } from "./disparos"
import { aResultado, type Resultado } from "./resultado"

type Db = SupabaseClient<Database>

export interface DepsAcciones {
  /** Coni's session client: the database records who approved from it, and row level security applies. */
  db: Db
  disparar: Disparos
  ahora: () => string
}

// Instagram's limit for a caption.
export const MAXIMO_DEL_TEXTO = 2200

/** The screen she is looking at is not the piece any more (somebody, or a task, wrote to it meanwhile). */
class PantallaVencida extends Falla {
  constructor() {
    super("Esta pieza cambió mientras la mirabas. Vuelve a abrirla.")
    this.name = "PantallaVencida"
  }
}

async function leerObligatoria(db: Db, piezaId: string): Promise<FilaDePieza> {
  const fila = await leerPieza(db, piezaId)
  if (!fila) throw new Falla("No encuentro esa pieza.")
  return fila
}

function exigirVersion(fila: FilaDePieza, versionVista: number, error: Falla = new PantallaVencida()): void {
  if (fila.version !== versionVista) throw error
}

/**
 * The version check of a signature (change 28b). Her screen may send the same signature twice when the first answer
 * got lost on the network: that call finds the row one version on, in the state the signature leaves and holding what
 * this call would sign, and answers as signed instead of «Esto cambió». Anything else is a real change and is refused.
 * True means "already signed, answer ok with the stored version"; false means "the version matches, go on and sign".
 */
async function yaFirmada(
  fila: FilaDePieza,
  versionVista: number,
  estadoFirmado: Estado,
  mismaFirma: () => boolean | Promise<boolean>,
): Promise<boolean> {
  if (fila.version === versionVista) return false
  if (esReintentoDeFirma(fila, versionVista, estadoFirmado) && (await mismaFirma())) return true
  throw new ArtefactoCambio()
}

/**
 * What blocks an approval. The findings of the LinkedIn text count only when that text is part of what is approved
 * (gate 2 with LinkedIn chosen): gate 1 is about the script and the caption.
 */
function exigirRevisionLimpia(fila: FilaDePieza, { linkedin }: { linkedin: boolean }): void {
  const bloqueante = hallazgosDeLaAprobacion(leerRevision(fila.revision), { linkedin }).find(
    (hallazgo) => hallazgo.tipo === "bloquea",
  )
  if (bloqueante) throw new Falla(`Todavía no puedes aprobar. ${bloqueante.mensaje}`)
}

const INSTAGRAM_SALE_SOLO = "Instagram está conectado: este reel sale solo a la hora aprobada."
const LINKEDIN_SALE_SOLO = "LinkedIn está conectado: este reel sale solo a la hora aprobada."
const LINKEDIN_EN_DUDA =
  "LinkedIn puede haber publicado este video. Espera mi aviso para revisarlo en tu perfil antes de subirlo."
const DESTINO_YA_NO_ESPERA = "Ese destino ya no está esperando que lo subas."
const TEXTO_PEDIDO_VACIO = "Escribe en una frase qué quieres cambiar."
const TEXTO_PEDIDO_LARGO = `Escríbelo en ${MAXIMO_DEL_PEDIDO} caracteres o menos.`
const AVISO_CAMBIO_DE_CARRUSEL =
  "Pedí el cambio, pero el carrusel nuevo tarda en partir. Si no avanza, vuelve a intentarlo."

const TEXTO_DISENO_SIN_CAMBIO = "Eso ya está así."

function traducir(error: unknown): unknown {
  if (error instanceof Falla || !(error instanceof Error)) return error
  // The database enforces the same rules as the screen; these are the two a race can reach.
  if (error.message.includes("revision_bloquea")) {
    return new Falla("Todavía no puedes aprobar: la revisión tiene algo que corregir.")
  }
  if (error.message.includes("version_desfasada")) return new PantallaVencida()
  // Two screens marked the same destination, or the piece left the upload steps: what she sees is out of date.
  if (error.message.includes("destino_no_pendiente")) return new Falla(DESTINO_YA_NO_ESPERA)
  if (error.message.includes("estado_no_marcable")) return new PantallaVencida()
  if (error.message.includes("instagram_se_publica_solo")) return new Falla(INSTAGRAM_SALE_SOLO)
  if (error.message.includes("linkedin_se_publica_solo")) return new Falla(LINKEDIN_SALE_SOLO)
  if (error.message.includes("linkedin_envio_en_duda")) return new Falla(LINKEDIN_EN_DUDA)
  // A version written while she read (amendment 4), the fourth request, or a sentence the database refused.
  if (error.message.includes("carrusel_no_coincide")) return new ArtefactoCambio()
  if (error.message.includes("sin_cambios_de_texto")) return new Falla(TEXTO_SIN_CAMBIOS_DE_TEXTO)
  if (error.message.includes("pedido_invalido")) return new Falla(TEXTO_PEDIDO_VACIO)
  if (error.message.includes("estado_no_cambiable")) return new PantallaVencida()
  if (error.message.includes("diseno_invalido")) return new DisenoInvalido()
  if (error.message.includes("diseno_sin_cambio")) return new Falla(TEXTO_DISENO_SIN_CAMBIO)
  return error
}

/** The optimistic-lock write: null from the repository means the piece moved on since it was read. */
async function guardar(db: Db, fila: FilaDePieza, cambios: CambiosDePieza): Promise<FilaDePieza> {
  try {
    const guardada = await actualizarPieza(db, fila.id, fila.version, cambios)
    if (!guardada) throw new PantallaVencida()
    return guardada
  } catch (error) {
    throw traducir(error)
  }
}

async function guardarEvento(db: Db, fila: FilaDePieza, evento: Evento, extra: CambiosDePieza = {}) {
  const { pieza } = transicionar(piezaDesdeFila(fila), evento)
  return guardar(db, fila, { ...cambiosDesdePieza(pieza), ...extra })
}

/**
 * Starts a run after the piece was saved. The approval already stands, so a failure to start is logged and shown to
 * Coni as a warning rather than as a failed approval; `mantenimiento` hands a render that never started back to her.
 */
async function iniciar(
  nombre: string,
  arrancar: () => Promise<void>,
  aviso: string,
): Promise<{ advertencia?: string }> {
  try {
    await arrancar()
    return {}
  } catch (error) {
    console.error(`No pude iniciar ${nombre}`, error)
    return { advertencia: aviso }
  }
}

const AVISO_GRABACION = "Quedó aprobado, pero la grabación tarda en partir. Si no avanza, te aviso."

const AVISO_ARMADO = "Quedó firmado, pero las láminas tardan en armarse. Si no avanzan, te aviso."

/** Starts the render of the carousel's latest version; a failure to start is a warning, the sweep is the net. */
async function iniciarArmado(deps: DepsAcciones, fila: FilaDePieza, aviso: string) {
  const carrusel = await leerCarruselVigente(deps.db, fila.id)
  if (!carrusel) throw new Error(`La pieza ${fila.id} va a armarse sin carrusel.`)
  return iniciar(
    "armar-carrusel",
    () => deps.disparar.armar(fila.id, claveArmar(fila.id, carrusel.id, fila.intento)),
    aviso,
  )
}

/** The undo window plus the clock margin: the render starts once Coni can no longer take the signature back. */
const RETRASO_DE_GRABACION = `${(VENTANA_DESHACER_MS + MARGEN_DE_RELOJ_MS) / 1000}s` as const

const TEXTO_VOZ_AJENA = "Tu voz no corresponde al guion actual. Prepárala antes de firmar."

/**
 * The voice she heard has to be a take of this exact script with the configured voice (design 2026-10-15,
 * decision 4).
 */
function exigirVozDelGuion(fila: FilaDePieza, guion: string, elevenlabs: ConfigElevenlabs): void {
  const voz = vozDelGuion({ audioId: fila.audio_id, piezaId: fila.id, huella: huellaDelGuion(guion, elevenlabs) })
  if (voz === null) throw new Falla(TEXTO_VOZ_AJENA)
}

function exigirLoteDeIdeas(ideaIds: readonly string[]): void {
  if (ideaIds.length === 0 || ideaIds.length > MAXIMO_DE_IDEAS || new Set(ideaIds).size !== ideaIds.length) {
    throw new Falla(`Elige entre una y ${MAXIMO_DE_IDEAS} ideas distintas.`)
  }
}

const TEXTO_NO_DISPONIBLE = "Una de esas ideas ya no está disponible. Vuelve a elegir."
const TEXTO_SIN_EMPEZAR = "No pude empezar a escribir el guion. Inténtalo de nuevo en unos minutos."

/**
 * What became of one idea of a batch. `empezada`: its piece exists and its script is on its way. `con_aviso`: its
 * piece exists but the script did not start; the piece says so on Inicio, where she retries it. `devuelta`: its piece
 * could not be created and the idea is back in the bank. `no_disponible`: another device took it first.
 */
export type InicioDeIdea =
  | { ideaId: string; tipo: "empezada"; piezaId: string }
  | { ideaId: string; tipo: "con_aviso"; piezaId: string }
  | { ideaId: string; tipo: "devuelta" }
  | { ideaId: string; tipo: "no_disponible" }

/**
 * Claims every idea and starts its script, in the order given; every script then goes to its own gate 1. One idea
 * failing never undoes or hides the ones already started: each one says what became of it.
 */
async function empezarIdeas(deps: DepsAcciones, ideaIds: readonly string[]): Promise<InicioDeIdea[]> {
  const { data: ideas, error } = await deps.db
    .from("ideas")
    .select("id, gancho, estado")
    .in("id", [...ideaIds])
  if (error) throw new Error(`No pude leer las ideas: ${error.message}`, { cause: error })
  if (ideas.length !== ideaIds.length || ideas.some((idea) => idea.estado !== "idea")) {
    throw new Falla(TEXTO_NO_DISPONIBLE)
  }

  const resultados: InicioDeIdea[] = []
  for (const id of ideaIds) {
    const idea = ideas.find((candidata) => candidata.id === id)
    resultados.push(idea ? await empezarPieza(deps, idea) : { ideaId: id, tipo: "no_disponible" })
  }
  return resultados
}

export function elegirIdeas(deps: DepsAcciones, ideaIds: readonly string[]): Promise<Resultado<{ piezas: string[] }>> {
  return aResultado("elegirIdeas", async () => {
    exigirLoteDeIdeas(ideaIds)
    const resultados = await empezarIdeas(deps, ideaIds)
    const fallida = resultados.find((resultado) => resultado.tipo !== "empezada")
    // Inicio keeps its single message; the pieces that did start are on Inicio after the refresh.
    if (fallida?.tipo === "con_aviso") throw new Falla(TEXTO_SIN_EMPEZAR)
    if (fallida) throw new Falla(TEXTO_NO_DISPONIBLE)
    return { piezas: resultados.flatMap((resultado) => ("piezaId" in resultado ? [resultado.piezaId] : [])) }
  })
}

export type LoteElegido = { tipo: "empezadas"; resultados: InicioDeIdea[] } | { tipo: "alcanza"; cuantas: number }

/**
 * "Hacer los guiones (N)" on Ideas (decision 23): the month's limit is checked for the whole batch first. When it covers
 * fewer, nothing starts and she is told how many fit; she asks again for those. The reservation inside the writer
 * stays the real guard (amendment A2).
 */
export function elegirLote(deps: DepsAcciones, ideaIds: readonly string[]): Promise<Resultado<LoteElegido>> {
  return aResultado("elegirLote", async (): Promise<LoteElegido> => {
    exigirLoteDeIdeas(ideaIds)
    const presupuesto = await leerPresupuesto(deps.db, Date.parse(deps.ahora()))
    const alcanza = cuantasAlcanzan({
      limite: presupuesto.limite,
      usado: presupuesto.usado,
      estimadoPorGuion: ESTIMADO_POR_GUION_USD,
      pedidas: ideaIds.length,
    })
    if (alcanza === 0) throw new Falla(TEXTO_LIMITE)
    if (alcanza < ideaIds.length) return { tipo: "alcanza", cuantas: alcanza }
    return { tipo: "empezadas", resultados: await empezarIdeas(deps, ideaIds) }
  })
}

/**
 * "Hacer el carrusel" on an idea of the bank (design 2026-10-26, D1 step 1; plan amendment 10): its own piece,
 * LinkedIn only, written at once. The reservation inside the writer is the guard of the month's cap, as for a script.
 */
export function hacerCarrusel(deps: DepsAcciones, ideaId: string): Promise<Resultado<{ piezaId: string }>> {
  return aResultado("hacerCarrusel", async () => {
    const { data: idea, error } = await deps.db
      .from("ideas")
      .select("id, gancho, estado")
      .eq("id", ideaId)
      .maybeSingle()
    if (error) throw new Error(`No pude leer la idea: ${error.message}`, { cause: error })
    if (!idea || idea.estado !== "idea") throw new Falla(TEXTO_NO_DISPONIBLE)
    const inicio = await empezarPieza(deps, idea, "carrusel")
    if (inicio.tipo === "empezada") return { piezaId: inicio.piezaId }
    // The piece exists with its reason: Inicio shows it with "Reintentar".
    if (inicio.tipo === "con_aviso") throw new Falla(TEXTO_SIN_CARRUSEL)
    throw new Falla(TEXTO_NO_DISPONIBLE)
  })
}

async function empezarPieza(
  deps: DepsAcciones,
  idea: { id: string; gancho: string },
  tipo: TipoDePieza = "reel",
): Promise<InicioDeIdea> {
  // The claim is atomic (`estado = 'idea'` in the update): a second tap or a second device finds it taken.
  const { data: reclamada, error } = await deps.db
    .from("ideas")
    .update({ estado: "usada" })
    .eq("id", idea.id)
    .eq("estado", "idea")
    .select("id")
    .maybeSingle()
  if (error) {
    console.error(`No pude reservar la idea ${idea.id}`, error)
    return { ideaId: idea.id, tipo: "devuelta" }
  }
  if (!reclamada) return { ideaId: idea.id, tipo: "no_disponible" }

  let nueva: FilaDePieza
  try {
    const creada = await deps.db
      .from("piezas")
      .insert({
        idea_id: idea.id,
        titulo: idea.gancho,
        // A carousel is LinkedIn only from its first row (the carrusel_solo_linkedin check).
        ...(tipo === "carrusel" ? { tipo, destinos: ["linkedin"] } : {}),
      })
      .select()
      .single()
    if (creada.error) throw new Error(`No pude crear la pieza: ${creada.error.message}`, { cause: creada.error })
    nueva = await guardarEvento(deps.db, creada.data, { tipo: "elegir" })
  } catch (error) {
    console.error(`No pude crear la pieza de la idea ${idea.id}`, error)
    // Said "volvió al banco" only when it did.
    const liberada = await liberarIdea(deps.db, idea.id)
    return { ideaId: idea.id, tipo: liberada ? "devuelta" : "no_disponible" }
  }

  try {
    await deps.disparar.producir(nueva.id, claveProducir(nueva))
  } catch (error) {
    console.error("No pude iniciar producir-pieza", error)
    await explicarSinGuion(deps.db, nueva, tipo === "carrusel" ? EXPLICACION_SIN_CARRUSEL : EXPLICACION_SIN_GUION)
    return { ideaId: idea.id, tipo: "con_aviso", piezaId: nueva.id }
  }
  return { ideaId: idea.id, tipo: "empezada", piezaId: nueva.id }
}

async function liberarIdea(db: Db, ideaId: string): Promise<boolean> {
  const { error } = await db.from("ideas").update({ estado: "idea" }).eq("id", ideaId)
  if (error) console.error(`No pude devolver la idea ${ideaId} al banco`, error)
  return !error
}

const EXPLICACION_SIN_GUION = "No pude empezar a escribir el guion. Inténtalo de nuevo."
const EXPLICACION_SIN_CARRUSEL = "No pude empezar a escribir el carrusel. Inténtalo de nuevo."
const TEXTO_SIN_CARRUSEL = "No pude empezar a escribir el carrusel. Inténtalo de nuevo en unos minutos."

async function explicarSinGuion(db: Db, fila: FilaDePieza, explicacion: string): Promise<void> {
  const { error } = await db
    .from("piezas")
    .update({ version: fila.version + 1, explicacion })
    .eq("id", fila.id)
    .eq("version", fila.version)
  if (error) console.error(`No pude dejar la explicación en la pieza ${fila.id}`, error)
}

/** A piece left without a script (the cap, a refusal, or a run that never started): clears the reason and starts again. */
export function reintentarGuion(deps: DepsAcciones, piezaId: string, versionVista: number) {
  return aResultado("reintentarGuion", async () => {
    const fila = await leerObligatoria(deps.db, piezaId)
    exigirVersion(fila, versionVista)
    if (fila.estado !== "guion_en_proceso" || fila.explicacion === null) {
      throw new Falla("Esta pieza no está esperando que la reintentes.")
    }
    await exigirSinPausa(deps.db, "claude")
    const guardada = await guardar(deps.db, fila, { version: fila.version + 1, explicacion: null })
    return iniciar(
      "producir-pieza",
      () => deps.disparar.producir(guardada.id, claveProducir(guardada)),
      `Lo intenté otra vez, pero el ${fila.tipo === "carrusel" ? "carrusel" : "guion"} tarda en partir. Si no avanza, vuelve a intentarlo.`,
    )
  })
}

/** The avatar she signs with the script: it has to be one of the looks WAV lets her choose right now. */
function exigirAvatarElegible(elegibles: readonly AvatarElegible[], avatarId: string | null): string {
  if (elegibles.length === 0) throw new Falla("Aún no hay avatares. Cuando WAV los agregue, los eliges aquí.")
  const elegido = avatarId?.trim()
  if (!elegido) throw new Falla("Elige con qué avatar se graba antes de aprobar.")
  if (!elegibles.some((avatar) => avatar.avatar_id === elegido)) {
    throw new Falla("Ese avatar ya no está disponible. Elige otro.")
  }
  return elegido
}

/**
 * Gate 1 signs the script, the publication text, the avatar, the frozen backing (formula 3) and her voice of that
 * script, and commits the video spend (design 2026-10-15). The avatar and the formula go in the same update as the
 * approval, so the hash is the hash of exactly what she saw. The video starts after the undo window; a run that fails
 * to start is resumed by `reanudarArranques`, so the signature stands with a warning.
 */
export function aprobarGuion(deps: DepsAcciones, piezaId: string, versionVista: number, avatarId: string | null) {
  return aResultado("aprobarGuion", async () => {
    const fila = await leerObligatoria(deps.db, piezaId)
    // A reel's gate 1 never signs, voices or rewrites a carousel (plan amendment 2).
    if (fila.tipo !== "reel") throw new TransicionInvalida(fila.estado, "aprobar_guion")
    // A repeat of this same signature changes nothing and starts nothing: the first call already started the video.
    const repetida = await yaFirmada(fila, versionVista, "en_render", () => {
      const elegido = avatarId?.trim()
      if (!elegido || fila.guion === null || fila.texto === null || fila.puerta1_formula !== 3) return false
      const respaldo = huellaDeRespaldo(leerRespaldo(fila.respaldo))
      return (
        fila.puerta1_hash ===
        hashPuerta1({ formula: 3, guion: fila.guion, texto: fila.texto, avatarId: elegido, respaldo })
      )
    })
    if (repetida) return { version: fila.version }
    await exigirSinPausa(deps.db, "heygen")
    // `versionVista` is the version of the screen she signed, and the write below only matches that version, so the
    // hash recomputed from this row is the hash of exactly what she saw.
    if (fila.estado !== "guion_por_aprobar") throw new TransicionInvalida(fila.estado, "aprobar_guion")
    if (fila.guion === null || fila.texto === null) {
      throw new Error(`La pieza ${fila.id} está por aprobar sin guion o sin texto.`)
    }
    exigirRevisionLimpia(fila, { linkedin: false })
    const config = leerConfigProduccion(await leerProduccion(deps.db))
    const avatar = exigirAvatarElegible(config.heygen.avatares, avatarId)
    exigirVozDelGuion(fila, fila.guion, config.elevenlabs)
    const respaldo = huellaDeRespaldo(leerRespaldo(fila.respaldo))
    const hash = hashPuerta1({ formula: 3, guion: fila.guion, texto: fila.texto, avatarId: avatar, respaldo })
    const firmada = await guardarEvento(
      deps.db,
      fila,
      { tipo: "aprobar_guion", actor: "coni", hashVisto: hash, hashActual: hash, en: deps.ahora() },
      { avatar_id: avatar, puerta1_formula: 3 },
    )
    const inicio = await iniciar(
      "grabar-pieza",
      () => deps.disparar.grabar(firmada.id, claveGrabar(firmada), firmada.intento, RETRASO_DE_GRABACION),
      AVISO_GRABACION,
    )
    // The undo toast sends this version, never a refreshed one: once the render claims the piece the lock refuses it.
    return { version: firmada.version, ...inicio }
  })
}

/**
 * Coni takes her signature back inside the undo window (design 2026-10-15, decision 5): nothing was recorded and the
 * script waits for her again. The delayed run is not cancelled: it finds the piece in `guion_por_aprobar`, or on a
 * newer attempt, and spends nothing. The window is measured on the server clock, in the domain.
 */
export function deshacerAprobacion(deps: DepsAcciones, piezaId: string, versionVista: number) {
  return aResultado("deshacerAprobacion", async () => {
    const fila = await leerObligatoria(deps.db, piezaId)
    const ahora = deps.ahora()
    const firma = piezaDesdeFila(fila).puerta1
    // Late is late before anything else: once the window closed the run may have taken the piece, which moves its
    // version, and she should read that the video started rather than that the piece changed.
    if (fila.estado === "en_render" && firma !== null && restoDeVentana(firma.en, ahora) === 0) {
      throw new Falla(TEXTO_DESHACER_TARDE)
    }
    exigirVersion(fila, versionVista)
    await guardarEvento(deps.db, fila, { tipo: "deshacer_aprobacion", actor: "coni", ahora })
    return {}
  })
}

/**
 * Gate 1 of a carousel (design 2026-10-26, D1 step 3): she signs the slides and the post text of the latest version,
 * as `hash_texto`; the database checks it is still the latest (`carrusel_no_coincide`). No avatar, no voice, no cost.
 * The render starts at once (part 2); a run that fails to start is resumed by `reanudarArranques`.
 */
export function firmarCarrusel(deps: DepsAcciones, piezaId: string, versionVista: number) {
  return aResultado("firmarCarrusel", async () => {
    const fila = await leerObligatoria(deps.db, piezaId)
    if (fila.tipo !== "carrusel") throw new TransicionInvalida(fila.estado, "firmar_carrusel")
    // A repeat of this same signature changes nothing and starts nothing: the first call already started the render.
    const repetida = await yaFirmada(fila, versionVista, "armando_carrusel", async () => {
      const vigente = await leerCarruselVigente(deps.db, fila.id)
      return vigente !== null && fila.puerta1_hash === hashTextoDeCarrusel(vigente)
    })
    if (repetida) return { version: fila.version }
    if (fila.estado !== "guion_por_aprobar") {
      throw new TransicionInvalida(fila.estado, "firmar_carrusel")
    }
    // Its only destination is LinkedIn, so the post's findings count too.
    exigirRevisionLimpia(fila, { linkedin: true })
    const carrusel = await leerCarruselVigente(deps.db, fila.id)
    if (!carrusel) throw new Error(`La pieza ${fila.id} está por aprobar sin carrusel.`)
    const hash = hashTextoDeCarrusel(carrusel)
    // The stored hash is what the database checks the signature against; one that is not its own words' is a bug.
    if (hash !== carrusel.hashTexto) {
      throw new Error(`El hash guardado del carrusel ${carrusel.id} no es el de sus palabras.`)
    }
    const firmada = await guardarEvento(deps.db, fila, {
      tipo: "firmar_carrusel",
      actor: "coni",
      hashVisto: hash,
      hashActual: hash,
      en: deps.ahora(),
    })
    const inicio = await iniciarArmado(deps, firmada, AVISO_ARMADO)
    return { version: firmada.version, ...inicio }
  })
}

/**
 * "Pedir cambio" on a carousel (C8): her one sentence goes to the writer and the text is written again. The database
 * function counts the three requests and writes the sentence; the run starts after it, like `pedirCambios`.
 */
export function pedirCambioDeCarrusel(
  deps: DepsAcciones,
  piezaId: string,
  versionVista: number,
  pedidoEscrito: string,
) {
  return aResultado("pedirCambioDeCarrusel", async () => {
    const pedido = normalizarTexto(pedidoEscrito)
    if (pedido === "") throw new Falla(TEXTO_PEDIDO_VACIO)
    if ([...pedido].length > MAXIMO_DEL_PEDIDO) throw new Falla(TEXTO_PEDIDO_LARGO)
    const fila = await leerObligatoria(deps.db, piezaId)
    exigirVersion(fila, versionVista)
    if (fila.tipo !== "carrusel") throw new TransicionInvalida(fila.estado, "pedir_cambios")
    // Validated here and applied by the function below, which repeats it in SQL.
    transicionar(piezaDesdeFila(fila), { tipo: "pedir_cambios" })
    const { data, error } = await deps.db.rpc("pedir_cambio_de_carrusel", {
      p_pieza: fila.id,
      p_version: fila.version,
      p_pedido: pedido,
    })
    if (error) throw traducir(new Error(error.message, { cause: error }))
    return iniciar(
      "producir-pieza",
      () => deps.disparar.producir(data.id, claveProducir(data)),
      AVISO_CAMBIO_DE_CARRUSEL,
    )
  })
}

/**
 * Gate 2 of a carousel (design 2026-10-26, D1 step 5): the rendered version she saw, its words (the same gate 1
 * signed) and the time. The database binds it again (plan amendment 2). Nothing starts: at the time the publisher hands
 * it to her to upload (decision P1).
 */
export function aprobarCarrusel(
  deps: DepsAcciones,
  piezaId: string,
  versionVista: number,
  carruselVisto: string,
  publicarEn: string,
) {
  return aResultado("aprobarCarrusel", async () => {
    const fila = await leerObligatoria(deps.db, piezaId)
    if (fila.tipo !== "carrusel") throw new TransicionInvalida(fila.estado, "aprobar_carrusel")
    // A repeat of this same scheduling: the same version, the same words and the same time are already stored.
    const repetida = await yaFirmada(fila, versionVista, "programado", async () => {
      const puerta2 = piezaDesdeFila(fila).puerta2
      const vigente = await leerVersionVigente(deps.db, fila.id)
      return (
        puerta2 !== null &&
        vigente !== null &&
        puerta2.carruselId === carruselVisto &&
        vigente.id === carruselVisto &&
        puerta2.hashTexto === hashTextoDeCarrusel(vigente) &&
        puerta2.publicarEn === instanteEstricto(publicarEn)
      )
    })
    if (repetida) return { version: fila.version }
    if (fila.estado !== "carrusel_por_aprobar") {
      throw new TransicionInvalida(fila.estado, "aprobar_carrusel")
    }
    const version = await leerVersionVigente(deps.db, fila.id)
    if (!version || version.estado !== "listo") throw new Error(`La pieza ${fila.id} está en la puerta 2 sin láminas.`)
    const hash = hashTextoDeCarrusel(version)
    if (hash !== version.hashTexto)
      throw new Error(`El hash guardado del carrusel ${version.id} no es el de sus palabras.`)
    const ahora = deps.ahora()
    exigirAnticipacion(publicarEn, ahora)
    await exigirHorarioLibre(deps.db, fila.id, publicarEn, "carrusel")
    const programada = await guardarEvento(deps.db, fila, {
      tipo: "aprobar_carrusel",
      actor: "coni",
      carruselVisto,
      carruselActual: version.id,
      hashTextoVisto: hash,
      hashTextoActual: hash,
      publicarEn,
      en: ahora,
    })
    // The screen opens its post-signature view at this version (change 28b).
    return { version: programada.version }
  })
}

const AVISO_DISENO = "Pedí el diseño nuevo, pero las láminas tardan en armarse. Si no avanzan, te aviso."

/**
 * "El diseño" at gate 2 (D5, plan amendment 5): one bounded change on the latest rendered version, as a new version with
 * the same words (so gate 1 stands and it is not one of her three changes), rendered again at once.
 */
export function cambiarDisenoDeCarrusel(
  deps: DepsAcciones,
  piezaId: string,
  versionVista: number,
  cambio: CambioDeDiseno,
) {
  return aResultado("cambiarDisenoDeCarrusel", async () => {
    const fila = await leerObligatoria(deps.db, piezaId)
    exigirVersion(fila, versionVista)
    if (fila.tipo !== "carrusel") throw new TransicionInvalida(fila.estado, "cambiar_diseno")
    // Validated here and applied by the function below, which repeats it in SQL.
    transicionar(piezaDesdeFila(fila), { tipo: "cambiar_diseno" })
    const version = await leerVersionVigente(deps.db, fila.id)
    if (!version || version.estado !== "listo") throw new Error(`La pieza ${fila.id} está en la puerta 2 sin láminas.`)
    const nuevo = aplicarCambioDeDiseno(version.laminas, version.diseno, cambio)
    if (hashTextoDeCarrusel({ laminas: nuevo.laminas, textoPost: version.textoPost }) !== version.hashTexto) {
      throw new Error(`Un cambio de diseño cambió las palabras del carrusel ${version.id}.`)
    }
    const { data, error } = await deps.db.rpc("cambiar_diseno_de_carrusel", {
      p_pieza: fila.id,
      p_version: fila.version,
      p_laminas: laminasAJson(nuevo.laminas),
      p_diseno: { variante: nuevo.diseno.variante },
    })
    if (error) throw traducir(new Error(error.message, { cause: error }))
    return iniciar(
      "armar-carrusel",
      () => deps.disparar.armar(fila.id, claveArmar(fila.id, data.id, fila.intento + 1)),
      AVISO_DISENO,
    )
  })
}

/**
 * Moves a script waiting for her signature to `grabando_voz` and starts `grabar-voz`. Nothing else would start this
 * run, so a failure to start hands the piece back with the reason. Returns the row as it was left.
 */
export async function pedirVozDeFila(deps: DepsAcciones, fila: FilaDePieza, nueva: boolean): Promise<FilaDePieza> {
  const guardada = await guardarEvento(deps.db, fila, { tipo: "pedir_voz" })
  try {
    await deps.disparar.voz(guardada.id, claveVoz(guardada), nueva)
    return guardada
  } catch (error) {
    console.error("No pude iniciar grabar-voz", error)
    return guardarEvento(deps.db, guardada, { tipo: "falla_voz", explicacion: TEXTO_SIN_VOZ })
  }
}

/** Her voice of the current script, before the signature: "Preparar mi voz" and "Grabar la voz de nuevo". */
export function pedirVoz(deps: DepsAcciones, piezaId: string, versionVista: number, nueva: boolean) {
  return aResultado("pedirVoz", async () => {
    const fila = await leerObligatoria(deps.db, piezaId)
    // A reel's gate 1 never signs, voices or rewrites a carousel (plan amendment 2).
    if (fila.tipo !== "reel") throw new TransicionInvalida(fila.estado, "pedir_voz")
    exigirVersion(fila, versionVista)
    await exigirSinPausa(deps.db, "elevenlabs")
    const dejada = await pedirVozDeFila(deps, fila, nueva)
    if (dejada.estado !== "grabando_voz") throw new Falla(TEXTO_SIN_VOZ)
    return {}
  })
}

export function pedirCambios(deps: DepsAcciones, piezaId: string, versionVista: number) {
  return aResultado("pedirCambios", async () => {
    const fila = await leerObligatoria(deps.db, piezaId)
    // A reel's gate 1 never signs, voices or rewrites a carousel (plan amendment 2).
    if (fila.tipo !== "reel") throw new TransicionInvalida(fila.estado, "pedir_cambios")
    exigirVersion(fila, versionVista)
    // Plan amendment A5: a new script needs Claude.
    await exigirSinPausa(deps.db, "claude")
    const guardada = await guardarEvento(deps.db, fila, { tipo: "pedir_cambios" })
    return iniciar(
      "producir-pieza",
      () => deps.disparar.producir(guardada.id, claveProducir(guardada)),
      "Pedí los cambios, pero el nuevo guion tarda en partir. Si no avanza, vuelve a intentarlo.",
    )
  })
}

/** CRLF to LF and NFC, so the hash of a caption does not depend on the keyboard or the paste that produced it. */
export function normalizarTexto(texto: string): string {
  return texto.replace(/\r\n?/g, "\n").normalize("NFC").trim()
}

/** The idea alerts or Claude's own judgment of the topic say the help lines of Chile go in the texts. */
async function pideAyuda(db: Db, fila: FilaDePieza, juicios: readonly Hallazgo[]): Promise<boolean> {
  const idea = fila.idea_id ? await leerIdea(db, fila.idea_id) : null
  return pideLineasDeAyuda(idea?.alertas ?? []) || juicios.some((hallazgo) => hallazgo.regla === "tema_de_riesgo")
}

export function editarTexto(deps: DepsAcciones, piezaId: string, versionVista: number, textoNuevo: string) {
  return aResultado("editarTexto", async () => {
    const texto = normalizarTexto(textoNuevo)
    if (texto === "") throw new Falla("El texto no puede quedar vacío.")
    if ([...texto].length > MAXIMO_DEL_TEXTO) throw new Falla("Instagram acepta hasta 2.200 caracteres en el texto.")

    const fila = await leerObligatoria(deps.db, piezaId)
    exigirVersion(fila, versionVista)
    if (fila.guion === null) throw new Error(`La pieza ${fila.id} tiene texto por editar pero no guion.`)
    // The state change is validated here and applied by the function below, which repeats it in SQL.
    transicionar(piezaDesdeFila(fila), { tipo: "editar_texto" })

    const juicios = leerRevision(fila.revision).filter(esJuicioDeClaude)
    const requiereLineasAyuda = await pideAyuda(deps.db, fila, juicios)
    const respaldo = leerRespaldo(fila.respaldo)
    const revision: Hallazgo[] = [
      ...revisarGuion({
        guion: fila.guion,
        texto,
        esAvatar: true,
        requiereLineasAyuda,
        ajeno: ajenoDelRespaldo(respaldo),
      }),
      ...revisarLinkedinSiHay(fila.texto_linkedin, {
        esAvatar: true,
        requiereLineasAyuda,
        ajeno: ajenoDelRespaldo(respaldo),
      }),
      ...juicios,
    ]

    // Written as Coni (the database function is hers alone), so the audit row names her and not the service role.
    const { error } = await deps.db.rpc("editar_texto_como_coni", {
      p_pieza: fila.id,
      p_version: fila.version,
      p_texto: texto,
      p_revision: revisionAJson(revision),
    })
    if (error) throw traducir(new Error(error.message, { cause: error }))
    return {}
  })
}

/**
 * The states where the LinkedIn text can still be edited: before gate 2, or on a scheduled piece (it takes gate 2 back).
 * Reels only: `carrusel_por_aprobar` is left out on purpose (a carousel's post is part of `hash_texto`, changed only
 * through Pedir cambio).
 */
const ESTADOS_CON_TEXTO_DE_LINKEDIN_EDITABLE: readonly Database["public"]["Enums"]["estado_pieza"][] = [
  "guion_por_aprobar",
  "video_por_aprobar",
  "programado",
]

/**
 * Coni edits the LinkedIn text, or saves the one the screen started from the caption. It is reviewed again with
 * LinkedIn's rules; the findings of the script, the caption and Claude's judgments stay. Unlike the caption it is not
 * part of gate 1, so editing it leaves gate 1 as it is; on a scheduled piece it takes gate 2 back.
 */
export function editarTextoLinkedin(deps: DepsAcciones, piezaId: string, versionVista: number, textoNuevo: string) {
  return aResultado("editarTextoLinkedin", async () => {
    const texto = normalizarTexto(textoNuevo)
    if (texto === "") throw new Falla("El texto no puede quedar vacío.")
    if ([...texto].length > MAXIMO_TEXTO_LINKEDIN) {
      throw new Falla("LinkedIn acepta hasta 3.000 caracteres en el texto.")
    }

    const fila = await leerObligatoria(deps.db, piezaId)
    exigirVersion(fila, versionVista)
    // A carousel's post is carruseles.texto_post, signed at gate 1 (plan amendment 11): never this reel column.
    if (fila.tipo !== "reel") throw new TransicionInvalida(fila.estado, "editar_texto")
    if (!ESTADOS_CON_TEXTO_DE_LINKEDIN_EDITABLE.includes(fila.estado)) {
      throw new TransicionInvalida(fila.estado, "editar_texto")
    }

    const actual = leerRevision(fila.revision)
    const juicios = actual.filter(esJuicioDeClaude)
    const requiereLineasAyuda = await pideAyuda(deps.db, fila, juicios)
    // Claude's findings about the old LinkedIn text are about text that no longer exists: they go with it.
    const juiciosQueQuedan = juicios.filter((juicio) => juicio.campo !== "linkedin")
    const ajeno = ajenoDelRespaldo(leerRespaldo(fila.respaldo))
    const delGuionYElTexto = sinLinkedin(actual).filter((hallazgo) => !esJuicioDeClaude(hallazgo))
    const revision: Hallazgo[] = [
      ...delGuionYElTexto,
      ...revisarLinkedinSiHay(texto, { esAvatar: true, requiereLineasAyuda, ajeno }),
      ...juiciosQueQuedan,
    ]

    // Written as Coni (the database function is hers alone), so the audit row names her and not the service role.
    const { error } = await deps.db.rpc("editar_texto_linkedin_como_coni", {
      p_pieza: fila.id,
      p_version: fila.version,
      p_texto: texto,
      p_revision: revisionAJson(revision),
    })
    if (error) throw traducir(new Error(error.message, { cause: error }))
    return {}
  })
}

/** Spec F2: at least 15 minutes ahead. A past or unreadable time is left to the transition, which says it its way. */
function exigirAnticipacion(publicarEn: string, ahora: string): void {
  const instante = instanteEstricto(publicarEn)
  if (instante === null) return
  const falta = Date.parse(instante) - Date.parse(ahora)
  if (falta > 0 && falta < ANTICIPACION_MINIMA_MS) throw new Falla(MOTIVOS_DE_HORA.anticipacion)
}

/** Two reels at the same minute would go out together: the slot has to be free. An unreadable time is the domain's to refuse. */
async function exigirHorarioLibre(
  db: Db,
  piezaId: string,
  publicarEn: string,
  tipo: "reel" | "carrusel" = "reel",
): Promise<void> {
  const instante = instanteEstricto(publicarEn)
  if (instante === null) return
  const { data, error } = await db
    .from("piezas")
    .select("id")
    .eq("estado", "programado")
    .eq("puerta2_publicar_en", instante)
    .neq("id", piezaId)
    .limit(1)
  if (error) throw new Error(`No pude revisar si el horario está libre: ${error.message}`, { cause: error })
  if (data.length > 0) {
    throw new Falla(
      tipo === "reel"
        ? "Ese horario ya lo tiene otro reel. Elige otro."
        : "Ese horario ya lo tiene otra pieza. Elige otro.",
    )
  }
}

/**
 * Gate 2 approves the video, the caption, the LinkedIn text (when LinkedIn is chosen), the destinations and the time.
 * Formula 2 hashes all of it, and the destinations go in the same update as the approval so the database sees both
 * change together. `versionVista` is the version of the screen she signed, and the write only matches that version,
 * so the hash recomputed here is the hash of exactly what she saw.
 */
export function aprobarVideo(
  deps: DepsAcciones,
  piezaId: string,
  versionVista: number,
  publicarEn: string,
  destinosElegidos: readonly string[],
) {
  return aResultado("aprobarVideo", async () => {
    if (!destinosValidos(destinosElegidos)) throw new Falla("Elige al menos un destino.")
    const destinos = canonicos(destinosElegidos)
    const conLinkedin = destinos.includes("linkedin")
    const fila = await leerObligatoria(deps.db, piezaId)
    // A repeat of this same approval: the same video, words, destinations and time are already stored.
    const repetida = await yaFirmada(fila, versionVista, "programado", () => {
      const puerta2 = piezaDesdeFila(fila).puerta2
      if (puerta2 === null || fila.texto === null || puerta2.videoId === undefined) return false
      const hash = hashTextoDePuerta2(2, { texto: fila.texto, textoLinkedin: fila.texto_linkedin, destinos })
      return (
        puerta2.videoId === fila.video_id &&
        puerta2.formula === 2 &&
        puerta2.hashTexto === hash &&
        puerta2.publicarEn === instanteEstricto(publicarEn)
      )
    })
    if (repetida) return { version: fila.version }
    if (fila.estado !== "video_por_aprobar") throw new TransicionInvalida(fila.estado, "aprobar_video")
    if (fila.video_id === null || fila.texto === null) {
      throw new Error(`La pieza ${fila.id} está por aprobar sin video o sin texto.`)
    }
    if (conLinkedin && (fila.texto_linkedin === null || fila.texto_linkedin.trim() === "")) {
      throw new Falla("Falta el texto para LinkedIn.")
    }
    exigirRevisionLimpia(fila, { linkedin: conLinkedin })
    // What she already uploaded survives a withdrawal of gate 2: a choice made only of that has nothing left to do.
    const subidos = (await leerPublicaciones(deps.db, fila.id))
      .filter((p) => p.estado === "subido_a_mano" || p.estado === "publicado")
      .map((p) => p.destino)
    if (destinos.every((destino) => subidos.includes(destino)))
      throw new Falla("Eso ya lo subiste. Elige otro destino.")
    const ahora = deps.ahora()
    exigirAnticipacion(publicarEn, ahora)
    await exigirHorarioLibre(deps.db, fila.id, publicarEn)
    const hash = hashTextoDePuerta2(2, { texto: fila.texto, textoLinkedin: fila.texto_linkedin, destinos })
    const programada = await guardarEvento(
      deps.db,
      fila,
      {
        tipo: "aprobar_video",
        actor: "coni",
        videoVisto: fila.video_id,
        hashTextoVisto: hash,
        hashTextoActual: hash,
        formula: 2,
        publicarEn,
        en: ahora,
      },
      { destinos },
    )
    // Nothing to start: `publicar-pendientes` takes the piece when its approved time arrives. The screen opens its
    // post-signature view at this version (change 28b).
    return { version: programada.version }
  })
}

export function regrabar(deps: DepsAcciones, piezaId: string, versionVista: number) {
  return aResultado("regrabar", async () => {
    const fila = await leerObligatoria(deps.db, piezaId)
    exigirVersion(fila, versionVista)
    await exigirSinPausa(deps.db, "heygen")
    const guardada = await guardarEvento(deps.db, fila, { tipo: "regrabar" })
    return iniciar(
      "grabar-pieza",
      () => deps.disparar.grabar(guardada.id, claveGrabar(guardada), guardada.intento),
      AVISO_GRABACION,
    )
  })
}

/** Back to approval so she can choose another date. Publishing is our own task, so there is no remote post to cancel. */
export function cambiarFecha(deps: DepsAcciones, piezaId: string, versionVista: number) {
  return aResultado("cambiarFecha", async () => {
    const fila = await leerObligatoria(deps.db, piezaId)
    exigirVersion(fila, versionVista)
    await guardarEvento(deps.db, fila, { tipo: "cambiar_fecha" })
    return {}
  })
}

const TEXTO_PIEZA_TRABAJANDO = "Espera a que termine lo que estoy haciendo con esta pieza."

/**
 * Discarding needs no remote cancel (publishing is our own task: the state change is what stops `publicar-pendientes`)
 * and touches no spend: a confirmed voice stays confirmed. A piece a run is working on is refused (decision P2 of the
 * carousels part 2 plan): the run holds a reservation and may still pay a provider after the discard.
 */
export function descartar(deps: DepsAcciones, piezaId: string, versionVista: number) {
  return aResultado("descartar", async () => {
    const fila = await leerObligatoria(deps.db, piezaId)
    exigirVersion(fila, versionVista)
    if (piezaTrabajando(fila)) throw new Falla(TEXTO_PIEZA_TRABAJANDO)
    await guardarEvento(deps.db, fila, { tipo: "descartar" })
    return {}
  })
}

export function reintentar(deps: DepsAcciones, piezaId: string, versionVista: number) {
  return aResultado("reintentar", async () => {
    const fila = await leerObligatoria(deps.db, piezaId)
    exigirVersion(fila, versionVista)
    // Only a reel's render calls HeyGen again; a carousel renders its slides itself.
    if (fila.estado === "error_produccion" && fila.tipo === "reel") await exigirSinPausa(deps.db, "heygen")
    const guardada = await guardarEvento(deps.db, fila, { tipo: "reintentar", ahora: deps.ahora() })
    if (guardada.estado === "armando_carrusel") {
      return iniciarArmado(
        deps,
        guardada,
        "Lo intenté otra vez, pero las láminas tardan en armarse. Si no avanzan, te aviso.",
      )
    }
    // Back in the render steps a run has to start again; back on the schedule, the cron takes it at its time.
    if (guardada.estado !== "en_render" && guardada.estado !== "subtitulando") return {}
    return iniciar(
      "grabar-pieza",
      () => deps.disparar.grabar(guardada.id, claveGrabar(guardada), guardada.intento),
      AVISO_GRABACION,
    )
  })
}

/**
 * Coni uploaded the reel to one destination herself and says so. It is written with her session by a function that
 * marks that destination and, when nothing else is pending, the piece, in one transaction: the audit rows carry her
 * name and the database refuses anybody else. The link is optional, checked as text and never fetched.
 */
export function marcarSubidoAMano(
  deps: DepsAcciones,
  piezaId: string,
  versionVista: number,
  destino: string,
  enlace: string,
) {
  return aResultado("marcarSubidoAMano", async () => {
    if (!esDestino(destino)) throw new Falla("Ese destino no existe.")
    const permalink = destino === "instagram" ? enlaceDeInstagram(enlace) : enlaceDeLinkedIn(enlace)
    const fila = await leerObligatoria(deps.db, piezaId)
    exigirVersion(fila, versionVista)
    const { pendientes } = resumenDePublicaciones(await leerPublicaciones(deps.db, fila.id))
    // The state and what follows are validated here and applied by the function below, which repeats them in SQL.
    transicionar(piezaDesdeFila(fila), {
      tipo: "subido_a_mano",
      actor: "coni",
      destino,
      quedanPendientes: pendientes.some((pendiente) => pendiente !== destino),
    })
    if (!pendientes.includes(destino)) throw new Falla(DESTINO_YA_NO_ESPERA)
    if (destino === "instagram" && fila.estado === "programado" && (await leerInstagramConectado(deps.db))) {
      throw new Falla(INSTAGRAM_SALE_SOLO)
    }

    const { error } = await deps.db.rpc("marcar_subido_como_coni", {
      p_pieza: fila.id,
      p_version: fila.version,
      p_destino: destino,
      p_enlace: permalink ?? "",
    })
    if (error) throw traducir(new Error(error.message, { cause: error }))
    return {}
  })
}

const TEXTO_SIN_DESCARGA = "No pude preparar el video para descargarlo. Inténtalo de nuevo en unos minutos."

const TEXTO_SIN_DESCARGA_PDF = "No pude preparar el PDF para descargarlo. Inténtalo de nuevo en unos minutos."

/**
 * The signed address of the approved carousel's PDF (decision P1), for ten minutes and with a name she recognises. It
 * goes from R2 to her phone; nothing passes through the server. Only once it waits to be uploaded (decision P7).
 */
export function pedirDescargaDelCarrusel(
  deps: DepsAcciones,
  piezaId: string,
  firmar: (clave: string, nombreDeArchivo: string) => Promise<string | null>,
) {
  return aResultado("pedirDescargaDelCarrusel", async () => {
    const { data: esConi, error } = await deps.db.rpc("es_coni")
    if (error) throw new Error(`No pude comprobar quién es: ${error.message}`, { cause: error })
    if (!esConi) throw new Falla("Esta app es solo para Coni.")
    const fila = await leerObligatoria(deps.db, piezaId)
    if (fila.tipo !== "carrusel" || fila.estado !== "para_subir_a_mano") {
      throw new Falla("Este carrusel ya no está esperando que lo subas.")
    }
    // The version she approved, not the latest one.
    const version = fila.puerta2_carrusel_id ? await leerVersion(deps.db, fila.puerta2_carrusel_id) : null
    if (!version?.pdfClave) throw new Error(`La pieza ${fila.id} espera subirse sin el PDF aprobado.`)
    const url = await firmar(version.pdfClave, `carrusel-${fila.id.slice(0, 8)}.pdf`)
    if (url === null) throw new Falla(TEXTO_SIN_DESCARGA_PDF)
    return { url }
  })
}

/**
 * The signed address she downloads the approved video from. The file goes from R2 to her phone: nothing of it passes
 * through the server. `firmar` is the storage port with a short expiry and the name the file will have.
 */
export function pedirDescargaDelVideo(
  deps: DepsAcciones,
  piezaId: string,
  firmar: (clave: string, nombreDeArchivo: string) => Promise<string | null>,
) {
  return aResultado("pedirDescargaDelVideo", async () => {
    const { data: esConi, error } = await deps.db.rpc("es_coni")
    if (error) throw new Error(`No pude comprobar quién es: ${error.message}`, { cause: error })
    if (!esConi) throw new Falla("Esta app es solo para Coni.")
    const fila = await leerObligatoria(deps.db, piezaId)
    if (fila.estado !== "para_subir_a_mano" && fila.estado !== "programado") {
      throw new Falla("Este reel ya no está esperando que lo subas.")
    }
    // The video she approved, not whatever the piece points to now.
    const clave = fila.puerta2_video_id
    if (clave === null) throw new Error(`La pieza ${fila.id} espera subirse sin video aprobado.`)
    const url = await firmar(clave, `reel-${fila.id.slice(0, 8)}.mp4`)
    if (url === null) throw new Falla(TEXTO_SIN_DESCARGA)
    return { url }
  })
}
