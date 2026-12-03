"use client"

import { useState } from "react"
import { Boton } from "@/components/ui/boton"
import { ConfirmacionEnLinea } from "@/components/ui/confirmacion-en-linea"
import { LineaDeError } from "@/components/ui/linea-de-error"
import { useAccion } from "@/components/use-accion"
import { type ClaveDeLista, TEXTOS_DE_LISTAS } from "@/lib/dominio/listas"
import { volverAVersionAccion } from "../../acciones"

/** «Volver a esta versión» (Coni only): first what changes (lineasAlVolver), then the confirmation. */
export function VolverAVersion({
  clave,
  versionId,
  lineas,
}: {
  clave: ClaveDeLista
  versionId: number
  lineas: readonly string[]
}) {
  const [confirmando, setConfirmando] = useState(false)
  const { pendiente, error, ejecutar, limpiarError } = useAccion()
  if (!confirmando)
    return (
      <div>
        <Boton variante="secundario" tamano="chico" onClick={() => setConfirmando(true)}>
          {TEXTOS_DE_LISTAS.volverAEsta}
        </Boton>
      </div>
    )
  return (
    <div className="grid gap-2">
      <ul className="grid list-disc gap-1 pl-5 text-meta text-tinta">
        {lineas.map((linea) => (
          <li key={linea}>{linea}</li>
        ))}
      </ul>
      <ConfirmacionEnLinea
        trato="neutro"
        pregunta={TEXTOS_DE_LISTAS.preguntaVolver}
        confirmar={TEXTOS_DE_LISTAS.volverAEsta}
        volver={TEXTOS_DE_LISTAS.cancelar}
        cargando={pendiente}
        alConfirmar={() =>
          ejecutar(
            () => volverAVersionAccion({ clave, versionId }),
            () => setConfirmando(false),
          )
        }
        alVolver={() => {
          setConfirmando(false)
          limpiarError()
        }}
      />
      {error ? <LineaDeError>{error}</LineaDeError> : null}
    </div>
  )
}
