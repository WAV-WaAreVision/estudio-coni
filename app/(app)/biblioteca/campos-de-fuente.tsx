"use client"

import {
  ANIO_FUERA_DE_RANGO,
  anioDeTexto,
  type FuenteDeLista,
  type FuenteEscrita,
  LARGO_DE_ENLACE,
  LARGO_DE_NOMBRE_DE_FUENTE,
  LARGO_DE_ORGANIZADOR,
  validarFuente,
} from "@/lib/dominio/biblioteca/fuentes"
import { Campo, CLASES_DE_CAMPO } from "./campo"

/** What the four fields hold, as typed: the year is text until it is read. */
export interface ValoresDeFuente {
  nombre: string
  anio: string
  organizador: string
  enlace: string
}

export const VALORES_VACIOS: ValoresDeFuente = { nombre: "", anio: "", organizador: "", enlace: "" }

export function valoresDe(fuente: FuenteDeLista): ValoresDeFuente {
  return {
    nombre: fuente.nombre,
    anio: fuente.anio === null ? "" : String(fuente.anio),
    organizador: fuente.organizador ?? "",
    enlace: fuente.enlace ?? "",
  }
}

/** The event she wrote, or the first problem in the words the server would use. */
export function leerValores(
  valores: ValoresDeFuente,
): { ok: true; fuente: FuenteEscrita } | { ok: false; error: string } {
  const anio = anioDeTexto(valores.anio)
  if (anio === undefined) return { ok: false, error: ANIO_FUERA_DE_RANGO }
  const fuente = { nombre: valores.nombre.trim(), anio, organizador: valores.organizador, enlace: valores.enlace }
  const problema = validarFuente(fuente)
  return problema === null ? { ok: true, fuente } : { ok: false, error: problema }
}

const LARGO_DE_ANIO = 4

/** An Enter inside these fields must not send a form that contains them. */
const sinEnviar = (evento: { key: string; preventDefault: () => void }) => {
  if (evento.key === "Enter") evento.preventDefault()
}

const Opcional = () => <span className="font-normal text-apagado">(opcional)</span>

interface Propiedades {
  /** This copy's own prefix (useId): the detail mounts one for the phone and one for the computer. */
  id: string
  valores: ValoresDeFuente
  alCambiar: (valores: ValoresDeFuente) => void
}

/** Name, year, organiser and link of an event («Evento nuevo» and «Editar evento»). */
export function CamposDeFuente({ id, valores, alCambiar }: Propiedades) {
  const cambiar = (campo: keyof ValoresDeFuente) => (evento: { target: { value: string } }) =>
    alCambiar({ ...valores, [campo]: evento.target.value })
  return (
    <>
      <Campo id={`${id}-fuente-nombre`} etiqueta="Nombre del evento" ayuda="Ej: Simposio de Salud Digital">
        <input
          id={`${id}-fuente-nombre`}
          type="text"
          autoComplete="off"
          maxLength={LARGO_DE_NOMBRE_DE_FUENTE}
          value={valores.nombre}
          aria-describedby={`${id}-fuente-nombre-ayuda`}
          onKeyDown={sinEnviar}
          onChange={cambiar("nombre")}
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
          value={valores.anio}
          aria-describedby={`${id}-fuente-anio-ayuda`}
          onKeyDown={sinEnviar}
          onChange={cambiar("anio")}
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
          value={valores.organizador}
          aria-describedby={`${id}-fuente-organizador-ayuda`}
          onKeyDown={sinEnviar}
          onChange={cambiar("organizador")}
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
          value={valores.enlace}
          aria-describedby={`${id}-fuente-enlace-ayuda`}
          onKeyDown={sinEnviar}
          onChange={cambiar("enlace")}
          className={CLASES_DE_CAMPO}
        />
      </Campo>
    </>
  )
}
