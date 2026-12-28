"use client"

import { useEffect, useRef, useState } from "react"
import { nombreDe } from "@/lib/dominio/material-de-lote/clasificar"
import type { ArchivoRevisado } from "@/lib/navegador/revisar-carpeta"

const mas = (previas: ReadonlySet<string>, ruta: string) => new Set(previas).add(ruta)

function comoResponder(porAbrir: number): string {
  if (porAbrir === 0) return "Para responder, míralas todas o ábrelas."
  return porAbrir === 1
    ? "Para responder, abre antes la foto que no puedo mostrar."
    : `Para responder, abre antes las ${porAbrir} fotos que no puedo mostrar.`
}

// The fixed bar covers the bottom of the phone's screen, and the header the top of a computer's.
const MARGEN_TAPADO = "-96px 0px"
const PASOS = Array.from({ length: 21 }, (_, paso) => paso / 20)

/** Half of the photo or, when it is taller than the screen, half of the screen filled with it. */
function seVe({ isIntersecting, intersectionRatio, intersectionRect, rootBounds }: IntersectionObserverEntry): boolean {
  if (!isIntersecting) return false
  return intersectionRatio >= 0.5 || (rootBounds !== null && intersectionRect.height >= rootBounds.height / 2)
}

interface PropiedadesDeMiniatura {
  url: string
  alVerla: () => void
  alFallar: () => void
}

/** Seen once drawn and on the screen: lazy images load well before she scrolls to them. */
function Miniatura({ url, alVerla, alFallar }: PropiedadesDeMiniatura) {
  const imagen = useRef<HTMLImageElement>(null)
  const [cargada, setCargada] = useState(false)
  const avisar = useRef(alVerla)
  useEffect(() => {
    avisar.current = alVerla
  }, [alVerla])
  useEffect(() => {
    // A browser that cannot tell leaves opening it as the only way.
    if (!cargada || !imagen.current || typeof IntersectionObserver === "undefined") return
    const observador = new IntersectionObserver(
      (entradas) => {
        if (!entradas.some(seVe)) return
        observador.disconnect()
        avisar.current()
      },
      { rootMargin: MARGEN_TAPADO, threshold: PASOS },
    )
    observador.observe(imagen.current)
    return () => observador.disconnect()
  }, [cargada])
  return (
    // biome-ignore lint/performance/noImgElement: a blob preview of a picked file, nothing to optimize
    <img
      ref={imagen}
      src={url}
      alt=""
      loading="lazy"
      onLoad={() => setCargada(true)}
      onError={alFallar}
      className="aspect-square w-full rounded-casilla bg-piedra object-contain"
    />
  )
}

interface Propiedades {
  fotos: readonly ArchivoRevisado[]
  /** Called once she saw every one: drawn on her screen or opened; what the browser cannot draw (a HEIC), only opened. */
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
                <Miniatura
                  url={url}
                  alVerla={() => setVistasPorElla((previas) => mas(previas, ruta))}
                  alFallar={() => setSinVista((previas) => mas(previas, ruta))}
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
