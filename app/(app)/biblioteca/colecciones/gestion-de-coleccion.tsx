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

type Panel = "renombrar" | "borrar" | null

interface PropiedadesDeAcciones {
  coleccionId: string
  nombre: string
}

/** Rename and delete side by side, one panel open at a time: opening one closes the other. */
export function AccionesDeColeccion({ coleccionId, nombre }: PropiedadesDeAcciones) {
  const [abierto, setAbierto] = useState<Panel>(null)
  const cerrar = () => setAbierto(null)
  return (
    <div className="flex flex-wrap items-start gap-3">
      <RenombrarColeccion
        coleccionId={coleccionId}
        nombre={nombre}
        abierto={abierto === "renombrar"}
        alAbrir={() => setAbierto("renombrar")}
        alCerrar={cerrar}
      />
      <BorrarColeccion
        coleccionId={coleccionId}
        nombre={nombre}
        abierto={abierto === "borrar"}
        alAbrir={() => setAbierto("borrar")}
        alCerrar={cerrar}
      />
    </div>
  )
}

interface PropiedadesDePanel extends PropiedadesDeAcciones {
  abierto: boolean
  alAbrir: () => void
  alCerrar: () => void
}

/** Rename in line: the same field rules as «Nueva colección» (characters, not UTF-16 units; no maxLength). */
function RenombrarColeccion({ coleccionId, nombre, abierto, alAbrir, alCerrar }: PropiedadesDePanel) {
  const id = `${useId()}-nombre`
  const campo = useRef<HTMLInputElement>(null)
  const [valor, setValor] = useState(nombre)
  const { boton, devolverFoco } = useFocoAlCerrar(abierto)
  const { pendiente, error, ejecutar, limpiarError } = useAccion()
  const limpio = valor.trim()
  const valido = nombreDeColeccionValido(limpio)

  useEffect(() => {
    if (abierto) campo.current?.focus()
  }, [abierto])

  function abrir(): void {
    setValor(nombre)
    limpiarError()
    alAbrir()
  }

  function cerrar(): void {
    limpiarError()
    alCerrar()
    devolverFoco()
  }

  function alEnviar(evento: FormEvent<HTMLFormElement>): void {
    evento.preventDefault()
    if (!valido || pendiente) return
    if (limpio === nombre) cerrar()
    else ejecutar(() => renombrarColeccionAccion({ coleccionId, nombre: limpio }), cerrar)
  }

  if (!abierto)
    return (
      <Boton ref={boton} variante="callado" onClick={abrir}>
        {T.renombrar}
      </Boton>
    )
  return (
    <form onSubmit={alEnviar} className="grid w-full max-w-md gap-3">
      <Campo id={id} etiqueta={T.nombreDeLaColeccion} ayuda={T.largoMaximo}>
        <input
          ref={campo}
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
function BorrarColeccion({ coleccionId, nombre, abierto, alAbrir, alCerrar }: PropiedadesDePanel) {
  // What started the trip: a tap inside it does not end the watch (useIrA).
  const zona = useRef<HTMLDivElement>(null)
  const { boton, devolverFoco } = useFocoAlCerrar(abierto)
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
      {abierto ? (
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
            alCerrar()
            devolverFoco()
          }}
        />
      ) : (
        <Boton
          ref={boton}
          variante="callado"
          onClick={() => {
            limpiarError()
            alAbrir()
          }}
        >
          {T.borrar}
        </Boton>
      )}
    </div>
  )
}

/**
 * The idea's card goes away with the refresh, and the focus with it: it waits on the collection's title (`idDelTitulo`,
 * focusable with tabIndex -1) instead of falling to the page.
 */
export function QuitarDeColeccion({
  coleccionId,
  afirmacionId,
  idDelTitulo,
}: {
  coleccionId: string
  afirmacionId: string
  idDelTitulo: string
}) {
  const { pendiente, error, ejecutar } = useAccion()
  return (
    <div className="grid justify-items-start gap-2">
      <Boton
        variante="callado"
        cargando={pendiente}
        onClick={() => {
          if (pendiente) return
          ejecutar(
            () => quitarDeColeccionAccion({ coleccionId, afirmacionId }),
            () => document.getElementById(idDelTitulo)?.focus(),
          )
        }}
      >
        {T.quitar}
      </Boton>
      {error ? <LineaDeError>{error}</LineaDeError> : null}
    </div>
  )
}
