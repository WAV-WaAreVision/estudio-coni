"use client"

import { useRouter } from "next/navigation"
import { useCallback, useId, useState } from "react"
import { DeslizarParaAprobar } from "@/components/deslizar-para-aprobar"
import { EstadoDeFirma } from "@/components/estado-de-firma"
import { MensajeDePrimeraVez } from "@/components/mensaje-primera-vez"
import { COLUMNAS_DE_PUERTA, FIRMA_EN_COLUMNA } from "@/components/puerta-en-columnas"
import { ReproductorVideo } from "@/components/reproductor-video"
import { Seccion } from "@/components/seccion"
import { TextoDeInstagram } from "@/components/texto-de-instagram"
import { Aviso } from "@/components/ui/aviso"
import { BarraDeFirma, LineaDeFalta, ResumenListo } from "@/components/ui/barra-de-firma"
import { Bloque } from "@/components/ui/bloque"
import { Boton } from "@/components/ui/boton"
import { Casilla } from "@/components/ui/casilla"
import { ConfirmacionEnLinea } from "@/components/ui/confirmacion-en-linea"
import { ExplicacionParaConi } from "@/components/ui/detalle-para-wav"
import { FilaMeta } from "@/components/ui/fila-meta"
import { LineaDeEstado } from "@/components/ui/linea-de-estado"
import { MarcaRevision } from "@/components/ui/marca-revision"
import { MasOpciones } from "@/components/ui/mas-opciones"
import { VolverInteligente } from "@/components/ui/volver-inteligente"
import { useAccion } from "@/components/use-accion"
import { useFirma } from "@/components/use-firma"
import { TEXTO_ALGO_FALLO } from "@/lib/diseno/para-coni"
import { costoDeAccion, textoDePrecio } from "@/lib/dominio/costo-de-accion"
import { type Destino, nombreDeDestinos } from "@/lib/dominio/destinos"
import { textoDeLinkedinDesdeInstagram } from "@/lib/dominio/linkedin"
import { etiquetaDePilar, type PilarVisible } from "@/lib/dominio/pilares"
import { type Hallazgo, hallazgosDeLaAprobacion, sinLinkedin } from "@/lib/dominio/revision"
import { cn } from "@/lib/utils"
import { marcarAvatarVistoAccion } from "../../ajustes/acciones"
import { ElegirFecha, useEleccionDeFecha } from "../../elegir-fecha"
import { aprobarVideoAccion, editarTextoLinkedinAccion, regrabarAccion } from "../../piezas/acciones"
import { ElegirDestinos } from "./elegir-destinos"
import { faltaParaFirmarVideo, LISTO_PARA_FIRMAR, resumenDeMasOpciones } from "./falta-para-firmar"
import { TextoLinkedin } from "./texto-linkedin"

export interface FechaPropuesta {
  /** UTC instant, ISO. This is what the action receives. */
  iso: string
  /** "jueves 8 de octubre · 19:00", in Chile time. */
  etiqueta: string
  /** "jueves 8 · 19:00", for the consequence under the track. */
  corta: string
}

export interface DatosDeVideo {
  id: string
  version: number
  titulo: string
  pilar: PilarVisible | null
  segundos: number
  texto: string
  /** Null for a piece from before LinkedIn, or one the writer gave none: the screen starts it from the caption. */
  textoLinkedin: string | null
  /** The destinations ticked when she opens the screen: what Ajustes says. */
  destinosPorDefecto: Destino[]
  instagramConectado: boolean
  linkedinConectado: boolean
  revision: Hallazgo[]
  videoUrl: string | null
  videoId: string
  fechas: FechaPropuesta[]
  /** Where her schedule lives ("America/Santiago"): the picked day and time are read there. */
  zona: string
  /** Her schedule hour (`19:00`): where "Otra fecha y hora" starts. */
  horaDelRitmo: string
  /** What re-recording reserves in dollars; null when the setup cannot say. */
  costoDeRegrabarUsd: number | null
  explicacion: string | null
  /** She has never opened a ready video before: show "Así se ve tu avatar". */
  primeraVez: boolean
}

