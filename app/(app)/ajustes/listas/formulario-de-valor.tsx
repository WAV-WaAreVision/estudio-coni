"use client"

import { type FormEvent, useId, useRef, useState } from "react"
import { CLASES_DE_CAMPO } from "@/app/(app)/biblioteca/campo"
import { BorradorRecuperado } from "@/components/borrador-recuperado"
import { Boton } from "@/components/ui/boton"
import { LineaDeError } from "@/components/ui/linea-de-error"
import { useBorrador } from "@/components/use-borrador"
import {
  ACTIVACIONES,
  type Activacion,
  type CamposDeValor,
  GRUPOS_DE_EMOCION,
  type Grupo,
  TEXTOS_DE_LISTAS,
} from "@/lib/dominio/listas"

/** A new value's draft id. `claveNueva` never puts «+» in a key, so a value saved as `nuevo` keeps its own draft. */
export const idDelBorradorDeValorNuevo = (clave: string): string => `${clave}:+nuevo`

interface Propiedades {
  /** Names the form: «Agregar valor», «Editar Agobio», «Crear valor». */
  titulo: string
  inicial: CamposDeValor
  /** Emotions: their group (required) and activation. */
  conGrupos: boolean
  /** The submit's label, which says the change goes to the draft. */
  guardar: string
  pendiente: boolean
  error: string | null
  /** Where the description's draft lives (28d): `<clave>:<valor>`, or `idDelBorradorDeValorNuevo` for a new value. */
  idDelBorrador: string
  /** A create form: after a save the next one opens empty, so a draft typed meanwhile sits on "". */
  esNuevo: boolean
  /** `alGuardarse` is for the parent's success callback: the form cannot see the result. */
  alGuardar: (campos: CamposDeValor, alGuardarse: () => void) => void
  alCerrar: () => void
}

const esGrupo = (valor: string): valor is Grupo => GRUPOS_DE_EMOCION.some(([grupo]) => grupo === valor)
const esActivacion = (valor: string): valor is Activacion => ACTIVACIONES.some((a) => a === valor)

/** A value's name, description and, for an emotion, group and activation. Checks what the database would refuse. */
export function FormularioDeValor({
  titulo,
  inicial,
  conGrupos,
  guardar,
  pendiente,
  error,
  idDelBorrador,
  esNuevo,
  alGuardar,
  alCerrar,
}: Propiedades) {
  const id = useId()
  const [etiqueta, setEtiqueta] = useState(inicial.etiqueta)
  const [descripcion, setDescripcion] = useState(inicial.descripcion)
  const cajaDeDescripcion = useRef<HTMLTextAreaElement>(null)
  const borradorDeDescripcion = useBorrador({
    campo: "valor-descripcion",
    id: idDelBorrador,
    valor: descripcion,
    guardado: inicial.descripcion,
    caja: cajaDeDescripcion,
  })
  const [grupo, setGrupo] = useState<string>(inicial.grupo ?? "")
  const [activacion, setActivacion] = useState<string>(inicial.activacion ?? "")
  const [aviso, setAviso] = useState<string | null>(null)

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault()
    setAviso(null)
    if (etiqueta.trim() === "") {
      setAviso(TEXTOS_DE_LISTAS.faltaEtiqueta)
      return
    }
    if (conGrupos && !esGrupo(grupo)) {
      setAviso(TEXTOS_DE_LISTAS.faltaGrupo)
      return
    }
    const enviada = descripcion
    // What the next form of this id opens with: a new value's form starts empty, an edit with what was saved (the
    // list keeps the description trimmed).
    const guardadaAhora = esNuevo ? "" : enviada.trim()
    alGuardar(
      {
        etiqueta,
        descripcion,
        ...(conGrupos && esGrupo(grupo) ? { grupo } : {}),
        ...(conGrupos && esActivacion(activacion) ? { activacion } : {}),
      },
      // The box stays editable while it saves: what she typed since stays as the draft.
      () => borradorDeDescripcion.limpiarSiSigue(enviada, guardadaAhora),
    )
  }

  const problema = aviso ?? error
  return (
    <form aria-label={titulo} className="grid gap-3 border-t border-hilo pt-3" onSubmit={enviar}>
      <div className="grid gap-1.5">
        <label htmlFor={`${id}-etiqueta`} className="text-cuerpo font-semibold">
          {TEXTOS_DE_LISTAS.nombre}
        </label>
        <input
          id={`${id}-etiqueta`}
          className={CLASES_DE_CAMPO}
          value={etiqueta}
          maxLength={120}
          onChange={(evento) => setEtiqueta(evento.target.value)}
        />
      </div>
      <div className="grid gap-1.5">
        <label htmlFor={`${id}-descripcion`} className="text-cuerpo font-semibold">
          {TEXTOS_DE_LISTAS.descripcion}
        </label>
        {borradorDeDescripcion.recuperado ? (
          <BorradorRecuperado
            recuperado={borradorDeDescripcion.recuperado}
            alUsar={() => setDescripcion(borradorDeDescripcion.usar())}
            alDescartar={borradorDeDescripcion.descartar}
          />
        ) : null}
        <textarea
          ref={cajaDeDescripcion}
          id={`${id}-descripcion`}
          className={CLASES_DE_CAMPO}
          rows={2}
          value={descripcion}
          maxLength={500}
          onChange={(evento) => setDescripcion(evento.target.value)}
        />
      </div>
      {conGrupos ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="grid gap-1.5">
            <label htmlFor={`${id}-grupo`} className="text-cuerpo font-semibold">
              {TEXTOS_DE_LISTAS.grupo}
            </label>
            <select
              id={`${id}-grupo`}
              className={CLASES_DE_CAMPO}
              value={grupo}
              onChange={(evento) => setGrupo(evento.target.value)}
            >
              <option value="">{TEXTOS_DE_LISTAS.eligeGrupo}</option>
              {GRUPOS_DE_EMOCION.map(([valor, nombre]) => (
                <option key={valor} value={valor}>
                  {nombre}
                </option>
              ))}
            </select>
          </div>
          <div className="grid gap-1.5">
            <label htmlFor={`${id}-activacion`} className="text-cuerpo font-semibold">
              {TEXTOS_DE_LISTAS.activacion}
            </label>
            <select
              id={`${id}-activacion`}
              className={CLASES_DE_CAMPO}
              value={activacion}
              onChange={(evento) => setActivacion(evento.target.value)}
            >
              <option value="">{TEXTOS_DE_LISTAS.sinActivacion}</option>
              {ACTIVACIONES.map((nivel) => (
                <option key={nivel} value={nivel}>
                  {nivel}
                </option>
              ))}
            </select>
          </div>
        </div>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Boton type="submit" tamano="chico" cargando={pendiente}>
          {guardar}
        </Boton>
        <Boton variante="callado" tamano="chico" onClick={alCerrar}>
          {TEXTOS_DE_LISTAS.cerrar}
        </Boton>
      </div>
      {problema ? <LineaDeError>{problema}</LineaDeError> : null}
    </form>
  )
}
