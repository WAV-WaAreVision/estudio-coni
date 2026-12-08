"use client"

import { useId } from "react"
import { LineaDeBloqueo } from "@/components/ui/linea-de-bloqueo"
import { costoDeAccion, textoDePrecio } from "@/lib/dominio/costo-de-accion"
import { reintentarMaterialAccion } from "./acciones"
import { BotonQuePregunta } from "./boton-que-pregunta"

export const PREGUNTA_REINTENTAR =
  "Vuelvo a procesar este material desde donde falló. Puede costar más o menos lo mismo que la primera vez."

/** `pausa`: the Biblioteca's pause text while Claude is paused (plan amendment A6); the button closes with it. */
/** `costoUsd`: `materiales.costo_estimado_usd`; without it the button shows no price rather than a guess. */
export function BotonReintentar({
  materialId,
  pausa = null,
  costoUsd = null,
}: {
  materialId: string
  pausa?: string | null
  costoUsd?: number | null
}) {
  const idDeLaPausa = useId()
  const precio =
    costoUsd === null ? undefined : textoDePrecio(costoDeAccion({ tipo: "material", estimadoUsd: costoUsd }))
  return (
    <div className="grid gap-1.5">
      <BotonQuePregunta
        etiqueta="Reintentar"
        precio={precio}
        pregunta={
          precio === undefined
            ? PREGUNTA_REINTENTAR
            : `Vuelvo a procesar este material desde donde falló. Cuesta ${precio}.`
        }
        confirmar="Sí, reintentar"
        alConfirmar={() => reintentarMaterialAccion(materialId)}
        deshabilitado={pausa !== null}
        idDeLaRazon={idDeLaPausa}
      />
      {pausa !== null ? <LineaDeBloqueo id={idDeLaPausa}>{pausa}</LineaDeBloqueo> : null}
    </div>
  )
}
