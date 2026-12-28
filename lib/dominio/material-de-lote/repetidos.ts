import { z } from "zod"

/** One match of `materiales_repetidos` (migration 20261230000100), as its jsonb carries it. */
export const Repetido = z.object({
  huella: z.string().nullable(),
  enlace: z.string().nullable(),
  material_id: z.uuid(),
  titulo: z.string().nullable(),
  estado: z.string(),
  subido_en: z.string(),
})
export type Repetido = z.infer<typeof Repetido>
