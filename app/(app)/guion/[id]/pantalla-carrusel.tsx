"use client"

import { useRouter } from "next/navigation"
import { type ReactNode, useId, useRef, useState } from "react"
import { BorradorRecuperado } from "@/components/borrador-recuperado"
import { DeslizarParaAprobar } from "@/components/deslizar-para-aprobar"
import { EscucharAntesDeFirmar } from "@/components/escuchar"
import { EstadoDeFirma } from "@/components/estado-de-firma"
import { CABECERA_EN_COLUMNAS, COLUMNAS_DE_PUERTA, FIRMA_EN_COLUMNA } from "@/components/puerta-en-columnas"
import { Seccion } from "@/components/seccion"
import { BarraDeFirma, LineaDeFalta } from "@/components/ui/barra-de-firma"
import { Bloque } from "@/components/ui/bloque"
import { Boton } from "@/components/ui/boton"
import { FilaMeta } from "@/components/ui/fila-meta"
import { MarcaRevision } from "@/components/ui/marca-revision"
import { MasOpciones } from "@/components/ui/mas-opciones"
import { Panel } from "@/components/ui/panel"
import { VolverInteligente } from "@/components/ui/volver-inteligente"
import { useAccion } from "@/components/use-accion"
import { useBorrador } from "@/components/use-borrador"
import { useFirma } from "@/components/use-firma"
import { useRedibujar } from "@/components/use-redibujar"
import { type Lamina, MAXIMO_DEL_PEDIDO, TEXTO_SIN_CAMBIOS_DE_TEXTO } from "@/lib/dominio/carrusel"
import { costoDeAccion, textoDePrecio } from "@/lib/dominio/costo-de-accion"
import type { Momento } from "@/lib/dominio/escuchar"
import { etiquetaDePilar, type PilarVisible } from "@/lib/dominio/pilares"
import type { Hallazgo } from "@/lib/dominio/revision"
import { cn } from "@/lib/utils"
import { DescartarPieza } from "../../descartar-pieza"
import { firmarCarruselAccion, pedirCambioDeCarruselAccion } from "../../piezas/acciones"
import { faltaParaFirmarCarrusel } from "./falta-para-firmar"
import { LaminasEnLectura } from "./laminas-en-lectura"
import {
  TEXTO_AYUDA_DEL_PEDIDO,
  TEXTO_CARRUSEL_DE_LINKEDIN,
  TEXTO_CONSECUENCIA_CARRUSEL,
  TEXTO_REVISA_LAMINAS,
  TEXTO_REVISA_POST,
  TEXTO_SIN_OBSERVACIONES_CARRUSEL,
  textoCambiosQuedan,
} from "./textos"

export interface DatosDeCarrusel {
  id: string
  version: number
  titulo: string
  pilar: PilarVisible | null
  laminas: Lamina[]
  textoPost: string
  /** Every finding counts: a carousel's only destination is LinkedIn. */
  revision: Hallazgo[]
  /** "Pedir cambio" left (C8). */
  cambiosQuedan: number
  /** Why the change she asked for is not here (TEXTO_CAMBIO_NO_HECHO), or null. */
  explicacion: string | null
  /** Where each claim of the backing is said (5d-1); empty without a backing. */
  momentos: Momento[]
}

const claveDe = (hallazgo: Hallazgo) => `${hallazgo.regla}|${hallazgo.frase ?? ""}|${hallazgo.mensaje}`

/**
 * Gate 1 of a carousel (design 2026-10-26, D1 step 3): the numbered slides, the post text and the review, "Pedir
 * cambio" with one sentence (no editing on the phone, C8) and "Desliza para firmar". No voice, no avatar, no cost.
 * `angulo`: the angle control while gate 1 is not signed (spec 15d).
 */
