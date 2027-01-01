import { ZONA_DE_LA_BIBLIOTECA } from "@/lib/dominio/biblioteca/fechas"

const MB = 1024 ** 2

export const REVISANDO_EL_ENLACE = "Revisando el enlace…"
export const MIRA_ANTES_DE_SUBIR = "Mira qué es y cuánto puede costar, y toca Subir otra vez."
export const ES_ESTE_EPISODIO = "¿Es este episodio?"
export const HALLADO_POR_NOMBRE = "Lo encontré por su nombre en Apple Podcasts. Elígelo para confirmar."
export const SIN_DURACION =
  "No sabré cuánto dura hasta bajarlo; por eso el costo va de tanto a tanto. Si dura más de 4 horas, puede costar más."

/** «19 min», «1 h 5 min». */
export function textoDeDuracion(segundos: number): string {
  const minutos = Math.max(1, Math.round(segundos / 60))
  const horas = Math.floor(minutos / 60)
  const resto = minutos % 60
  return [horas > 0 ? `${horas} h` : null, resto > 0 ? `${resto} min` : null].filter(Boolean).join(" ")
}

/** «Psicología al desnudo · 11 de agosto de 2020 · 19 min», with what is known. */
export function textoDeEpisodio(episodio: {
  podcast: string
  publicado: string | null
  segundos: number | null
}): string {
  const fecha = episodio.publicado
    ? new Intl.DateTimeFormat("es-CL", { dateStyle: "long", timeZone: ZONA_DE_LA_BIBLIOTECA }).format(
        new Date(episodio.publicado),
      )
    : null
  const duracion = episodio.segundos ? textoDeDuracion(episodio.segundos) : null
  return [episodio.podcast, fecha, duracion].filter(Boolean).join(" · ")
}

export function textoDeAudio(audio: { tipo: "audio" | "video"; nombre: string | null; bytes: number | null }): string {
  const que = audio.nombre ? `Es un ${audio.tipo}: ${audio.nombre}` : `Es un ${audio.tipo}`
  return audio.bytes === null ? que : `${que} (${Math.max(1, Math.round(audio.bytes / MB))} MB)`
}
