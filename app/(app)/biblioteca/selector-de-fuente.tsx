"use client"

import { useEffect, useId, useRef, useState } from "react"
import { Boton } from "@/components/ui/boton"
import { LineaDeError } from "@/components/ui/linea-de-error"
import { useAccion } from "@/components/use-accion"
import { ERROR_GENERICO, type Resultado } from "@/lib/acciones/resultado"
import {
  ANIO_FUERA_DE_RANGO,
  anioDeTexto,
  buscarFuentes,
  etiquetaDeFuente,
  type FuenteDeLista,
  type FuenteEscrita,
  LARGO_DE_ENLACE,
  LARGO_DE_NOMBRE_DE_FUENTE,
  LARGO_DE_ORGANIZADOR,
  validarFuente,
} from "@/lib/dominio/biblioteca/fuentes"
import { Campo, CLASES_DE_CAMPO } from "./campo"

interface Propiedades {
  fuentes: FuenteDeLista[]
  /** The id of the picked event, null while the material has none. */
  valor: string | null
  alCambiar: (id: string | null) => void
  alCrear: (datos: FuenteEscrita) => Promise<Resultado<{ fuente: FuenteDeLista }>>
}

const MAXIMO_DE_RESULTADOS = 6
const LARGO_DE_ANIO = 4

/** An Enter inside these fields must not send a form that contains them. */
const sinEnviar = (evento: { key: string; preventDefault: () => void }) => {
  if (evento.key === "Enter") evento.preventDefault()
}

const cuantos = (total: number) =>
  total === 0 ? "Ningún evento se llama así todavía." : total === 1 ? "1 evento" : `${total} eventos`

const Opcional = () => <span className="font-normal text-apagado">(opcional)</span>

/**
 * The optional event of a material (5b-1): search one by name, add one («Evento nuevo») or leave it without. Built
 * like SelectorDeAutor; whoever holds it only ever sees the picked id.
 */
