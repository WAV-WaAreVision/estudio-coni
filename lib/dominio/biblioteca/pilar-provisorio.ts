import { NOMBRE_DE_RED, REDES } from "@/lib/dominio/pilares"
import type { PilarDeGancho } from "./ganchos"

/** Change 6c-4: a pillar of the nearest topic of a claim without topic. Its name comes from `categorias`. */
export type PilarProvisorio = Pick<PilarDeGancho, "red" | "pilarId" | "nombre">

export const SIN_TEMA_AUN = "Sin tema todavía"
export const MARCA_PROVISORIO = "provisorio"
export const TITULO_PILAR_PROVISORIO = "Pilar provisorio"

/** «X (LinkedIn) · Y (Instagram)»: each network's pillars, in the networks' order; null without any. */
export function textoDePilaresProvisorios(pilares: readonly Pick<PilarProvisorio, "red" | "nombre">[]): string | null {
  const partes = REDES.flatMap((red) => {
    const nombres = pilares.filter((pilar) => pilar.red === red).map((pilar) => pilar.nombre)
    return nombres.length > 0 ? [`${nombres.join(", ")} (${NOMBRE_DE_RED[red]})`] : []
  })
  return partes.length > 0 ? partes.join(" · ") : null
}

/** The muted line of a hook in the table and the card: only its provisional pillars count. */
export function lineaDePilarProvisorio(pilares: readonly PilarDeGancho[]): string | null {
  const texto = textoDePilaresProvisorios(pilares.filter((pilar) => pilar.provisorio === true))
  return texto ? `${TITULO_PILAR_PROVISORIO}: ${texto}` : null
}
