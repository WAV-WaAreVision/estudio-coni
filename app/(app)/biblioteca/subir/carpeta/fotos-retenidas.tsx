"use client"

import { useEffect, useState } from "react"
import { nombreDe } from "@/lib/dominio/material-de-lote/clasificar"
import type { ArchivoRevisado } from "@/lib/navegador/revisar-carpeta"

/** Every held photo of a subfolder, so one answer covers what she saw; each opens whole in its own tab. */
export function FotosRetenidas({ fotos }: { fotos: readonly ArchivoRevisado[] }) {
  // The photos of a held subfolder never change, but their array is a new one on every render of the screen.
  const [archivos] = useState(fotos)
  const [vistas, setVistas] = useState<{ ruta: string; url: string }[]>([])
  const [sinVista, setSinVista] = useState<ReadonlySet<string>>(new Set())
  useEffect(() => {
    const hechas = archivos.map(({ ruta, archivo }) => ({ ruta, url: URL.createObjectURL(archivo) }))
    setVistas(hechas)
    return () => {
      for (const { url } of hechas) URL.revokeObjectURL(url)
    }
  }, [archivos])

  return (
    <ul className="grid w-full grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
      {vistas.map(({ ruta, url }) => (
        <li key={ruta} className="min-w-0">
          <a href={url} target="_blank" rel="noopener" className="grid gap-1 text-meta underline">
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
                onError={() => setSinVista((previas) => new Set(previas).add(ruta))}
                className="aspect-square w-full rounded-casilla bg-piedra object-contain"
              />
            )}
            <span className="truncate">{nombreDe(ruta)}</span>
          </a>
        </li>
      ))}
    </ul>
  )
}
