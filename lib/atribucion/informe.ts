import { createHash } from "node:crypto"
import type { Clase } from "@/lib/atribucion/calce"
import type { OrigenDelNombre } from "@/lib/dominio/biblioteca/voces"
import { enlaceAlSegundo } from "@/lib/dominio/biblioteca/youtube"

export interface FilaDelInforme {
  afirmacionId: string
  clase: Clase
  puntaje: number
  cita: string
  etiqueta: string | null
  segundo: number | null
}

export interface VozDelInforme {
  etiqueta: string
  nombrePropuesto: string
  estado: "propuesta" | "confirmada"
  origenDelNombre: OrigenDelNombre | null
}

export type LineaDeVoz =
  | {
      etiqueta: string
      nombre: string
      estado: VozDelInforme["estado"]
      origen: OrigenDelNombre | null
      seguro: number
      dudoso: number
    }
  | { etiqueta: null; nombre: "sin calce"; estado: null; origen: null; seguro: 0; dudoso: 0; sinCalce: number }

export function resumenPorVoz(voces: readonly VozDelInforme[], filas: readonly FilaDelInforme[]): LineaDeVoz[] {
  const cuenta = (etiqueta: string, clase: Clase) =>
    filas.filter((f) => f.etiqueta === etiqueta && f.clase === clase).length
  return [
    ...voces.map((v) => ({
      etiqueta: v.etiqueta,
      nombre: v.nombrePropuesto,
      estado: v.estado,
      origen: v.origenDelNombre,
      seguro: cuenta(v.etiqueta, "seguro"),
      dudoso: cuenta(v.etiqueta, "dudoso"),
    })),
    {
      etiqueta: null,
      nombre: "sin calce",
      estado: null,
      origen: null,
      seguro: 0,
      dudoso: 0,
      sinCalce: filas.filter((f) => f.clase === "sin_calce").length,
    },
  ]
}

const LARGO_DE_EXTRACTO = 200

/** The quote as the report shows it: whole up to 200 characters, else cut there with an ellipsis. */
export function extracto(cita: string): string {
  return cita.length <= LARGO_DE_EXTRACTO ? cita : `${cita.slice(0, LARGO_DE_EXTRACTO).trimEnd()}…`
}

export interface Muestra {
  afirmacionId: string
  segundo: number
  enlace: string
  cita: string
  etiqueta: string | null
  nombrePropuesto: string | null
  estadoDeVoz: VozDelInforme["estado"] | null
}

/** Safe rows for Federico to listen to: chosen by a hash of the claim id, so a rerun shows the same ones. */
export function muestras(
  filas: readonly FilaDelInforme[],
  voces: readonly VozDelInforme[],
  url: string,
  cuantas: number,
): Muestra[] {
  const orden = (id: string) => createHash("sha256").update(id).digest("hex")
  return filas
    .filter((f): f is FilaDelInforme & { segundo: number } => f.clase === "seguro" && f.segundo !== null)
    .sort((a, b) => orden(a.afirmacionId).localeCompare(orden(b.afirmacionId)))
    .slice(0, cuantas)
    .flatMap((f) => {
      const enlace = enlaceAlSegundo(url, f.segundo)
      if (!enlace) return []
      const voz = voces.find((v) => v.etiqueta === f.etiqueta)
      return [
        {
          afirmacionId: f.afirmacionId,
          segundo: f.segundo,
          enlace,
          cita: extracto(f.cita),
          etiqueta: f.etiqueta,
          nombrePropuesto: voz?.nombrePropuesto ?? null,
          estadoDeVoz: voz?.estado ?? null,
        },
      ]
    })
}

export interface NoSegura {
  afirmacionId: string
  clase: Exclude<Clase, "seguro">
  puntaje: number
  cita: string
  enlace: string | null
}

/** Every claim aplicar leaves as it is: doubtful first, best score first, so the near misses lead. */
export function noSeguras(filas: readonly FilaDelInforme[], url: string): NoSegura[] {
  return filas
    .flatMap((f) =>
      f.clase === "seguro"
        ? []
        : [
            {
              afirmacionId: f.afirmacionId,
              clase: f.clase,
              puntaje: f.puntaje,
              cita: extracto(f.cita),
              enlace: f.segundo === null ? null : enlaceAlSegundo(url, f.segundo),
            },
          ],
    )
    .sort(
      (a, b) =>
        Number(a.clase === "sin_calce") - Number(b.clase === "sin_calce") ||
        b.puntaje - a.puntaje ||
        a.afirmacionId.localeCompare(b.afirmacionId),
    )
}
