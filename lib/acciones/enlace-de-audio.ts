import { z } from "zod"
import { EXTENSIONES_POR_TIPO, extensionDe, PESA_DEMASIADO, TAMANO_MAXIMO_BYTES } from "@/lib/dominio/biblioteca/subir"
import { Falla } from "@/lib/dominio/falla"
import { claseDeEnlace, descargaDeDrive } from "@/lib/dominio/podcasts/enlace"
import type { mirarEnlace } from "@/lib/ingesta/bajar-audio"
import type { EpisodioDePodcast, EpisodiosHallados } from "@/lib/proveedores/podcasts"

export const NO_PUDE_REVISARLO = "No pude revisar ese enlace. Inténtalo de nuevo en unos minutos, o sube el archivo."
export const NO_DEJA_BAJARLO = "Ese enlace pide permiso para bajar el audio. Sube el archivo o pega el texto."
export const FORMATO_SIN_SOPORTE = "Ese audio o video está en un formato que no leo. Sirve mp3, m4a, wav, mp4 o mov."
export const DRIVE_NO_DEJA =
  "Google Drive no deja bajar ese archivo. Compártelo con «Cualquier persona con el enlace», o súbelo aquí."

/** A signed address is long; past this it is no link anyone pastes. */
const MAXIMO_DE_ENLACE = 8000
export const EnlaceParaRevisar = z.object({ enlace: z.url({ protocol: /^https?$/ }).max(MAXIMO_DE_ENLACE) })

type Mirar = (url: string) => ReturnType<typeof mirarEnlace>

export interface AudioDeEnlace {
  tipo: "audio" | "video"
  audioUrl: string
  bytes: number | null
  /** The file's name without its extension, when the site says it. */
  nombre: string | null
}

/** What the screen shows of an episode: never where its audio is. */
export type EpisodioVisto = Omit<EpisodioDePodcast, "audioUrl">

/** What a pasted link is, before spending anything. */
export type Revision =
  | { clase: "pagina" }
  | ({ clase: "audio" } & Omit<AudioDeEnlace, "audioUrl">)
  | { clase: "episodios"; porConfirmar: boolean; episodios: EpisodioVisto[] }

/** What the task would refuse after the download (`extensionDeMedio`). */
const SIN_SOPORTE = /^(audio|video)\/(x-)?(ogg|opus|flac|webm|matroska|msvideo|ms-wm[av])$/
const LISTAS = /mpegurl|scpls/
/** What a server says when it does not know: then the file's name tells. */
const SIN_TIPO = new Set(["", "application/octet-stream", "binary/octet-stream", "application/binary"])

function tipoPorNombre(nombre: string): "audio" | "video" | null {
  const extension = extensionDe(nombre)
  if (EXTENSIONES_POR_TIPO.audio.includes(extension)) return "audio"
  return EXTENSIONES_POR_TIPO.video.includes(extension) ? "video" : null
}

function tipoDeclarado(tipo: string): "audio" | "video" | null {
  if (LISTAS.test(tipo)) return null
  if (tipo.startsWith("audio/")) return "audio"
  return tipo.startsWith("video/") ? "video" : null
}

/** The audio or video a link leads straight to, or null when it is a page. */
export async function audioDelEnlace(mirar: Mirar, enlace: string): Promise<AudioDeEnlace | null> {
  const audioUrl = descargaDeDrive(enlace)
  const esDeDrive = audioUrl !== enlace
  const { estado, tipo, bytes, nombre } = await mirar(audioUrl)
  const porRuta = tipoPorNombre(new URL(audioUrl).pathname)
  if (estado === 401 || estado === 403) {
    if (esDeDrive) throw new Falla(DRIVE_NO_DEJA)
    if (porRuta) throw new Falla(NO_DEJA_BAJARLO)
    return null
  }
  if (estado < 200 || estado >= 300) return null
  // A private file, or one over its daily downloads, answers with a page.
  if (esDeDrive && tipo === "text/html") throw new Falla(DRIVE_NO_DEJA)
  if (SIN_SOPORTE.test(tipo)) throw new Falla(FORMATO_SIN_SOPORTE)
  const declarado = tipoDeclarado(tipo)
  const hallado = declarado ?? (SIN_TIPO.has(tipo) ? (nombre ? tipoPorNombre(nombre) : porRuta) : null)
  if (!hallado) return null
  if (bytes !== null && bytes > TAMANO_MAXIMO_BYTES) throw new Falla(PESA_DEMASIADO)
  return { tipo: hallado, audioUrl, bytes, nombre: nombre?.replace(/\.[^.]*$/, "").trim() || null }
}

/** Looks at a link for free. A `Falla` is what Coni reads; an ordinary link that fails goes on as a page. */
export async function revisarEnlace(
  deps: { buscar: (enlace: string) => Promise<EpisodiosHallados>; mirar: Mirar },
  enlace: string,
): Promise<Revision> {
  const { clase } = claseDeEnlace(enlace)
  if (clase === "sin_mirar") return { clase: "pagina" }
  if (clase === "otro") {
    try {
      const audio = await audioDelEnlace(deps.mirar, enlace)
      if (!audio) return { clase: "pagina" }
      const { audioUrl: _audioUrl, ...visto } = audio
      return { clase: "audio", ...visto }
    } catch (error) {
      if (error instanceof Falla) throw error
      // The task opens it again and explains; the address is hers and a DNS error names it, so only its kind is logged.
      const clase = error instanceof Error ? error.name : typeof error
      console.warn(`No pude mirar un enlace antes de subirlo (${clase}); sigue como página.`)
      return { clase: "pagina" }
    }
  }
  try {
    const { porConfirmar, episodios } = await deps.buscar(enlace)
    return { clase: "episodios", porConfirmar, episodios: episodios.map(({ audioUrl: _audioUrl, ...visto }) => visto) }
  } catch (error) {
    if (error instanceof Falla) throw error
    console.error("No pude buscar el episodio de un podcast", error)
    throw new Falla(NO_PUDE_REVISARLO)
  }
}
