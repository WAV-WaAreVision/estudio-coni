import { z } from "zod"

/** Where a piece of text lives in its source, so a citation can point back to it. */
export const Ubicacion = z.union([
  z.object({ pagina: z.number().nullable() }).strict(),
  z
    .object({
      segundo: z.number(),
      // Change 5a: end and speaker of the stretch; absent on material processed before it.
      hasta: z.number().optional(),
      hablante: z.string().nullable().optional(),
      pista: z.literal("voz"),
    })
    .strict(),
  z.object({ segundo: z.number(), pista: z.literal("pantalla") }).strict(),
  z.object({ imagen: z.number() }).strict(),
])

export const Parte = z.object({ texto: z.string(), ubicacion: Ubicacion })

export type Ubicacion = z.infer<typeof Ubicacion>
export type Parte = z.infer<typeof Parte>

/**
 * What a transcription said about one speaker (change 5c, Gemini): a name read or heard for it and a one-line hint.
 * With no label, a name shown on screen that Gemini could not tie to a voice; its hint is the role shown with it.
 */
export const PistaDeHablante = z.object({
  etiqueta: z.string().nullable(),
  nombre: z.string().nullable(),
  pista: z.string().nullable(),
})
export type PistaDeHablante = z.infer<typeof PistaDeHablante>
