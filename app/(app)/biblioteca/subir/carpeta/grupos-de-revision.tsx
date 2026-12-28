"use client"

import Link from "next/link"
import { type ReactNode, useCallback, useId, useState } from "react"
import { Boton } from "@/components/ui/boton"
import { LineaDeBloqueo } from "@/components/ui/linea-de-bloqueo"
import { SOLO_POR_EL_NOMBRE, textoDeRepetido } from "@/lib/dominio/material-de-lote/palabras"
import type { Propuesta, Retenido } from "@/lib/dominio/material-de-lote/propuesta"
import { textoDeSenal } from "@/lib/dominio/material-de-lote/senales-de-paciente"
import type { ArchivoRevisado } from "@/lib/navegador/revisar-carpeta"
import { FotosRetenidas } from "./fotos-retenidas"

const FILAS_A_LA_VISTA = 5

interface PropiedadesDeGrupo {
  titulo: string
  /** Files, which can be more than rows: the held photos of a subfolder share one. */
  total: number
  filas: ReactNode[]
}

function Grupo({ titulo, total, filas }: PropiedadesDeGrupo) {
  const [todas, setTodas] = useState(false)
  if (total === 0) return null
  const visibles = todas ? filas : filas.slice(0, FILAS_A_LA_VISTA)
  return (
    <section className="grid gap-3">
      <h2 className="text-cuerpo font-semibold">
        {titulo} ({total})
      </h2>
      <ul className="grid gap-2">{visibles}</ul>
      {filas.length > FILAS_A_LA_VISTA ? (
        <Boton
          variante="callado"
          className="w-fit"
          aria-expanded={todas}
          aria-label={`${todas ? "Ver menos" : "Ver todos"}: ${titulo}`}
          onClick={() => setTodas(!todas)}
        >
          {todas ? "Ver menos" : `Ver todos (${filas.length})`}
        </Boton>
      ) : null}
    </section>
  )
}

function Fila({ titulo, detalle, children }: { titulo: string; detalle: string | null; children?: ReactNode }) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 rounded-bloque bg-piedra-honda p-3">
      <div className="min-w-0 flex-1 basis-60">
        <p className="text-cuerpo break-words">{titulo}</p>
        {detalle ? <p className="text-meta text-apagado">{detalle}</p> : null}
      </div>
      {children}
    </li>
  )
}

/** The file opens in its own tab, from her computer: she looks before saying it is not about a patient. */
function abrir(archivo: File) {
  const url = URL.createObjectURL(archivo)
  window.open(url, "_blank", "noopener")
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

interface PropiedadesDeRetenida {
  retenido: Retenido<ArchivoRevisado>
  bloqueo: string | null
  alDescartarSenal: (rutas: string[]) => void
}

/** One answer for a file or for all the held photos of a subfolder, and only once she opened them. */
function FilaRetenida({ retenido: { titulo, senales, archivos }, bloqueo, alDescartarSenal }: PropiedadesDeRetenida) {
  const [vista, setVista] = useState(false)
  const darPorVista = useCallback(() => setVista(true), [])
  const [abierta, setAbierta] = useState(false)
  const [primero] = archivos
  const varias = archivos.length > 1
  const nombre = varias ? `${archivos.length} imágenes de ${titulo}` : titulo
  return (
    <Fila titulo={nombre} detalle={senales.map(textoDeSenal).join(" ")}>
      <div className="flex flex-wrap gap-2">
        <Boton
          variante="secundario"
          tamano="chico"
          aria-label={`${abierta ? "Cerrar" : "Abrir"} ${nombre}`}
          aria-expanded={varias ? abierta : undefined}
          onClick={() => {
            if (varias) setAbierta(!abierta)
            else if (primero) {
              abrir(primero.archivo)
              darPorVista()
            }
          }}
        >
          {abierta ? "Cerrar" : "Abrir"}
        </Boton>
        {vista ? (
          <Boton
            tamano="chico"
            aria-label={`${nombre} no ${varias ? "son" : "es"} de pacientes`}
            deshabilitado={bloqueo !== null}
            aria-describedby={bloqueo ?? undefined}
            onClick={() => alDescartarSenal(archivos.map(({ ruta }) => ruta))}
          >
            {varias ? "No son de pacientes" : "No es de pacientes"}
          </Boton>
        ) : null}
      </div>
      {abierta ? <FotosRetenidas fotos={archivos} alVerTodas={darPorVista} /> : null}
    </Fila>
  )
}

interface Propiedades {
  propuesta: Propuesta<ArchivoRevisado>
  /** When the review ended, in her browser: the server never writes these dates. */
  hoy: Date
  subiendo: boolean
  /** Once something went up the groups no longer change: what is left out waits for another go at the folder. */
  empezo: boolean
  alSubirIgual: (ruta: string) => void
  alDescartarSenal: (rutas: string[]) => void
}

export function GruposDeRevision({ propuesta, hoy, subiendo, empezo, alSubirIgual, alDescartarSenal }: Propiedades) {
  const id = useId()
  const { ya, revisar, fuera } = propuesta
  const bloqueo = subiendo || empezo ? `${id}-bloqueo` : null
  const retenidos = revisar.reduce((suma, { archivos }) => suma + archivos.length, 0)
  return (
    <>
      {bloqueo !== null && retenidos + ya.length > 0 ? (
        <LineaDeBloqueo id={bloqueo}>
          Para subir alguno de los que siguen, elige la carpeta de nuevo cuando termine esta subida.
        </LineaDeBloqueo>
      ) : null}
      <Grupo
        titulo="Revisa estos"
        total={retenidos}
        filas={revisar.map((retenido) => (
          <FilaRetenida key={retenido.id} retenido={retenido} bloqueo={bloqueo} alDescartarSenal={alDescartarSenal} />
        ))}
      />
      <Grupo
        titulo="Ya los subiste"
        total={ya.length}
        filas={ya.map(({ ruta, previo }) => (
          <Fila key={ruta} titulo={ruta} detalle={previo ? textoDeRepetido(previo, hoy) : null}>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              {previo ? (
                <Link
                  href={`/biblioteca/materiales/${previo.material_id}`}
                  // Here she would lose the review, or stop seeing the upload.
                  target="_blank"
                  aria-label={`Ver el que ya está: ${ruta}`}
                  className="inline-flex min-h-objetivo items-center text-cuerpo font-semibold underline"
                >
                  Ver el que ya está
                </Link>
              ) : null}
              <Boton
                variante="secundario"
                tamano="chico"
                aria-label={`Subir igual ${ruta}`}
                deshabilitado={bloqueo !== null}
                aria-describedby={bloqueo ?? undefined}
                onClick={() => alSubirIgual(ruta)}
              >
                Subir igual
              </Boton>
            </div>
          </Fila>
        ))}
      />
      <Grupo
        titulo="No los voy a subir"
        total={fuera.length}
        filas={fuera.map((archivo) => <Fila key={archivo.ruta} titulo={archivo.ruta} detalle={archivo.fuera} />)}
      />
      <p className="text-meta text-apagado">{SOLO_POR_EL_NOMBRE}</p>
    </>
  )
}
