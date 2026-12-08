"use client"

import { Info } from "@phosphor-icons/react"
import { useId } from "react"
import { AvisarAFederico } from "@/components/avisar-a-federico"
import { ReproductorVoz } from "@/components/reproductor-voz"
import { Seccion } from "@/components/seccion"
import { Bloque } from "@/components/ui/bloque"
import { Boton } from "@/components/ui/boton"
import { DetalleParaWav } from "@/components/ui/detalle-para-wav"
import { ICONO } from "@/components/ui/icono"
import { PuntoTrabajando } from "@/components/ui/punto-trabajando"
import { useAccion } from "@/components/use-accion"
import type { DatosDeGrabacion } from "@/lib/datos/grabacion"
import { separarParaConi } from "@/lib/diseno/para-coni"
import { proveedorDelTextoDePausa } from "@/lib/dominio/pausas"
import { TEXTO_LIMITE } from "@/lib/presupuesto/texto-limite"
import { pedirVozAccion } from "../../piezas/acciones"
import {
  esFallaDeLlave,
  separarFallaDeVoz,
  TEXTO_FALTA_VOZ,
  TEXTO_GUARDA_ANTES_DE_VOZ,
  TEXTO_INTENTO_SIN_COBRO,
  TEXTO_PREPARANDO_VOZ,
  TEXTO_REINTENTA_TRAS_FEDERICO,
  TEXTO_REINTENTA_VOZ,
  TEXTO_SIN_SALDO_VOZ,
} from "./textos"

interface PropiedadesDeVoz {
  piezaId: string
  /** The version of the screen: a request on a piece that moved on is refused. */
  version: number
  datos: DatosDeGrabacion
  /** Why the last voice could not be made; given only when there is no voice. */
  explicacion: string | null
  /** A failure only WAV can fix (a refused key): whether Federico was told; null when there is none to tell. */
  aviso?: { avisado: boolean } | null
  /** ElevenLabs' balance does not cover the voice (issue 101): whether Federico was told; null when it does. */
  avisoDeSaldo?: { avisado: boolean } | null
  /** Which take she heard to the end. */
  alEscuchar: (clave: string) => void
  /** The editor holds changes she has not saved: a voice now would speak the old text and lose her draft. */
  sinGuardar: boolean
  /** Placement from the screen around it (a grid column on a computer). */
  className?: string
}

/** Why the voice buttons are closed, if they are: unsaved changes first, else what does not reach. */
export function razonDeVoz(datos: DatosDeGrabacion, sinGuardar: boolean): string | null {
  if (sinGuardar) return TEXTO_GUARDA_ANTES_DE_VOZ
  return datos.botones?.bloqueoVoz ?? null
}

/**
 * The rest of a failed voice's reason as she reads it: "try again" only while the button is open (else the reason
 * under it says what to do), and after Federico for a key, which trying again does not fix until he does (the
 * «Avisar a Federico» button says the rest).
 */
function fallaEnSusPalabras(detalle: string, razon: string | null): { texto: string | null; detalle: string[] } {
  const suyas = esFallaDeLlave(detalle) ? TEXTO_REINTENTA_TRAS_FEDERICO : TEXTO_REINTENTA_VOZ
  const para = separarParaConi(detalle, suyas)
  return { texto: para.texto === suyas && razon !== null ? null : para.texto, detalle: para.detalle }
}

/**
 * Under a voice button: its reason when it is closed, in her words, and the ElevenLabs numbers (the balance, a reason
 * that names the provider) folded for WAV.
 */
function LineaBajoElBoton({
  id,
  piezaId,
  razon,
  datos,
  avisoDeSaldo,
  paraWav = [],
}: {
  id: string
  piezaId: string
  razon: string | null
  datos: DatosDeGrabacion
  avisoDeSaldo: { avisado: boolean } | null
  /** WAV's lines of the block above (a provider's reason for the failed voice): one fold per block, not two. */
  paraWav?: readonly string[]
}) {
  // Only a balance block, never unsaved changes, a pause or the month's limit: no pause tells WAV about it.
  const porSaldo = avisoDeSaldo !== null && datos.botones?.vozSinSaldo === true && razon === datos.botones.bloqueoVoz
  const para = separarParaConi(razon ?? "", TEXTO_SIN_SALDO_VOZ, [
    ...paraWav,
    ...(datos.botones ? [datos.botones.saldoVoz] : []),
  ])
  return (
    <>
      {razon !== null ? (
        <p
          id={id}
          data-sin-indicador={para.texto === TEXTO_LIMITE ? "" : undefined}
          className="flex items-start gap-2 text-meta font-medium text-tinta"
        >
          <Info aria-hidden="true" size={ICONO.chico} className="mt-0.5 shrink-0" />
          {para.texto}
        </p>
      ) : null}
      {porSaldo ? (
        <AvisarAFederico tipo="pieza" id={piezaId} motivo="saldo_voz" avisado={avisoDeSaldo.avisado} />
      ) : null}
      {para.detalle.length > 0 ? <DetalleParaWav lineas={para.detalle} proveedor={para.proveedor} /> : null}
    </>
  )
}

