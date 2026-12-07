"use client"

import "./globals.css"
import { GeistSans } from "geist/font/sans"
import { useEffect } from "react"
import { FalloDeLaApp } from "@/components/fallo-de-la-app"
import { NOMBRE_DE_LA_APP } from "@/lib/diseno/marca"

interface Propiedades {
  error: unknown
  reset: () => void
  retry: () => void
}

// The root layout itself failed (change 28a). This replaces it, so it brings its own document: Chilean Spanish, the
// app's stylesheet (light only, as globals.css says), the class of its letter (built with the app, nothing loads at
// run time) and nothing else, no provider, head script or session, since any of those may be what failed.
export default function ErrorGeneral({ error, retry }: Propiedades) {
  useEffect(() => {
    console.error("La app no pudo cargar", error)
  }, [error])

  return (
    <html lang="es-CL" className={GeistSans.variable}>
      <body className="min-h-dvh">
        <title>{NOMBRE_DE_LA_APP}</title>
        <main className="mx-auto grid min-h-dvh w-full max-w-[560px] content-start px-5 pt-[max(2rem,env(safe-area-inset-top))] pb-[var(--final-pagina)]">
          <FalloDeLaApp reintentar={retry} />
        </main>
      </body>
    </html>
  )
}
