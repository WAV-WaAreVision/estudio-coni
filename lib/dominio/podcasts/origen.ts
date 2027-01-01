import { z } from "zod"

const Podcast = z.object({
  nombre: z.string(),
  publicado: z.string().nullable(),
  segundos: z.number().nullable(),
})

export interface OrigenDelAudio {
  enlace: string
  podcast: { podcast: string; publicado: string | null; segundos: number | null } | null
}

/** Where an audio that came from a link was published; null for anything else. */
export function origenDelAudio(material: {
  origen_url: string | null
  audio_url: string | null
  podcast: unknown
}): OrigenDelAudio | null {
  if (material.audio_url === null || material.origen_url === null) return null
  const leido = Podcast.safeParse(material.podcast)
  return {
    enlace: material.origen_url,
    podcast: leido.success
      ? { podcast: leido.data.nombre, publicado: leido.data.publicado, segundos: leido.data.segundos }
      : null,
  }
}
