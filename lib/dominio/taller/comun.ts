import { z } from "zod"
import { MINIMO_DE_TEMAS, REDES_DEL_TALLER, type RedDelTaller } from "./seleccion"

const Fuerza = z.enum(["alta", "media", "baja"])

/** What `public.taller_comun` returns (migration 20261208000200). */
export const ESQUEMA_COMUN = z.object({
  temas: z.array(z.object({ id: z.string(), nombre: z.string() })),
  pilares: z.array(
    z.object({
      temaId: z.string(),
      slug: z.string(),
      nombre: z.string(),
      red: z.enum(REDES_DEL_TALLER).nullable(),
      fuerza: Fuerza.nullable(),
    }),
  ),
  autoresEnComun: z.array(z.object({ nombre: z.string() })),
  afirmaciones: z.object({ total: z.number(), fuertes: z.number(), autores: z.number() }),
})
export type ComunCrudo = z.infer<typeof ESQUEMA_COMUN>
type PilarDeComun = ComunCrudo["pilares"][number]

const PESO = { alta: 3, media: 2, baja: 1 } as const

export const SIN_AFIRMACIONES =
  "Estos temas todavía no tienen afirmaciones. Sube material sobre ellos antes de combinarlos."

export interface RedDeComun {
  red: RedDelTaller
  /** Sum over the topics of each topic's strongest pillar in this network. */
  fuerza: number
  pilares: { slug: string; nombre: string; fuerza: "alta" | "media" | "baja" }[]
}

export interface ComunPresentado {
  temas: ComunCrudo["temas"]
  porRed: RedDeComun[]
  redSugerida: RedDelTaller | null
  autoresEnComun: string[]
  afirmaciones: ComunCrudo["afirmaciones"]
  avisos: string[]
  puedeCombinar: boolean
  /** Change 2 (debate between topics) plugs in here. */
  debate: null
}

function fuerzaEnRed(pilares: readonly PilarDeComun[], red: RedDelTaller): number {
  const mejorPorTema = new Map<string, number>()
  for (const p of pilares) {
    if (p.red !== red || p.fuerza === null) continue
    mejorPorTema.set(p.temaId, Math.max(mejorPorTema.get(p.temaId) ?? 0, PESO[p.fuerza]))
  }
  return [...mejorPorTema.values()].reduce((suma, peso) => suma + peso, 0)
}

/** Where the topics are strongest together; null on a tie or when no topic has a pillar. */
export function redSugerida(pilares: readonly PilarDeComun[]): RedDelTaller | null {
  const [instagram, linkedin] = REDES_DEL_TALLER.map((red) => fuerzaEnRed(pilares, red))
  if (instagram === linkedin) return null
  return (instagram ?? 0) > (linkedin ?? 0) ? "instagram" : "linkedin"
}

export function avisosDeRespaldo(afirmaciones: ComunCrudo["afirmaciones"]): string[] {
  if (afirmaciones.total === 0) {
    return [SIN_AFIRMACIONES]
  }
  const avisos: string[] = []
  if (afirmaciones.autores === 1) {
    avisos.push("Solo una persona respalda esta combinación: las opciones se apoyarán en una sola voz.")
  }
  if (afirmaciones.fuertes === 0) {
    avisos.push(
      "Ninguna afirmación tiene evidencia fuerte (estudio, guía o clínica): las opciones quedarán marcadas como respaldo débil.",
    )
  }
  return avisos
}

export function presentarComun(crudo: ComunCrudo): ComunPresentado {
  const porRed = REDES_DEL_TALLER.map((red) => ({
    red,
    fuerza: fuerzaEnRed(crudo.pilares, red),
    pilares: crudo.pilares.flatMap((p) =>
      p.red === red && p.fuerza !== null ? [{ slug: p.slug, nombre: p.nombre, fuerza: p.fuerza }] : [],
    ),
  })).filter((r) => r.pilares.length > 0)
  return {
    temas: crudo.temas,
    porRed,
    redSugerida: redSugerida(crudo.pilares),
    autoresEnComun: crudo.autoresEnComun.map((a) => a.nombre),
    afirmaciones: crudo.afirmaciones,
    avisos: avisosDeRespaldo(crudo.afirmaciones),
    puedeCombinar: crudo.temas.length >= MINIMO_DE_TEMAS && crudo.afirmaciones.total > 0,
    debate: null,
  }
}
