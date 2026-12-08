"use client"

import { useRouter } from "next/navigation"
import { useCallback, useId, useRef, useState } from "react"
import { BorradorRecuperado } from "@/components/borrador-recuperado"
import { DeslizarParaAprobar } from "@/components/deslizar-para-aprobar"
import { EstadoDeFirma } from "@/components/estado-de-firma"
import { CABECERA_EN_COLUMNAS, COLUMNAS_DE_PUERTA, FIRMA_EN_COLUMNA } from "@/components/puerta-en-columnas"
import { Seccion } from "@/components/seccion"
import { BarraDeFirma, LineaDeFalta, ResumenListo } from "@/components/ui/barra-de-firma"
import { Bloque } from "@/components/ui/bloque"
import { Boton } from "@/components/ui/boton"
import { FilaMeta } from "@/components/ui/fila-meta"
import { Eleccion } from "@/components/ui/filas"
import { MasOpciones } from "@/components/ui/mas-opciones"
import { VolverInteligente } from "@/components/ui/volver-inteligente"
import { useAccion } from "@/components/use-accion"
import { useBorrador } from "@/components/use-borrador"
import { useFirma } from "@/components/use-firma"
import { useRedibujar } from "@/components/use-redibujar"
import { TEXTOS_DE_PROGRAMAR } from "@/lib/diseno/deslizador"
import { type Lamina, MAXIMO_DEL_PEDIDO, TEXTO_SIN_CAMBIOS_DE_TEXTO } from "@/lib/dominio/carrusel"
import { costoDeAccion, textoDePrecio } from "@/lib/dominio/costo-de-accion"
import type { DisenoDeCarrusel } from "@/lib/dominio/diseno-carrusel"
import { etiquetaDePilar, type PilarVisible } from "@/lib/dominio/pilares"
import { cn } from "@/lib/utils"
import { DescartarPieza } from "../../descartar-pieza"
import { ElegirFecha, useEleccionDeFecha } from "../../elegir-fecha"
import { aprobarCarruselAccion, pedirCambioDeCarruselAccion } from "../../piezas/acciones"
import type { FechaPropuesta } from "../../video/[id]/pantalla-video"
import { CambioDeDiseno } from "./cambio-de-diseno"
import { faltaParaProgramarCarrusel } from "./falta-para-programar"
import { lineaDeLinkedin } from "./linea-de-linkedin"
import { RielDeLaminas } from "./riel-de-laminas"
import { TextoDelPost } from "./texto-del-post"
import {
  TEXTO_ASI_SALE,
  TEXTO_AYUDA_DEL_PEDIDO,
  TEXTO_CAMBIO_DISENO,
  TEXTO_CAMBIO_TEXTO,
  TEXTO_CARRUSEL_DE_LINKEDIN,
  TEXTO_CUANDO_SALE,
  textoCambiosQuedan,
} from "./textos"

export interface DatosDePuerta2Carrusel {
  id: string
  version: number
  titulo: string
  pilar: PilarVisible | null
  /** The rendered version on screen: what the signature binds. */
  carruselId: string
  laminas: Lamina[]
  /** One signed PNG link per slide, in order (null when it could not be signed). */
  imagenes: (string | null)[]
  diseno: DisenoDeCarrusel
  textoPost: string
  fechas: FechaPropuesta[]
  /** Where her schedule lives ("America/Santiago"): the picked day and time are read there. */
  zona: string
  /** Her schedule hour (`19:00`): where "Otra fecha y hora" starts. */
  horaDelRitmo: string
  cambiosQuedan: number
  /** Why the piece is back here without the change she asked for (a design change that did not fit). */
  explicacion: string | null
  /** When her LinkedIn connection ends (null when not connected), read on the server: it decides the date's line. */
  linkedinExpiraEn: string | null
}

/**
 * Gate 2 of a carousel (design 2026-10-26, D1 step 5, mockup `puerta-2-carrusel.html` option A): the rail of slides,
 * the post, "Pedir cambio" (el texto, el diseño), the date and "Desliza para programar".
 */
