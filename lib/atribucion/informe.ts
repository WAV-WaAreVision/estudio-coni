import { createHash } from "node:crypto"
import type { Clase } from "@/lib/atribucion/calce"
import type { OrigenDelNombre } from "@/lib/dominio/biblioteca/voces"
import { enlaceAlSegundo } from "@/lib/dominio/biblioteca/youtube"

export interface FilaDelInforme {
  afirmacionId: string
  clase: Clase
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

/** Safe rows for Federico to listen to: chosen by a hash of the claim id, so a rerun shows the same ones. */
export function muestras(
  filas: readonly FilaDelInforme[],
  url: string,
  cuantas: number,
): { afirmacionId: string; segundo: number; enlace: string }[] {
  const orden = (id: string) => createHash("sha256").update(id).digest("hex")
  return filas
    .filter((f): f is FilaDelInforme & { segundo: number } => f.clase === "seguro" && f.segundo !== null)
    .sort((a, b) => orden(a.afirmacionId).localeCompare(orden(b.afirmacionId)))
    .slice(0, cuantas)
    .flatMap((f) => {
      const enlace = enlaceAlSegundo(url, f.segundo)
      return enlace ? [{ afirmacionId: f.afirmacionId, segundo: f.segundo, enlace }] : []
    })
}
