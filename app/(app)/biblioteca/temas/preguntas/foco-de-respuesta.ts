import { type RefObject, useEffect } from "react"
import type { PreguntaDeInteres } from "@/lib/dominio/biblioteca/preguntas-de-interes"

// A card she answered here comes back done once the page refreshes, remounted under a new key: it takes the focus on
// its state line (as in the label batch, 6c-2). Module state, because the card that acted is gone by then; it expires
// so a later visit never takes it.
let respuestaPendiente: { posicion: number; temaId: string; hasta: number } | null = null
const VIDA_DEL_FOCO_MS = 10_000

export function recordarRespuesta(p: Pick<PreguntaDeInteres, "posicion" | "temaId">) {
  respuestaPendiente = { posicion: p.posicion, temaId: p.temaId, hasta: Date.now() + VIDA_DEL_FOCO_MS }
}

/** On mount only: a card that just became done (answered or anchored here) takes the focus on its state line. */
export function useFocoDeRespuesta(
  p: Pick<PreguntaDeInteres, "posicion" | "temaId" | "estado">,
  estadoRef: RefObject<HTMLParagraphElement | null>,
) {
  // biome-ignore lint/correctness/useExhaustiveDependencies: only on mount, when a card that just became done appears.
  useEffect(() => {
    const pendiente = respuestaPendiente
    if (p.estado === "pendiente" || !pendiente || pendiente.hasta < Date.now()) return
    if (pendiente.posicion !== p.posicion || pendiente.temaId !== p.temaId) return
    respuestaPendiente = null
    estadoRef.current?.focus()
  }, [])
}