export function PantallaCarrusel({ datos, angulo }: { datos: DatosDeCarrusel; angulo?: ReactNode }) {
  // Not `router.refresh()`: it loses the race with this address's prefetches (see `useRedibujar`).
  const redibujar = useRedibujar()
  const router = useRouter()
  const firma = useFirma()
  const cambio = useAccion()
  const [confirmadas, setConfirmadas] = useState<ReadonlySet<string>>(new Set())
  const [pedido, setPedido] = useState("")
  const cajaDelPedido = useRef<HTMLTextAreaElement>(null)
  const borradorDelPedido = useBorrador({
    campo: "carrusel-cambio",
    id: datos.id,
    valor: pedido,
    guardado: "",
    caja: cajaDelPedido,
  })
  const idFalta = useId()
  const idConsecuencia = useId()
  const idAyuda = useId()
  const idPedido = useId()
  const idTitulo = useId()

  const bloqueos = datos.revision.filter((hallazgo) => hallazgo.tipo === "bloquea")
  const sinRevisar = datos.revision.filter(
    (hallazgo) => hallazgo.tipo === "advierte" && !confirmadas.has(claveDe(hallazgo)),
  )
  const falta = faltaParaFirmarCarrusel({ bloqueos: bloqueos.length, sinRevisar })
  const errorDeAccion = firma.error ?? cambio.error

  function alternar(hallazgo: Hallazgo, confirmada: boolean) {
    setConfirmadas((actuales) => {
      const siguientes = new Set(actuales)
      if (confirmada) siguientes.add(claveDe(hallazgo))
      else siguientes.delete(claveDe(hallazgo))
      return siguientes
    })
  }

  return (
    // On a tablet or a computer (critique 2026-11-05, puertas-escritorio) two columns, as gate 1 of a reel: the slides
    // and the post on the left; the angle and the signature on the right, the signature sticking while she reads. The
    // last row is 1fr: the reading column spans every row, so the signature's row takes the rest of its height.
    <div data-ancho="puerta" className="@container">
      <div className={cn(COLUMNAS_DE_PUERTA, "dos-columnas:grid-rows-[auto_auto_auto_1fr]")}>
        <header data-pilar={datos.pilar?.slug} className={cn("grid gap-y-3", CABECERA_EN_COLUMNAS)}>
          <VolverInteligente />
          <FilaMeta
            className="mt-2"
            pilar={datos.pilar ? etiquetaDePilar(datos.pilar) : undefined}
            largo={`${TEXTO_CARRUSEL_DE_LINKEDIN} · ${datos.laminas.length} láminas`}
          />
          <h1 id={idTitulo} tabIndex={-1} className="text-pieza text-balance outline-none">
            {datos.titulo}
          </h1>
        </header>

        {angulo ? <div className="mt-4 dos-columnas:col-start-2 dos-columnas:mt-8">{angulo}</div> : null}

        {datos.explicacion ? (
          <Bloque tipo="aviso" titulo={datos.explicacion} className="mt-6 dos-columnas:col-start-2 dos-columnas:mt-8" />
        ) : null}

        {/* Its mt-8 stands in for the first section's, which a first child drops. */}
        <div data-testid="lectura-de-la-puerta" className="mt-8 dos-columnas:col-start-1 dos-columnas:[grid-row:2/-1]">
          <Seccion titulo={TEXTO_REVISA_LAMINAS} id="laminas" cifra={`${datos.laminas.length} láminas`}>
            <LaminasEnLectura laminas={datos.laminas} />
          </Seccion>
          {/* A carousel bakes its source into the slides: the block follows them (spec 5d-1, plan note). */}
          <EscucharAntesDeFirmar momentos={datos.momentos} className="mt-8" />

          <Seccion titulo={TEXTO_REVISA_POST} id="texto-del-post">
            <Panel>
              <p className="whitespace-pre-wrap text-cuerpo leading-prosa">{datos.textoPost}</p>
            </Panel>
            {datos.revision.length === 0 ? (
              <p className="text-meta text-apagado">{TEXTO_SIN_OBSERVACIONES_CARRUSEL}</p>
            ) : (
              datos.revision.map((hallazgo, indice) => (
                <MarcaRevision
                  key={claveDe(hallazgo)}
                  id={`revision-${indice}`}
                  hallazgo={hallazgo}
                  confirmada={confirmadas.has(claveDe(hallazgo))}
                  alCambiar={(confirmada) => alternar(hallazgo, confirmada)}
                />
              ))
            )}
            <MasOpciones forma="boton" titulo="Pedir cambio" abiertaAlInicio={bloqueos.length > 0}>
              {datos.cambiosQuedan === 0 ? (
                <p className="mx-0.5 text-meta text-apagado">{TEXTO_SIN_CAMBIOS_DE_TEXTO}</p>
              ) : (
                <div className="grid gap-2">
                  <label htmlFor={idPedido} className="text-meta font-semibold">
                    ¿Qué quieres cambiar?
                  </label>
                  {borradorDelPedido.recuperado ? (
                    <BorradorRecuperado
                      recuperado={borradorDelPedido.recuperado}
                      alUsar={() => setPedido(borradorDelPedido.usar())}
                      alDescartar={borradorDelPedido.descartar}
                    />
                  ) : null}
                  <textarea
                    ref={cajaDelPedido}
                    id={idPedido}
                    value={pedido}
                    onChange={(evento) => setPedido(evento.target.value)}
                    maxLength={MAXIMO_DEL_PEDIDO}
                    aria-describedby={idAyuda}
                    className="campo min-h-24 text-cuerpo font-normal text-tinta"
                  />
                  <p id={idAyuda} className="text-meta text-apagado">
                    {TEXTO_AYUDA_DEL_PEDIDO} {textoCambiosQuedan(datos.cambiosQuedan)}
                  </p>
                  <Boton
                    variante="secundario"
                    deshabilitado={pedido.trim() === ""}
                    cargando={cambio.pendiente}
                    precio={textoDePrecio(costoDeAccion({ tipo: "pedir-cambios-carrusel" }))}
                    onClick={() => {
                      const enviado = pedido
                      cambio.ejecutar(
                        () => pedirCambioDeCarruselAccion(datos.id, datos.version, enviado),
                        () => {
                          // Nothing is saved in this box: what she typed while it ran stays a draft on "".
                          borradorDelPedido.limpiarSiSigue(enviado, "")
                          redibujar()
                        },
                      )
                    }}
                  >
                    Pedir este cambio
                  </Boton>
                </div>
              )}
            </MasOpciones>
          </Seccion>
        </div>

        <div className="mt-8 dos-columnas:col-start-1">
          <DescartarPieza piezaId={datos.id} version={datos.version} />
        </div>

        <BarraDeFirma
          className={cn(FIRMA_EN_COLUMNA, "dos-columnas:[grid-row:-2/-1]")}
          idConsecuencia={idConsecuencia}
          consecuencia={TEXTO_CONSECUENCIA_CARRUSEL}
          arriba={
            <>
              <EstadoDeFirma firma={firma} idDelTitulo={idTitulo} />
              {errorDeAccion ? <Bloque tipo="error" titulo={errorDeAccion} /> : null}
              {falta.tipo === "falta" ? <LineaDeFalta id={idFalta} cosas={falta.cosas} /> : null}
            </>
          }
        >
          <DeslizarParaAprobar
            habilitado={falta.tipo === "nada"}
            enviando={firma.pendiente}
            describidoPor={falta.tipo === "nada" ? idConsecuencia : `${idFalta} ${idConsecuencia}`}
            alFirmar={() =>
              firma.firmar(
                () => firmarCarruselAccion(datos.id, datos.version),
                // A new address, not a redraw of this one: the page shows the post-signature view at this version.
                (firmada) => router.replace(`/guion/${datos.id}?firmada=${firmada.version}`),
              )
            }
          />
        </BarraDeFirma>
      </div>
    </div>
  )
}
