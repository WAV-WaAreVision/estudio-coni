"use client"

import { useId, useState } from "react"
import { CLASES_DE_CAMPO } from "@/app/(app)/biblioteca/campo"
import { Boton } from "@/components/ui/boton"
import { ConfirmacionEnLinea } from "@/components/ui/confirmacion-en-linea"
import { LineaDeError } from "@/components/ui/linea-de-error"
import { useAccion } from "@/components/use-accion"
import { type ClaveDeLista, TEXTOS_DE_LISTAS } from "@/lib/dominio/listas"
import { descartarBorradorAccion, publicarListaAccion } from "../acciones"

interface Propiedades {
  clave: ClaveDeLista
  /** The shown draft's revision: publishing or discarding is refused if it changed since, so she sees what goes. */
  revision: number
  /** One line per operation, with the tags it moves or keeps (lineasDelBorrador). */
  lineas: readonly string[]
  /** The draft's motivo: WAV may have written one. */
  motivoInicial: string
}

/** Spec 6d: «Cambios sin publicar» with the diff, the motivo, Publicar (Coni) and Descartar. */
export function BannerDeBorrador({ clave, revision, lineas, motivoInicial }: Propiedades) {
  const id = useId()
  const [motivo, setMotivo] = useState(motivoInicial)
  const [confirmando, setConfirmando] = useState<"publicar" | "descartar" | null>(null)
  const [aviso, setAviso] = useState<string | null>(null)
  const { pendiente, error, ejecutar, limpiarError } = useAccion()

  function pedirPublicar() {
    if (motivo.trim() === "") {
      setAviso(TEXTOS_DE_LISTAS.faltaMotivo)
      return
    }
    setAviso(null)
    setConfirmando("publicar")
  }
  function volver() {
    setConfirmando(null)
    limpiarError()
  }

  const problema = aviso ?? (confirmando === "descartar" ? null : error)
  return (
    <section aria-labelledby={`${id}-titulo`} className="grid gap-3 rounded-panel bg-piedra-alta p-4">
      <h2 id={`${id}-titulo`} className="text-cuerpo font-semibold text-tinta">
        {TEXTOS_DE_LISTAS.sinPublicar}
      </h2>
      <ul className="grid max-w-[75ch] list-disc gap-1 pl-5 text-meta text-tinta">
        {lineas.map((linea) => (
          <li key={linea}>{linea}</li>
        ))}
      </ul>
      <div className="grid gap-1.5">
        <label htmlFor={`${id}-motivo`} className="text-cuerpo font-semibold">
          {TEXTOS_DE_LISTAS.motivo}
        </label>
        <input
          id={`${id}-motivo`}
          className={CLASES_DE_CAMPO}
          value={motivo}
          maxLength={500}
          onChange={(evento) => setMotivo(evento.target.value)}
        />
      </div>
      {confirmando === "publicar" ? (
        <ConfirmacionEnLinea
          trato="neutro"
          pregunta={TEXTOS_DE_LISTAS.preguntaPublicar}
          confirmar={TEXTOS_DE_LISTAS.publicar}
          volver={TEXTOS_DE_LISTAS.volver}
          cargando={pendiente}
          alConfirmar={() => ejecutar(() => publicarListaAccion({ clave, motivo, revision }), volver)}
          alVolver={volver}
        />
      ) : confirmando === "descartar" ? (
        <ConfirmacionEnLinea
          trato="destructivo"
          pregunta={TEXTOS_DE_LISTAS.preguntaDescartar}
          confirmar={TEXTOS_DE_LISTAS.descartar}
          volver={TEXTOS_DE_LISTAS.volver}
          cargando={pendiente}
          error={error}
          alConfirmar={() => ejecutar(() => descartarBorradorAccion({ clave, revision }), volver)}
          alVolver={volver}
        />
      ) : (
        <div className="flex flex-wrap gap-2">
          <Boton tamano="chico" onClick={pedirPublicar}>
            {TEXTOS_DE_LISTAS.publicar}
          </Boton>
          <Boton variante="secundario" tamano="chico" onClick={() => setConfirmando("descartar")}>
            {TEXTOS_DE_LISTAS.descartar}
          </Boton>
        </div>
      )}
      {problema ? <LineaDeError>{problema}</LineaDeError> : null}
    </section>
  )
}
