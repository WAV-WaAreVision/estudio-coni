"use client"

import { ArrowClockwise } from "@phosphor-icons/react"
import { Bloque } from "@/components/ui/bloque"
import { Boton } from "@/components/ui/boton"
import { ICONO } from "@/components/ui/icono"
import type { Firma } from "@/components/use-firma"
import { TEXTO_FIRMA_CAIDA, TEXTO_REINTENTAR_AHORA, TEXTO_VOLVER_A_LA_PIEZA } from "@/lib/dominio/firma-con-reintento"

/**
 * Above the sign track (change 28b): a polite live region that says each retry (always on screen, so a reader hears
 * the first one), and after the last retry the dropped block. «Volver a la pieza» closes it and gives the focus to the
 * piece's title; the track is back in place, so sliding signs again too.
 */
export function EstadoDeFirma({
  firma,
  idDelTitulo,
}: {
  firma: Pick<Firma, "anuncio" | "caida" | "reintentar" | "cerrarCaida">
  idDelTitulo: string
}) {
  return (
    <>
      {/* Empty, it takes no room but stays in the accessibility tree (sr-only, never display none), so VoiceOver
          already tracks it when the first retry is written into it. */}
      <p data-testid="anuncio-de-firma" aria-live="polite" className="text-meta text-apagado empty:sr-only">
        {firma.anuncio}
      </p>
      {firma.caida ? (
        <Bloque
          tipo="error"
          tituloEnTinta
          titulo={TEXTO_FIRMA_CAIDA}
          accion={
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
              <Boton
                variante="secundario"
                tamano="chico"
                icono={<ArrowClockwise aria-hidden="true" size={ICONO.medio} />}
                onClick={firma.reintentar}
              >
                {TEXTO_REINTENTAR_AHORA}
              </Boton>
              <Boton
                variante="callado"
                onClick={() => {
                  firma.cerrarCaida()
                  document.getElementById(idDelTitulo)?.focus()
                }}
              >
                {TEXTO_VOLVER_A_LA_PIEZA}
              </Boton>
            </div>
          }
        />
      ) : null}
    </>
  )
}
