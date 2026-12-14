import type { Calce } from "@/lib/atribucion/calce"
import type { VozDelMaterial } from "@/lib/ingesta/voces"

export type UbicacionDeVoz = { segundo: number; hasta: number; hablante: string; pista: "voz" }

export type Decision =
  | { tipo: "nada" }
  | { tipo: "minuto"; ubicacion: UbicacionDeVoz }
  | { tipo: "autor"; ubicacion: UbicacionDeVoz; vozId: string; autorId: string }

/**
 * Spec 5e, «The rule that keeps authors»: a claim only takes a voice whose person Coni has (a confirmed author, not the
 * audience). Any other voice would hand the claim's author to contar_afirmaciones_de_voces, which empties it.
 */
export function decidir(calce: Calce, voz: VozDelMaterial | null): Decision {
  if (calce.clase !== "seguro" || calce.etiqueta === null || calce.segundo === null || calce.hasta === null)
    return { tipo: "nada" }
  const ubicacion: UbicacionDeVoz = {
    segundo: calce.segundo,
    hasta: calce.hasta,
    hablante: calce.etiqueta,
    pista: "voz",
  }
  if (voz && voz.autorId !== null && voz.rol !== "publico")
    return { tipo: "autor", ubicacion, vozId: voz.id, autorId: voz.autorId }
  return { tipo: "minuto", ubicacion }
}