export function PantallaPuerta2Carrusel({ datos }: { datos: DatosDePuerta2Carrusel }) {
  const redibujar = useRedibujar()
  const router = useRouter()
  const firma = useFirma()
  const cambio = useAccion()
  const [vioTodas, setVioTodas] = useState(false)
  const verTodas = useCallback(() => setVioTodas(true), [])
  const eleccionDeFecha = useEleccionDeFecha({
    fechas: datos.fechas,
    zona: datos.zona,
    horaDelRitmo: datos.horaDelRitmo,
  })
  const fechaElegida = eleccionDeFecha.fecha
  const [queCambia, setQueCambia] = useState<"texto" | "diseno">("texto")
  const [pedido, setPedido] = useState("")
  const cajaDelPedido = useRef<HTMLTextAreaElement>(null)
  const borradorDelPedido = useBorrador({
    campo: "carrusel-cambio-puerta-2",
    id: datos.id,
    valor: pedido,
    guardado: "",
    caja: cajaDelPedido,
  })
  const idFalta = useId()
  const idConsecuencia = useId()
  const idPedido = useId()
  const idAyuda = useId()
  const idTitulo = useId()

  const falta = faltaParaProgramarCarrusel({ vioTodas, hayFecha: fechaElegida !== null })
  const errorDeAccion = firma.error ?? cambio.error

  return (
    // On a tablet or a computer (critique 2026-11-05, puertas-escritorio) two columns: the slides and the post on the
    // left; the date and the signature on the right, the signature sticking while she reads. The last row is 1fr: the
    // reading column spans every row, so the signature's row takes the rest of its height.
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

        {datos.explicacion ? (
          <div className="mt-4 dos-columnas:col-start-2">
            <Bloque tipo="aviso" titulo={datos.explicacion} />
          </div>
        ) : null}

        <div data-testid="lectura-de-la-puerta" className="dos-columnas:col-start-1 dos-columnas:[grid-row:2/-1]">
          <div className="mt-4">
            <RielDeLaminas
              laminas={datos.laminas.map((lamina, indice) => ({
                texto: lamina.texto,
                url: datos.imagenes[indice] ?? null,
              }))}
              alVerTodas={verTodas}
            />
          </div>

          <Seccion titulo={TEXTO_ASI_SALE} id="texto-del-post">
            <TextoDelPost texto={datos.textoPost} />
            <MasOpciones forma="boton" titulo="Pedir cambio">
              <fieldset className="elecciones grid border-0 p-0">
                <legend className="mb-2 text-meta font-semibold">¿Qué quieres cambiar?</legend>
                <Eleccion
                  nombre="que-cambia"
                  valor="texto"
                  elegido={queCambia === "texto"}
                  etiqueta="El texto"
                  detalle={TEXTO_CAMBIO_TEXTO}
                  alElegir={() => setQueCambia("texto")}
                />
                <Eleccion
                  nombre="que-cambia"
                  valor="diseno"
                  elegido={queCambia === "diseno"}
                  etiqueta="El diseño"
                  detalle={TEXTO_CAMBIO_DISENO}
                  alElegir={() => setQueCambia("diseno")}
                />
              </fieldset>
              {queCambia === "diseno" ? (
                <CambioDeDiseno
                  piezaId={datos.id}
                  version={datos.version}
                  laminas={datos.laminas}
                  diseno={datos.diseno}
                  alHacerlo={redibujar}
                />
              ) : datos.cambiosQuedan === 0 ? (
                <p className="mx-0.5 text-meta text-apagado">{TEXTO_SIN_CAMBIOS_DE_TEXTO}</p>
              ) : (
                <div className="grid gap-2">
                  <label htmlFor={idPedido} className="text-meta font-semibold">
                    Escribe el cambio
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

        <Seccion titulo={TEXTO_CUANDO_SALE} id="fecha" className="dos-columnas:col-start-2 dos-columnas:mt-4">
          <ElegirFecha
            eleccion={eleccionDeFecha}
            meta="LinkedIn · hora de Chile"
            debajo={(iso) => lineaDeLinkedin(datos.linkedinExpiraEn, iso)}
          />
        </Seccion>

        <div className="mt-8 dos-columnas:col-start-1">
          <DescartarPieza piezaId={datos.id} version={datos.version} />
        </div>

        <BarraDeFirma
          className={cn(FIRMA_EN_COLUMNA, "dos-columnas:[grid-row:-2/-1]")}
          idConsecuencia={idConsecuencia}
          consecuencia={fechaElegida ? `Sale el ${fechaElegida.corta}` : undefined}
          consecuenciaVaria
          arriba={
            <>
              <EstadoDeFirma firma={firma} idDelTitulo={idTitulo} />
              {errorDeAccion ? <Bloque tipo="error" titulo={errorDeAccion} /> : null}
              {falta.tipo === "falta" ? <LineaDeFalta id={idFalta} cosas={falta.cosas} /> : null}
              {falta.tipo === "nada" ? <ResumenListo id={idFalta} cosas={["Láminas vistas", "Fecha"]} /> : null}
            </>
          }
        >
          <DeslizarParaAprobar
            habilitado={falta.tipo === "nada"}
            enviando={firma.pendiente}
            {...TEXTOS_DE_PROGRAMAR}
            describidoPor={fechaElegida ? `${idFalta} ${idConsecuencia}` : idFalta}
            alFirmar={() => {
              if (fechaElegida) {
                firma.firmar(
                  () => aprobarCarruselAccion(datos.id, datos.version, datos.carruselId, fechaElegida.iso),
                  (programada) => router.replace(`/guion/${datos.id}?firmada=${programada.version}`),
                )
              }
            }}
          />
        </BarraDeFirma>
      </div>
    </div>
  )
}
