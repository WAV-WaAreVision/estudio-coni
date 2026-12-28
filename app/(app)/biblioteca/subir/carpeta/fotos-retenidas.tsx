"use client"

import { useEffect, useState } from "react"
import { nombreDe } from "@/lib/dominio/material-de-lote/clasificar"
import type { ArchivoRevisado } from "@/lib/navegador/revisar-carpeta"

const mas = (previas: ReadonlySet<string>, ruta: string) => new Set(previas).add(ruta)

function comoResponder(porAbrir: number): string {
  if (porAbrir === 0) return "Para responder, míralas todas."
  return porAbrir === 1
    ? "Para responder, abre antes la foto que no puedo mostrar."
    : `Para responder, abre antes las ${porAbrir} fotos que no puedo mostrar.`
}

interface Propiedades {
  fotos: readonly ArchivoRevisado[]
  /** Called once she saw every one: drawn here or, when the browser cannot (a HEIC), opened by her. */
  alVerTodas: () => void
}

/** Every held photo of a subfolder, so one answer covers what she saw; each opens whole in its own tab. */
export function FotosRetenidas({ fotos, alVerTodas }: Propiedades) {
  // The photos of a held subfolder never change, but their array is a new one on every render of the screen.
  const [archivos] = useState(fotos)
  const [vistas, setVistas] = useState<{ ruta: string; url: string }[]>([])
  const [sinVista, setSinVista] = useState<ReadonlySet<string>>(new Set())
  const [vistasPorElla, setVistasPorElla] = useState<ReadonlySet<string>>(new Set())
  useEffect(() => {
    const hechas = archivos.map(({ ruta, archivo }) => ({ ruta, url: URL.createObjectURL(archivo) }))
    setVistas(hechas)
    return () => {
      for (const { url } of hechas) URL.revokeObjectURL(url)
    }
  }, [archivos])

  const todas = archivos.every(({ ruta }) => vistasPorElla.has(ruta))
  useEffect(() => {
    if (todas) alVerTodas()
  }, [todas, alVerTodas])
  const porAbrir = [...sinVista].filter((ruta) => !vistasPorElla.has(ruta)).length

  return (
    <div className="grid w-full gap-3">
      {todas ? null : <p className="text-meta text-apagado">{comoResponder(porAbrir)}</p>}
      <ul className="grid w-full grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
        {vistas.map(({ ruta, url }) => (
          <li key={ruta} className="min-w-0">
            <a
              href={url}
              target="_blank"
              rel="noopener"
              className="grid gap-1 text-meta underline"
              onClick={() => setVistasPorElla((previas) => mas(previas, ruta))}
            >
              {sinVista.has(ruta) ? (
                <span className="grid aspect-square place-items-center rounded-casilla bg-piedra p-2 text-center">
                  No puedo mostrarla aquí. Ábrela para verla.
                </span>
              ) : (
                // biome-ignore lint/performance/noImgElement: a blob preview of a picked file, nothing to optimize
                <img
                  src={url}
                  alt=""
                  loading="lazy"
                  onLoad={() => setVistasPorElla((previas) => mas(previas, ruta))}
                  onError={() => setSinVista((previas) => mas(previas, ruta))}
                  className="aspect-square w-full rounded-casilla bg-piedra object-contain"
                />
              )}
              <span className="truncate">{nombreDe(ruta)}</span>
            </a>
          </li>
        ))}
      </ul>
    </div>
  )
}
