import { z } from "zod"
import { reloj } from "@/lib/dominio/biblioteca/minutos-faltantes"
import { idDeVideo } from "@/lib/dominio/biblioteca/youtube"

export const TITULO_DE_ESCUCHAR = "Escuchar antes de firmar"
/** A claim with no end plays this long: a segment's maximum length (5a). */
export const SEGUNDOS_SIN_FIN = 30

export type OrigenDelMomento = { tipo: "youtube"; enlace: string } | { tipo: "archivo"; materialId: string }

/** Change 5d-1: where one claim of the frozen backing is said, to hear it before signing. */
export interface Momento {
  afirmacionId: string
  /** The backing's author, the one she signs; never a fresh read. */
  autor: string
  desde: number
  hasta: number | null
  origen: OrigenDelMomento
}

/** What a row needs to play: a voice card (5d-3) builds one without a claim. */
export type MomentoParaEscuchar = Pick<Momento, "autor" | "desde" | "hasta" | "origen">

export interface MaterialParaEscuchar {
  id: string
  tipo: string
  origen_url: string | null
  archivo_clave: string | null
  /** Set once the material is marked for deletion: it must no longer play. */
  borrar_desde: string | null
}

export interface FilaDeMomento {
  id: string
  ubicacion: unknown
  material: MaterialParaEscuchar | null
}

// Loose on purpose: any stored location with a second plays, whatever else it carries.
const ConSegundo = z.object({ segundo: z.number().nonnegative(), hasta: z.number().optional() })

/** A YouTube video opens at the second; an uploaded audio or video plays in the app; anything else has nothing to hear. */
export function origenDe(material: MaterialParaEscuchar): OrigenDelMomento | null {
  if (material.borrar_desde !== null) return null
  if (material.origen_url !== null && idDeVideo(material.origen_url) !== null) {
    return { tipo: "youtube", enlace: material.origen_url }
  }
  if ((material.tipo === "audio" || material.tipo === "video") && material.archivo_clave !== null) {
    return { tipo: "archivo", materialId: material.id }
  }
  return null
}

/** One moment per claim that has a second and something to play, in the backing's order. */
export function momentosDe(
  afirmaciones: readonly { id: string; autor: string }[],
  filas: readonly FilaDeMomento[],
): Momento[] {
  const porId = new Map(filas.map((fila) => [fila.id, fila]))
  return afirmaciones.flatMap((afirmacion) => {
    const fila = porId.get(afirmacion.id)
    if (!fila?.material) return []
    const ubicacion = ConSegundo.safeParse(fila.ubicacion)
    if (!ubicacion.success) return []
    const origen = origenDe(fila.material)
    if (origen === null) return []
    return [
      {
        afirmacionId: afirmacion.id,
        autor: afirmacion.autor,
        desde: ubicacion.data.segundo,
        hasta: ubicacion.data.hasta ?? null,
        origen,
      },
    ]
  })
}

export const finDelFragmento = ({ desde, hasta }: Pick<Momento, "desde" | "hasta">): number =>
  hasta !== null && hasta > desde ? hasta : desde + SEGUNDOS_SIN_FIN

/** «▶ Kilian M. Pohl · 10:21»; past an hour, h:mm:ss. */
export const etiquetaDelMomento = ({ autor, desde }: Pick<Momento, "autor" | "desde">): string =>
  `▶ ${autor} · ${reloj(desde)}`
