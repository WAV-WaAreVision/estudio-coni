"use client"

import { BookmarkSimple } from "@phosphor-icons/react"
import { type FormEvent, type KeyboardEvent, useId, useRef, useState } from "react"
import { Boton } from "@/components/ui/boton"
import { ICONO } from "@/components/ui/icono"
import { LineaDeError } from "@/components/ui/linea-de-error"
import { useAccion } from "@/components/use-accion"
import { type ColeccionBreve, LARGO_MAXIMO_DEL_NOMBRE, TEXTOS_DE_COLECCIONES as T } from "@/lib/dominio/colecciones"
import { CLASES_DE_CAMPO } from "../campo"
import { agregarAColeccionAccion } from "./acciones"

interface PropiedadesDeGuardar {
  afirmacionId: string
  autorConfirmado: boolean
  guardadaEn: readonly ColeccionBreve[]
  colecciones: readonly ColeccionBreve[]
  /** A connection's bridge topic, kept with the saved idea for «Combinar en el Taller». */
  temaPuenteId: string | null
  busquedaId: string | null
}

type Destino = { coleccionId: string } | { nombreNuevo: string }

/**
 * Measured in characters (code points) like the app and the database do. A `maxLength` counts UTF-16 units and would
 * cut a name of 60 emoji that is valid.
 */
function nombreValido(nombre: string): boolean {
  const largo = [...nombre].length
  return largo > 0 && largo <= LARGO_MAXIMO_DEL_NOMBRE
}

/** The card's save control: an inline picker of her collections plus a new name (deviation 5: buttons, not a listbox). */
export function GuardarEnColeccion(props: PropiedadesDeGuardar) {
  const id = useId()
  const boton = useRef<HTMLButtonElement>(null)
  const [abierto, setAbierto] = useState(false)
  const [nombreNuevo, setNombreNuevo] = useState("")
  const primera = props.guardadaEn[0]
  const [aviso, setAviso] = useState<string | null>(primera ? T.guardadaEn(primera.nombre) : null)
  const { pendiente, error, ejecutar } = useAccion()

  if (!props.autorConfirmado) return <p className="text-meta text-apagado">{T.confirmaElAutor}</p>

  const nombreLimpio = nombreNuevo.trim()
  const puedeCrear = nombreValido(nombreLimpio)

  function cerrar(): void {
    setAbierto(false)
    boton.current?.focus()
  }

  function guardar(destino: Destino): void {
    if (pendiente) return
    ejecutar(
      () =>
        agregarAColeccionAccion({
          ...destino,
          afirmacionId: props.afirmacionId,
          temaPuenteId: props.temaPuenteId,
          busquedaId: props.busquedaId,
        }),
      ({ coleccion, yaEstaba }) => {
        setAviso(yaEstaba ? T.yaEstaba : T.guardadaEn(coleccion.nombre))
        setNombreNuevo("")
        cerrar()
      },
    )
  }

  function alEnviar(evento: FormEvent<HTMLFormElement>): void {
    evento.preventDefault()
    if (!puedeCrear) return
    guardar({ nombreNuevo: nombreLimpio })
  }

  function alTeclear(evento: KeyboardEvent<HTMLDivElement>): void {
    if (evento.key !== "Escape" || !abierto) return
    evento.stopPropagation()
    cerrar()
  }

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: Escape is caught here for every control inside the picker.
    <div className="grid justify-items-start gap-2" onKeyDown={alTeclear}>
      <Boton
        ref={boton}
        variante="secundario"
        tamano="chico"
        aria-expanded={abierto}
        aria-controls={`${id}-elegir`}
        cargando={pendiente}
        onClick={() => setAbierto((antes) => !antes)}
        icono={<BookmarkSimple aria-hidden="true" size={ICONO.medio} />}
      >
        {T.guardarEnColeccion}
      </Boton>
      {abierto ? (
        <div id={`${id}-elegir`} className="grid w-full gap-3 rounded-panel bg-piedra-honda p-3 shadow-hundido">
          {props.colecciones.length > 0 ? (
            <ul aria-label={T.colecciones} className="grid gap-1">
              {props.colecciones.map((coleccion) => (
                <li key={coleccion.id}>
                  <Boton
                    variante="callado"
                    deshabilitado={pendiente}
                    onClick={() => guardar({ coleccionId: coleccion.id })}
                  >
                    {coleccion.nombre}
                  </Boton>
                </li>
              ))}
            </ul>
          ) : null}
          <form onSubmit={alEnviar} className="grid gap-2">
            <p className="text-meta font-semibold">{T.nuevaColeccion}</p>
            <label htmlFor={`${id}-nombre`} className="text-meta">
              {T.nombreDeLaColeccion}
            </label>
            <input
              id={`${id}-nombre`}
              className={CLASES_DE_CAMPO}
              value={nombreNuevo}
              autoComplete="off"
              onChange={(evento) => setNombreNuevo(evento.target.value)}
            />
            <Boton type="submit" variante="secundario" tamano="chico" deshabilitado={!puedeCrear || pendiente}>
              {T.guardar}
            </Boton>
          </form>
        </div>
      ) : null}
      {aviso && !abierto ? <output className="text-meta font-semibold">{aviso}</output> : null}
      {error ? <LineaDeError>{error}</LineaDeError> : null}
    </div>
  )
}