export function SelectorDeFuente({ fuentes: iniciales, valor, alCambiar, alCrear }: Propiedades) {
  // The material's detail mounts a copy for the phone and one for the computer: the ids are this copy's own.
  const id = useId()
  const [fuentes, setFuentes] = useState(iniciales)
  const [texto, setTexto] = useState("")
  const [buscando, setBuscando] = useState(false)
  const [creando, setCreando] = useState(false)
  const [nombre, setNombre] = useState("")
  const [anio, setAnio] = useState("")
  const [organizador, setOrganizador] = useState("")
  const [enlace, setEnlace] = useState("")
  /** What the form refused before asking the server, in the same words the server would use. */
  const [problema, setProblema] = useState<string | null>(null)
  /** "Ya existía como …": the new name was an event she already had. */
  const [yaExistia, setYaExistia] = useState<string | null>(null)
  const [enfocar, setEnfocar] = useState<"busqueda" | "boton" | null>(null)
  const busqueda = useRef<HTMLInputElement>(null)
  const boton = useRef<HTMLButtonElement>(null)
  const { pendiente: guardando, error, ejecutar, limpiarError } = useAccion()

  const elegida = fuentes.find((fuente) => fuente.id === valor)
  const cerrado = !buscando && !creando

  // The element to focus only exists after the render that shows it (and, after choosing, after the parent takes the id).
  useEffect(() => {
    const destino = enfocar === "busqueda" ? busqueda.current : enfocar === "boton" && cerrado ? boton.current : null
    if (!destino) return
    destino.focus()
    setEnfocar(null)
  }, [enfocar, cerrado])

  function cerrar() {
    setBuscando(false)
    setCreando(false)
    setTexto("")
    limpiarError()
    setProblema(null)
    setEnfocar("boton")
  }

  function elegir(fuenteId: string | null) {
    cerrar()
    alCambiar(fuenteId)
  }

  function abrirBusqueda() {
    setYaExistia(null)
    setBuscando(true)
    setEnfocar("busqueda")
  }

  function empezarNueva() {
    setNombre(texto.trim())
    setAnio("")
    setOrganizador("")
    setEnlace("")
    limpiarError()
    setProblema(null)
    setCreando(true)
  }

  function crear() {
    limpiarError()
    const anioLeido = anioDeTexto(anio)
    const escrita = { nombre: nombre.trim(), anio: anioLeido ?? null, organizador, enlace }
    const encontrado = anioLeido === undefined ? ANIO_FUERA_DE_RANGO : validarFuente(escrita)
    setProblema(encontrado)
    if (encontrado !== null) return
    const conocidas = fuentes
    ejecutar(
      async () => {
        try {
          return await alCrear(escrita)
        } catch (fallo) {
          // A rejected action (the network, the server) must not leave the button spinning or break the screen.
          console.error("No pude crear el evento", fallo)
          return { ok: false, error: ERROR_GENERICO }
        }
      },
      ({ fuente }) => {
        // crear_fuente answers the existing event when the name was already taken.
        const existente = conocidas.find((actual) => actual.id === fuente.id)
        if (!existente) setFuentes([...conocidas, fuente])
        setYaExistia(existente ? `Ya existía como ${existente.nombre}; lo elegí.` : null)
        elegir(fuente.id)
      },
    )
  }

  if (cerrado) {
    return (
      <div className="grid gap-2">
        <div className="flex items-center justify-between gap-3 rounded-bloque bg-piedra-honda p-3.5 shadow-hundido">
          {elegida ? (
            <p className="grid text-cuerpo">
              <span className="font-semibold text-tinta">{etiquetaDeFuente(elegida)}</span>
              {elegida.organizador ? <span className="text-meta text-apagado">{elegida.organizador}</span> : null}
            </p>
          ) : (
            <p className="text-cuerpo text-apagado">Sin evento</p>
          )}
          <Boton ref={boton} variante="callado" onClick={abrirBusqueda}>
            {elegida ? "Cambiar evento" : "Elegir evento"}
          </Boton>
        </div>
        <output aria-live="polite" className="block text-meta text-apagado">
          {yaExistia}
        </output>
      </div>
    )
  }

  if (creando) {
    const mensaje = problema ?? error
    return (
      <div className="grid gap-3 rounded-bloque bg-piedra-honda p-3.5">
        <Campo id={`${id}-fuente-nombre`} etiqueta="Nombre del evento" ayuda="Ej: Simposio de Salud Digital">
          <input
            id={`${id}-fuente-nombre`}
            type="text"
            autoComplete="off"
            maxLength={LARGO_DE_NOMBRE_DE_FUENTE}
            value={nombre}
            aria-describedby={`${id}-fuente-nombre-ayuda`}
            onKeyDown={sinEnviar}
            onChange={(evento) => setNombre(evento.target.value)}
            className={CLASES_DE_CAMPO}
          />
        </Campo>
        <Campo
          id={`${id}-fuente-anio`}
          etiqueta={
            <>
              Año <Opcional />
            </>
          }
          ayuda="Ej: 2025"
        >
          <input
            id={`${id}-fuente-anio`}
            type="text"
            inputMode="numeric"
            autoComplete="off"
            maxLength={LARGO_DE_ANIO}
            value={anio}
            aria-describedby={`${id}-fuente-anio-ayuda`}
            onKeyDown={sinEnviar}
            onChange={(evento) => setAnio(evento.target.value)}
            className={CLASES_DE_CAMPO}
          />
        </Campo>
        <Campo
          id={`${id}-fuente-organizador`}
          etiqueta={
            <>
              Organizador <Opcional />
            </>
          }
          ayuda="Ej: Universidad Católica"
        >
          <input
            id={`${id}-fuente-organizador`}
            type="text"
            autoComplete="off"
            maxLength={LARGO_DE_ORGANIZADOR}
            value={organizador}
            aria-describedby={`${id}-fuente-organizador-ayuda`}
            onKeyDown={sinEnviar}
            onChange={(evento) => setOrganizador(evento.target.value)}
            className={CLASES_DE_CAMPO}
          />
        </Campo>
        <Campo
          id={`${id}-fuente-enlace`}
          etiqueta={
            <>
              Enlace <Opcional />
            </>
          }
          ayuda="Ej: https://www.uc.cl/simposio"
        >
          {/* Text, not url: the browser's own check would block the whole upload form with its words, not hers. */}
          <input
            id={`${id}-fuente-enlace`}
            type="text"
            inputMode="url"
            autoComplete="off"
            maxLength={LARGO_DE_ENLACE}
            value={enlace}
            aria-describedby={`${id}-fuente-enlace-ayuda`}
            onKeyDown={sinEnviar}
            onChange={(evento) => setEnlace(evento.target.value)}
            className={CLASES_DE_CAMPO}
          />
        </Campo>
        {mensaje ? <LineaDeError>{mensaje}</LineaDeError> : null}
        <Boton variante="secundario" cargando={guardando} onClick={crear}>
          Crear evento
        </Boton>
        <Boton
          variante="callado"
          deshabilitado={guardando}
          onClick={() => {
            limpiarError()
            setProblema(null)
            setCreando(false)
          }}
        >
          Volver a buscar
        </Boton>
      </div>
    )
  }

  const encontradas = buscarFuentes(fuentes, texto)
  return (
    <div className="grid gap-3">
      <Campo id={`${id}-fuente-busqueda`} etiqueta="Evento" ayuda="Busca por nombre.">
        <input
          ref={busqueda}
          id={`${id}-fuente-busqueda`}
          type="search"
          autoComplete="off"
          value={texto}
          aria-describedby={`${id}-fuente-busqueda-ayuda`}
          onKeyDown={sinEnviar}
          onChange={(evento) => setTexto(evento.target.value)}
          className={CLASES_DE_CAMPO}
        />
      </Campo>
      {/* One live line for both cases: the count is only heard, the empty message is also seen. */}
      <output aria-live="polite" className={encontradas.length === 0 ? "block text-cuerpo text-apagado" : "sr-only"}>
        {cuantos(encontradas.length)}
      </output>
      {encontradas.length === 0 ? null : (
        <ul className="grid gap-2">
          {encontradas.slice(0, MAXIMO_DE_RESULTADOS).map((fuente) => (
            <li key={fuente.id}>
              <button
                type="button"
                onClick={() => elegir(fuente.id)}
                aria-label={etiquetaDeFuente(fuente)}
                className="grid min-h-objetivo w-full content-center gap-0.5 rounded-bloque bg-piedra px-3.5 py-2.5 text-left shadow-relieve active:shadow-hundido"
              >
                <span className="font-semibold">{etiquetaDeFuente(fuente)}</span>
                {fuente.organizador ? <span className="text-meta text-apagado">{fuente.organizador}</span> : null}
              </button>
            </li>
          ))}
        </ul>
      )}
      {encontradas.length > MAXIMO_DE_RESULTADOS ? (
        <p className="text-meta text-apagado">Escribe más del nombre para ver el resto.</p>
      ) : null}
      <Boton variante="secundario" tamano="chico" className="w-fit" onClick={empezarNueva}>
        Evento nuevo
      </Boton>
      <Boton variante="callado" tamano="chico" className="w-fit" onClick={() => elegir(null)}>
        {elegida ? "Quitar evento" : "Sin evento"}
      </Boton>
    </div>
  )
}
