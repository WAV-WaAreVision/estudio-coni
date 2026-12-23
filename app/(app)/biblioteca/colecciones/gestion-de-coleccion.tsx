"use client"

import { type FormEvent, useEffect, useId, useRef, useState } from "react"
import { Boton } from "@/components/ui/boton"
import { ConfirmacionEnLinea } from "@/components/ui/confirmacion-en-linea"
import { LineaDeError } from "@/components/ui/linea-de-error"
import { useAccion } from "@/components/use-accion"
import { useIrA } from "@/components/use-ir-a"
import { nombreDeColeccionValido, RUTA_DE_COLECCIONES, TEXTOS_DE_COLECCIONES as T } from "@/lib/dominio/colecciones"
import { Campo, CLASES_DE_CAMPO } from "../campo"
import { borrarColeccionAccion, quitarDeColeccionAccion, renombrarColeccionAccion } from "./acciones"

/**
 * Closing unmounts what held the focus (a form, a question): once the button is drawn again, the focus goes back to it.
 */
function useFocoAlCerrar(abierto: boolean) {
  const boton = useRef<HTMLButtonElement>(null)
  const [devolver, setDevolver] = useState(false)
  useEffect(() => {
    if (!devolver || abierto) return
    boton.current?.focus()
    setDevolver(false)
  }, [devolver, abierto])
  return { boton, devolverFoco: () => setDevolver(true) }
}

/** Rename in line: the same field rules as «Nueva colección» (characters, not UTF-16 units; no maxLength). */
export function RenombrarColeccion({ coleccionId, nombre }: { coleccionId: string; nombre: string }) {
  const id = `${useId()}-nombre`
  const [editando, setEditando] = useState(false)
  const [valor, setValor] = useState(nombre)
  const { boton, devolverFoco } = useFocoAlCerrar(editando)
  const { pendiente, error, ejecutar, limpiarError } = useAccion()
  const limpio = valor.trim()
  const valido = nombreDeColeccionValido(limpio)

  function abrir(): void {
    setValor(nombre)
    setEditando(true)
  }

  function cerrar(): void {
    limpiarError()
    setEditando(false)
    devolverFoco()
  }

  function alEnviar(evento: FormEvent<HTMLFormElement>): void {
    evento.preventDefault()
    if (!valido || pendiente) return
    ejecutar(() => renombrarColeccionAccion({ coleccionId, nombre: limpio }), cerrar)
  }

  if (!editando)
    return (
      <Boton ref={boton} variante="callado" onClick={abrir}>
        {T.renombrar}
      </Boton>
    )
  return (
    <form onSubmit={alEnviar} className="grid w-full max-w-md gap-3">
      <Campo id={id} etiqueta={T.nombreDeLaColeccion} ayuda={T.largoMaximo}>
        <input
          id={id}
          className={CLASES_DE_CAMPO}
          value={valor}
          autoComplete="off"
          aria-describedby={`${id}-ayuda`}
          onChange={(evento) => setValor(evento.target.value)}
        />
      </Campo>
      <div className="flex flex-wrap gap-3">
        <Boton type="submit" variante="secundario" tamano="chico" cargando={pendiente} deshabilitado={!valido}>
          {T.guardar}
        </Boton>
        <Boton variante="callado" onClick={cerrar}>
          {T.cancelar}
        </Boton>
      </div>
      {error ? <LineaDeError>{error}</LineaDeError> : null}
    </form>
  )
}

/** Delete with the question in line, in place of the button (no modal); then back to the list. */
export function BorrarColeccion({ coleccionId, nombre }: { coleccionId: string; nombre: string }) {
  // What started the trip: a tap inside it does not end the watch (useIrA).
  const zona = useRef<HTMLDivElement>(null)
  const [preguntando, setPreguntando] = useState(false)
  const { boton, devolverFoco } = useFocoAlCerrar(preguntando)
  const { pendiente, error, ejecutar, limpiarError } = useAccion()
  const { ir, yendo, error: errorAlIr } = useIrA()

  function confirmar(): void {
    if (pendiente || yendo || errorAlIr !== null) return
    ejecutar(
      () => borrarColeccionAccion({ coleccionId }),
      () => ir(RUTA_DE_COLECCIONES, zona.current),
    )
  }

  return (
    <div ref={zona} className="grid justify-items-start gap-2">
      {preguntando ? (
        <ConfirmacionEnLinea
          trato="destructivo"
          pregunta={T.preguntaDeBorrado(nombre)}
          confirmar={T.borrar}
          volver={T.cancelar}
          cargando={(pendiente || yendo) && errorAlIr === null}
          // Deleted, and only the next screen failed: a second tap would only say it again.
          deshabilitado={errorAlIr !== null}
          error={error ?? errorAlIr}
          alConfirmar={confirmar}
          alVolver={() => {
            limpiarError()
            setPreguntando(false)
            devolverFoco()
          }}
        />
      ) : (
        <Boton ref={boton} variante="callado" onClick={() => setPreguntando(true)}>
          {T.borrar}
        </Boton>
      )}
    </div>
  )
}

export function QuitarDeColeccion({ coleccionId, afirmacionId }: { coleccionId: string; afirmacionId: string }) {
  const { pendiente, error, ejecutar } = useAccion()
  return (
    <div className="grid justify-items-start gap-2">
      <Boton
        variante="callado"
        cargando={pendiente}
        onClick={() => {
          if (pendiente) return
          ejecutar(() => quitarDeColeccionAccion({ coleccionId, afirmacionId }))
        }}
      >
        {T.quitar}
      </Boton>
      {error ? <LineaDeError>{error}</LineaDeError> : null}
    </div>
  )
}
