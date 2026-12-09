"use client"

import { useEffect, useId, useRef, useState } from "react"
import { Boton } from "@/components/ui/boton"
import { LineaDeError } from "@/components/ui/linea-de-error"
import { LineaDeEstado } from "@/components/ui/linea-de-estado"
import { useAccion } from "@/components/use-accion"
import type { FuenteDelMaterial } from "@/lib/datos/biblioteca"
import type { FuenteDeLista } from "@/lib/dominio/biblioteca/fuentes"
import { asignarFuenteAccion, crearFuenteAccion, editarFuenteAccion } from "../../acciones"
import { CamposDeFuente, leerValores, type ValoresDeFuente, valoresDe } from "../../campos-de-fuente"
import { SelectorDeFuente } from "../../selector-de-fuente"

export const AVISO_DE_EVENTO_COMPARTIDO = (materiales: number) =>
  `Cambia en los ${materiales} materiales de este evento.`

interface Propiedades {
  materialId: string
  fuentes: FuenteDeLista[]
  /** The event it comes from, with how many visible materials share it; null when it has none. */
  fuente: FuenteDelMaterial | null
}

/** The event of a material (5b-1): change it, take it out, or edit the event itself, next to its author and role. */
export function EventoDelMaterial({ materialId, fuentes, fuente }: Propiedades) {
  const id = useId()
  const deLaPagina = fuente?.id ?? null
  const [fuenteId, setFuenteId] = useState<string | null>(deLaPagina)
  // The page mounts a phone copy and a computer copy: when the refresh brings another event, this copy shows it too.
  const [leida, setLeida] = useState<string | null>(deLaPagina)
  if (leida !== deLaPagina) {
    setLeida(deLaPagina)
    setFuenteId(deLaPagina)
  }
  const [editando, setEditando] = useState(false)
  const [valores, setValores] = useState<ValoresDeFuente | null>(null)
  /** What the form refused before asking the server, in the same words the server would use. */
  const [problema, setProblema] = useState<string | null>(null)
  const [enfocar, setEnfocar] = useState<"abrir" | "nombre" | null>(null)
  const abrir = useRef<HTMLButtonElement>(null)
  const asignacion = useAccion()
  const edicion = useAccion()

  // The element to focus only exists after the render that shows it.
  useEffect(() => {
    const destino =
      enfocar === "abrir" && !editando
        ? abrir.current
        : enfocar === "nombre" && editando
          ? document.getElementById(`${id}-fuente-nombre`)
          : null
    if (!destino) return
    destino.focus()
    setEnfocar(null)
  }, [enfocar, editando, id])

  function cambiar(nuevo: string | null) {
    const anterior = fuenteId
    if (nuevo === anterior) return
    // Shown right away; a refusal puts the previous event back.
    setFuenteId(nuevo)
    asignacion.ejecutar(
      () => asignarFuenteAccion({ materialId, fuenteId: nuevo }),
      undefined,
      () => setFuenteId(anterior),
    )
  }

  function cerrar() {
    edicion.limpiarError()
    setProblema(null)
    setEditando(false)
    setEnfocar("abrir")
  }

  function guardar(actual: FuenteDelMaterial, escritos: ValoresDeFuente) {
    edicion.limpiarError()
    const leida = leerValores(escritos)
    setProblema(leida.ok ? null : leida.error)
    if (!leida.ok) return
    edicion.ejecutar(() => editarFuenteAccion({ fuenteId: actual.id, ...leida.fuente }), cerrar)
  }

  // «Editar evento» edits the event the page read; after a change it comes back with the refreshed page.
  const editable = fuente !== null && fuente.id === fuenteId ? fuente : null

  return (
    <section aria-labelledby={`${id}-titulo`} className="grid gap-2">
      <h2 id={`${id}-titulo`} className="text-cuerpo font-semibold">
        Evento
      </h2>
      {editando && editable && valores ? (
        <div className="grid gap-3 rounded-panel bg-piedra p-4 shadow-relieve">
          {editable.materiales > 1 ? (
            <LineaDeEstado tipo="aviso" titulo={AVISO_DE_EVENTO_COMPARTIDO(editable.materiales)} />
          ) : null}
          <CamposDeFuente id={id} valores={valores} alCambiar={setValores} />
          {(problema ?? edicion.error) ? <LineaDeError>{problema ?? edicion.error}</LineaDeError> : null}
          <Boton cargando={edicion.pendiente} onClick={() => guardar(editable, valores)}>
            Guardar evento
          </Boton>
          <Boton variante="callado" deshabilitado={edicion.pendiente} onClick={cerrar}>
            Cancelar
          </Boton>
        </div>
      ) : (
        <>
          <SelectorDeFuente
            fuentes={fuentes}
            valor={fuenteId}
            alCambiar={cambiar}
            alCrear={crearFuenteAccion}
            deshabilitado={asignacion.pendiente}
          />
          {asignacion.error ? <LineaDeError>{asignacion.error}</LineaDeError> : null}
          {editable ? (
            <Boton
              ref={abrir}
              variante="secundario"
              tamano="chico"
              className="w-fit"
              deshabilitado={asignacion.pendiente}
              onClick={() => {
                setValores(valoresDe(editable))
                setEditando(true)
                setEnfocar("nombre")
              }}
            >
              Editar evento
            </Boton>
          ) : null}
        </>
      )}
    </section>
  )
}