/**
 * Decision 9, step 4: "1. Escucha tu voz". Her take of this script in the player, the take being made as a working
 * line, or, without a voice, a block with "Preparar mi voz" and its cost (an error block when the last one failed).
 */
export function VozParaFirmar({
  piezaId,
  version,
  datos,
  explicacion,
  aviso = null,
  avisoDeSaldo = null,
  alEscuchar,
  sinGuardar,
  className,
}: PropiedadesDeVoz) {
  const pedir = useAccion()
  const idRazon = useId()
  const { voz, botones } = datos
  const razon = razonDeVoz(datos, sinGuardar)
  // A pause text on the piece is the block's title while the pause is open; once it closed, the voice is just missing.
  const pausaDeLaPieza = proveedorDelTextoDePausa(explicacion)
  const enPausa = pausaDeLaPieza !== null && razon === explicacion
  const explicacionVigente = pausaDeLaPieza !== null ? null : explicacion
  const falla = explicacionVigente ? separarFallaDeVoz(explicacionVigente) : null
  const detalleDeFalla = falla?.detalle ? fallaEnSusPalabras(falla.detalle, razon) : null
  // A failure only Federico can fix: the paid try is not the main action next to «Avisar a Federico».
  const necesitaFederico = falla?.detalle ? esFallaDeLlave(falla.detalle) : false
  const sinCobro = falla !== null && datos.vozSinCobro
  const cuerpoDeFalla =
    detalleDeFalla?.texto || sinCobro ? (
      <>
        {detalleDeFalla?.texto ? <p>{detalleDeFalla.texto}</p> : null}
        {sinCobro ? <p>{TEXTO_INTENTO_SIN_COBRO}</p> : null}
      </>
    ) : undefined

  return (
    <Seccion titulo="1. Escucha tu voz" id="voz" className={className}>
      {datos.estado === "grabando_voz" ? (
        <output className="flex items-center gap-3 text-boton font-semibold">
          <PuntoTrabajando />
          {TEXTO_PREPARANDO_VOZ}
        </output>
      ) : voz ? (
        // Keyed by the take: "she heard it" belongs to one file, and a new take starts unheard.
        <ReproductorVoz key={voz.clave} src={voz.url} clave={voz.clave} alEscuchar={() => alEscuchar(voz.clave)} />
      ) : (
        <Bloque
          id={enPausa ? idRazon : undefined}
          tipo={enPausa ? "aviso" : falla ? "error" : "neutro"}
          grande
          titulo={enPausa ? explicacion : falla ? falla.titulo : TEXTO_FALTA_VOZ}
          accion={
            <div className="grid gap-2">
              {falla && aviso ? <AvisarAFederico tipo="pieza" id={piezaId} avisado={aviso.avisado} /> : null}
              <Boton
                variante={necesitaFederico ? "secundario" : "primario"}
                tamano={necesitaFederico ? "chico" : "grande"}
                className={necesitaFederico ? "w-full" : undefined}
                precio={botones?.precioVoz}
                cargando={pedir.pendiente}
                deshabilitado={razon !== null}
                aria-describedby={razon !== null ? idRazon : undefined}
                onClick={() => pedir.ejecutar(() => pedirVozAccion(piezaId, version, false))}
              >
                Preparar mi voz
              </Boton>
              <LineaBajoElBoton
                id={idRazon}
                piezaId={piezaId}
                razon={enPausa ? null : razon}
                datos={datos}
                avisoDeSaldo={avisoDeSaldo}
                paraWav={detalleDeFalla?.detalle}
              />
            </div>
          }
        >
          {cuerpoDeFalla}
        </Bloque>
      )}
      {pedir.error ? <Bloque tipo="error" titulo={pedir.error} /> : null}
    </Seccion>
  )
}

/** Inside "Editar el guion" (decision 9, step 5): a new take of the same text, its cost on the right. */
export function GrabarDeNuevo({
  piezaId,
  version,
  datos,
  avisoDeSaldo = null,
  sinGuardar,
}: Pick<PropiedadesDeVoz, "piezaId" | "version" | "datos" | "avisoDeSaldo" | "sinGuardar">) {
  const pedir = useAccion()
  const idRazon = useId()
  const razon = razonDeVoz(datos, sinGuardar)
  return (
    <div className="grid gap-2">
      <Boton
        variante="secundario"
        tamano="chico"
        className="w-full"
        precio={datos.botones?.precioVoz}
        cargando={pedir.pendiente}
        deshabilitado={razon !== null}
        aria-describedby={razon !== null ? idRazon : undefined}
        onClick={() => pedir.ejecutar(() => pedirVozAccion(piezaId, version, true))}
      >
        Grabar la voz de nuevo
      </Boton>
      <LineaBajoElBoton id={idRazon} piezaId={piezaId} razon={razon} datos={datos} avisoDeSaldo={avisoDeSaldo} />
      {pedir.error ? <Bloque tipo="error" titulo={pedir.error} /> : null}
    </div>
  )
}
