"use client"

import { BookmarkSimple } from "@phosphor-icons/react"
import { type FormEvent, useEffect, useId, useRef, useState } from "react"
import { Boton } from "@/components/ui/boton"
import { ICONO } from "@/components/ui/icono"
import { LineaDeError } from "@/components/ui/linea-de-error"
import { useAccion } from "@/components/use-accion"
import { type ColeccionBreve, LARGO_MAXIMO_DEL_NOMBRE, TEXTOS_DE_COLECCIONES as T } from "@/lib/dominio/colecciones"
import { Campo, CLASES_DE_CAMPO } from "../campo"
import { agregarAColeccionAccion } from "./acciones"

interface PropiedadesDeGuardar {
  afirmacionId: string
  /** null: it could not be read, so the card offers nothing rather than a wrong «Confirma el autor». */
  autorConfirmado: boolean | null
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
  const idDelPanel = `${id}-elegir`
  const idDelNombre = `${id}-nombre`
  const boton = useRef<HTMLButtonElement>(null)
  const [abierto, setAbierto] = useState(false)
  const [nombreNuevo, setNombreNuevo] = useState("")
  // What this card just did; otherwise what the page says (it follows a refresh instead of a copy of the first props).
  const [recien, setRecien] = useState<string | null>(null)
  const primera = props.guardadaEn[0]
  const aviso = recien ?? (primera ? T.guardadaEn(primera.nombre) : null)
  const { pendiente, error, ejecutar } = useAccion()

  useEffect(() => {
    if (!abierto) return
    // On the document, not the picker: Safari does not focus a button on a tap, so after one the focus is on the body.
    const alPulsar = (evento: KeyboardEvent) => {
      if (evento.key !== "Escape") return
      setAbierto(false)
      boton.current?.focus()
    }
    document.addEventListener("keydown", alPulsar)
    return () => document.removeEventListener("keydown", alPulsar)
  }, [abierto])

  if (props.autorConfirmado === null) return null
  if (!props.autorConfirmado) return <p className="text-meta text-apagado">{T.confirmaElAutor}</p>

  const nombreLimpio = nombreNuevo.trim()
  const puedeCrear = nombreValido(nombreLimpio)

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
        setRecien(yaEstaba ? T.yaEstaba : T.guardadaEn(coleccion.nombre))
        setNombreNuevo("")
        setAbierto(false)
        boton.current?.focus()
      },
    )
  }

  function alEnviar(evento: FormEvent<HTMLFormElement>): void {
    evento.preventDefault()
    if (!puedeCrear) return
    guardar({ nombreNuevo: nombreLimpio })
  }

  return (
    <div className="grid justify-items-start gap-2">
      <Boton
        ref={boton}
        variante="secundario"
        tamano="chico"
        aria-expanded={abierto}
        aria-controls={abierto ? idDelPanel : undefined}
        cargando={pendiente}
        onClick={() => setAbierto((antes) => !antes)}
        icono={<BookmarkSimple aria-hidden="true" size={ICONO.medio} />}
      >
        {T.guardarEnColeccion}
      </Boton>
      {abierto ? (
        <div id={idDelPanel} className="grid w-full gap-3 rounded-panel bg-piedra-honda p-3 shadow-hundido">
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
          <form onSubmit={alEnviar}>
            <fieldset className="grid gap-2">
              <legend className="mb-2 text-meta font-semibold">{T.nuevaColeccion}</legend>
              <Campo id={idDelNombre} etiqueta={T.nombreDeLaColeccion} ayuda={T.largoMaximo}>
                <input
                  id={idDelNombre}
                  className={CLASES_DE_CAMPO}
                  value={nombreNuevo}
                  autoComplete="off"
                  aria-describedby={`${idDelNombre}-ayuda`}
                  onChange={(evento) => setNombreNuevo(evento.target.value)}
                />
              </Campo>
              <Boton type="submit" variante="secundario" tamano="chico" deshabilitado={!puedeCrear || pendiente}>
                {T.guardar}
              </Boton>
            </fieldset>
          </form>
        </div>
      ) : null}
      {/* Always mounted (a live region that appears with its text is often not announced); empty, it takes no gap. */}
      <output className="text-meta font-semibold empty:sr-only">{abierto ? null : aviso}</output>
      {error ? <LineaDeError>{error}</LineaDeError> : null}
    </div>
  )
}
