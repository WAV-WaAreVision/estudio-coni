import { z } from "zod"

/** One caption event: start and end in seconds, and its text. */
export type Linea = [segundo: number, hasta: number, texto: string]

const Json3 = z.object({
  events: z.array(
    z.object({
      tStartMs: z.number(),
      dDurationMs: z.number().optional(),
      segs: z.array(z.object({ utf8: z.string() })).optional(),
    }),
  ),
})

const segundos = (ms: number) => Math.round(ms / 10) / 100

/** YouTube's json3 captions as lines; the newline-only append events and empty events are dropped. */
export function lineasDeJson3(json: unknown): Linea[] {
  const eventos = Json3.parse(json).events.flatMap((e) => {
    const texto = (e.segs ?? [])
      .map((s) => s.utf8)
      .join("")
      .replace(/\s+/g, " ")
      .trim()
    return texto === "" ? [] : [{ inicio: e.tStartMs, fin: e.tStartMs + (e.dDurationMs ?? 0), texto }]
  })
  return eventos.map((e, i) => {
    const siguiente = eventos[i + 1]
    const fin = siguiente ? Math.min(e.fin, siguiente.inicio) : e.fin
    return [segundos(e.inicio), segundos(Math.max(e.inicio, fin)), e.texto]
  })
}