const claveDe = (hallazgo: Hallazgo) => `${hallazgo.regla}|${hallazgo.frase ?? ""}|${hallazgo.mensaje}`

/**
 * Gate 2 (design 2026-10-16, decision 11): everything is on screen before the video ends, and the signature waits for
 * the full watch and her check. She reads what will be published, picks the date and slides.
 */
export function PantallaVideo({ datos }: { datos: DatosDeVideo }) {
  const [visto, setVisto] = useState(false)
  const [zonas, setZonas] = useState(false)
  const [revisado, setRevisado] = useState(false)
  const [confirmadas, setConfirmadas] = useState<ReadonlySet<string>>(new Set())
  const [editandoElTexto, setEditandoElTexto] = useState(false)
  const [editandoLinkedin, setEditandoLinkedin] = useState(false)
  const [destinos, setDestinos] = useState<Destino[]>(datos.destinosPorDefecto)
  const eleccionDeFecha = useEleccionDeFecha({
    fechas: datos.fechas,
    zona: datos.zona,
    horaDelRitmo: datos.horaDelRitmo,
  })
  const fechaElegida = eleccionDeFecha.fecha
  const [regrabando, setRegrabando] = useState(false)
  const precioDeRegrabar =
    datos.costoDeRegrabarUsd === null
      ? null
      : textoDePrecio(costoDeAccion({ tipo: "reintentar-video", estimadoUsd: datos.costoDeRegrabarUsd }))
  const [aviso, setAviso] = useState<string | null>(null)
  // Stable, so a re-render while the toast is up does not restart its 8 s.
  const cerrarAviso = useCallback(() => setAviso(null), [])
  const router = useRouter()
  const aprobacion = useFirma()
  const regrabacion = useAccion()
  const idFalta = useId()
  const idConsecuencia = useId()
  const idTitulo = useId()

  const conLinkedin = destinos.includes("linkedin")
  const conInstagram = destinos.includes("instagram")
  // The findings of the LinkedIn text are shown with it, and only count when LinkedIn is among the destinations.
  const revisionDelTexto = sinLinkedin(datos.revision)
  const revisionDeLinkedin = datos.revision.filter((hallazgo) => hallazgo.campo === "linkedin")
  const aplicables = hallazgosDeLaAprobacion(datos.revision, { linkedin: conLinkedin })
  const bloqueos = aplicables.filter((hallazgo) => hallazgo.tipo === "bloquea")
  const sinConfirmar = aplicables.filter(
    (hallazgo) => hallazgo.tipo === "advierte" && !confirmadas.has(claveDe(hallazgo)),
  )
  const falta = faltaParaFirmarVideo({
    visto,
    revisado,
    // A piece from before LinkedIn has no text for it yet: the one on screen is only a start until she saves it.
    linkedinSinGuardar: conLinkedin && datos.textoLinkedin === null,
    editando: editandoElTexto || editandoLinkedin,
    bloqueos: bloqueos.length,
    sinRevisar: sinConfirmar,
    hayFecha: fechaElegida !== null,
  })
  const errorDeAccion = aprobacion.error ?? regrabacion.error

  function alternarConfirmacion(hallazgo: Hallazgo, confirmada: boolean) {
    setConfirmadas((actuales) => {
      const siguientes = new Set(actuales)
      if (confirmada) siguientes.add(claveDe(hallazgo))
      else siguientes.delete(claveDe(hallazgo))
      return siguientes
    })
  }

  const panelDe = (hallazgo: Hallazgo) => (
    <MarcaRevision
      key={claveDe(hallazgo)}
      hallazgo={hallazgo}
      confirmada={confirmadas.has(claveDe(hallazgo))}
      alCambiar={(confirmada) => alternarConfirmacion(hallazgo, confirmada)}
    />
  )

  return (
    // On a tablet or a computer (critique 2026-11-05, puertas-escritorio) two columns: on the left the video, as tall as
    // the window lets it be whole and on the left edge of «Inicio» (Federico, 05-11), and under it the texts that go
    // out with it; on the right the title, her check, the date, Más opciones and the signature, which sticks while she
    // reads the texts. The video spans the right column's rows down to a 1fr row, so it never stretches them; the
    // signature's rows run on beside the texts.
    <div data-ancho="puerta" className="@container">
      <div className={cn(COLUMNAS_DE_PUERTA, "dos-columnas:grid-rows-[auto_auto_auto_1fr_auto]")}>
        {/* Placed by the grid in the first free cell: the top of the left column. */}
        <VolverInteligente />
        <div className="mt-3 dos-columnas:col-start-1 dos-columnas:[grid-row:2/5]">
          <ReproductorVideo
            src={datos.videoUrl}
            clave={datos.videoId}
            alVerCompleto={() => setVisto(true)}
            zonas={zonas && conInstagram}
            className="dos-columnas:mx-0 dos-columnas:max-w-[max(16rem,calc((100svh-7rem)*9/16))]"
          />
        </div>

        <div className="dos-columnas:col-start-2 dos-columnas:row-start-2">
          <FilaMeta
            className="mt-[18px] dos-columnas:mt-3"
            pilar={datos.pilar ? etiquetaDePilar(datos.pilar) : undefined}
            largo={`${datos.segundos} s`}
          />
          <h1 id={idTitulo} tabIndex={-1} className="mt-1.5 text-pieza text-balance outline-none">
            {datos.titulo}
          </h1>
          {visto ? <LineaDeEstado tipo="exito" titulo="Lo viste completo" className="mt-3" /> : null}
          <div className="mt-3">
            <Casilla etiqueta="Revisé labios, nombre, subtítulos y cortes" marcada={revisado} alCambiar={setRevisado} />
          </div>

          {datos.primeraVez ? (
            <div className="mt-6">
              <MensajeDePrimeraVez marcar={marcarAvatarVistoAccion} />
            </div>
          ) : null}
          {datos.explicacion ? (
            <Bloque tipo="aviso" className="mt-6">
              <ExplicacionParaConi texto={datos.explicacion} enSusPalabras={TEXTO_ALGO_FALLO} />
            </Bloque>
          ) : null}
        </div>

        {/* Its mt-8 stands in for the first section's, which a first child drops. */}
        <div data-testid="lectura-de-la-puerta" className="mt-8 dos-columnas:col-start-1 dos-columnas:row-start-5">
          {/* With LinkedIn among the destinations its text leads, as it will be published; the caption folds under it. */}
          {conLinkedin ? (
            <Seccion titulo="Así sale en LinkedIn" id="texto-linkedin">
              <TextoLinkedin
                piezaId={datos.id}
                version={datos.version}
                texto={datos.textoLinkedin ?? textoDeLinkedinDesdeInstagram(datos.texto)}
                guardado={datos.textoLinkedin !== null}
                alGuardar={editarTextoLinkedinAccion}
                alEditar={setEditandoLinkedin}
              />
              {datos.textoLinkedin !== null ? revisionDeLinkedin.map(panelDe) : null}
            </Seccion>
          ) : null}

          {conInstagram && conLinkedin ? (
            <MasOpciones className="mt-8" titulo="Así sale en Instagram">
              <TextoDeInstagram
                piezaId={datos.id}
                version={datos.version}
                texto={datos.texto}
                alEditar={setEditandoElTexto}
              />
            </MasOpciones>
          ) : conInstagram ? (
            <Seccion titulo="Así sale en Instagram" id="texto">
              <TextoDeInstagram
                piezaId={datos.id}
                version={datos.version}
                texto={datos.texto}
                alEditar={setEditandoElTexto}
              />
            </Seccion>
          ) : null}

          {revisionDelTexto.length > 0 ? (
            <Seccion titulo="Revisión" id="revision">
              {/* The caption findings count whatever the destinations: without Instagram its editor lives here. */}
              {conInstagram ? null : (
                <TextoDeInstagram
                  piezaId={datos.id}
                  version={datos.version}
                  texto={datos.texto}
                  alEditar={setEditandoElTexto}
                />
              )}
              {revisionDelTexto.map(panelDe)}
            </Seccion>
          ) : null}
        </div>

        <div className="mt-8 dos-columnas:col-start-2 dos-columnas:row-start-3">
          <Seccion titulo="Dónde y cuándo" id="fecha">
            <ElegirFecha eleccion={eleccionDeFecha} meta={`${nombreDeDestinos(destinos)} · hora de Chile`} />
          </Seccion>

          <MasOpciones className="mt-8" titulo="Más opciones" resumen={resumenDeMasOpciones(destinos)}>
            <ElegirDestinos
              elegidos={destinos}
              instagramConectado={datos.instagramConectado}
              linkedinConectado={datos.linkedinConectado}
              alCambiar={setDestinos}
            />
            {conInstagram ? (
              <Boton variante="callado" aria-pressed={zonas} onClick={() => setZonas((actual) => !actual)}>
                {zonas ? "Ocultar" : "Ver"} zonas de Instagram
              </Boton>
            ) : null}
            {regrabando ? (
              <ConfirmacionEnLinea
                trato="destructivo"
                pregunta={`Se vuelve a grabar con tu avatar y este video se descarta.${
                  precioDeRegrabar ? ` Regrabar cuesta ${precioDeRegrabar}.` : ""
                } ¿Seguro?`}
                confirmar="Sí, regrabar"
                volver="Volver"
                cargando={regrabacion.pendiente}
                alConfirmar={() =>
                  regrabacion.ejecutar(
                    () => regrabarAccion(datos.id, datos.version),
                    (r) => setAviso(r.advertencia ?? null),
                  )
                }
                alVolver={() => setRegrabando(false)}
              />
            ) : (
              <div className="grid gap-1.5">
                <Boton
                  variante="secundario"
                  tamano="chico"
                  className="w-full"
                  precio={precioDeRegrabar ?? undefined}
                  onClick={() => setRegrabando(true)}
                >
                  Regrabar video
                </Boton>
                <p className="mx-0.5 text-meta text-apagado">
                  Se vuelve a grabar con tu avatar y este video se descarta.
                </p>
              </div>
            )}
          </MasOpciones>
        </div>

        {aviso ? <Aviso mensaje={aviso} alCerrar={cerrarAviso} lugar="arriba" /> : null}
        <BarraDeFirma
          className={cn(FIRMA_EN_COLUMNA, "dos-columnas:[grid-row:4/-1]")}
          idConsecuencia={idConsecuencia}
          consecuencia={fechaElegida ? `Sale el ${fechaElegida.corta}` : undefined}
          consecuenciaVaria
          arriba={
            <>
              <EstadoDeFirma firma={aprobacion} idDelTitulo={idTitulo} />
              {errorDeAccion ? <Bloque tipo="error" titulo={errorDeAccion} /> : null}
              {falta.tipo === "falta" ? <LineaDeFalta id={idFalta} cosas={falta.cosas} /> : null}
              {falta.tipo === "nada" ? <ResumenListo id={idFalta} cosas={LISTO_PARA_FIRMAR} /> : null}
            </>
          }
        >
          <DeslizarParaAprobar
            habilitado={falta.tipo === "nada"}
            enviando={aprobacion.pendiente}
            describidoPor={fechaElegida ? `${idFalta} ${idConsecuencia}` : idFalta}
            alFirmar={() => {
              if (fechaElegida) {
                aprobacion.firmar(
                  () => aprobarVideoAccion(datos.id, datos.version, fechaElegida.iso, destinos),
                  (programada) => router.replace(`/video/${datos.id}?firmada=${programada.version}`),
                )
              }
            }}
          />
        </BarraDeFirma>
      </div>
    </div>
  )
}
