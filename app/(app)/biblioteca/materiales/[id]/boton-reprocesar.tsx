"use client"

import type { Rol } from "@/lib/dominio/biblioteca/modelo"
import { costoDeAccion, textoDePrecio } from "@/lib/dominio/costo-de-accion"
import { reprocesarMaterialAccion } from "../../acciones"
import { BotonQuePregunta } from "../../boton-que-pregunta"

const CUESTA_COMO_LA_PRIMERA = "Reprocesar cuesta más o menos lo mismo que la primera vez."
const SE_PIERDE_REFERENTE =
  "Se borran las ideas sacadas de este material y se vuelven a sacar, y se pierde lo que corregiste en sus etiquetas."
const SE_PIERDE_ESTRATEGIA = "La ficha de este material se reemplaza por una nueva, también lo que editaste."

export const PREGUNTA_REPROCESAR = `${CUESTA_COMO_LA_PRIMERA} ${SE_PIERDE_REFERENTE}`
export const PREGUNTA_REPROCESAR_ESTRATEGIA = `${CUESTA_COMO_LA_PRIMERA} ${SE_PIERDE_ESTRATEGIA}`

const precioDelMaterial = (costoUsd: number) =>
  textoDePrecio(costoDeAccion({ tipo: "material", estimadoUsd: costoUsd }))

/** `costoUsd`: `materiales.costo_estimado_usd`; without it the question keeps «más o menos lo mismo». */
export function preguntaReprocesar(rol: Rol, costoUsd: number | null): string {
  const cuesta = costoUsd === null ? CUESTA_COMO_LA_PRIMERA : `Reprocesar cuesta ${precioDelMaterial(costoUsd)}.`
  return `${cuesta} ${rol === "estrategia" ? SE_PIERDE_ESTRATEGIA : SE_PIERDE_REFERENTE}`
}

export function BotonReprocesar({
  materialId,
  rol,
  costoUsd = null,
}: {
  materialId: string
  rol: Rol
  costoUsd?: number | null
}) {
  return (
    <BotonQuePregunta
      etiqueta="Reprocesar"
      precio={costoUsd === null ? undefined : precioDelMaterial(costoUsd)}
      pregunta={preguntaReprocesar(rol, costoUsd)}
      confirmar="Sí, reprocesar"
      alConfirmar={() => reprocesarMaterialAccion(materialId)}
    />
  )
}
