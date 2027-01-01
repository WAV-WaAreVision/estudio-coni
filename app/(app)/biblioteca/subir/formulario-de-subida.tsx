"use client"

import { CaretLeft, Paperclip } from "@phosphor-icons/react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { type ReactNode, useEffect, useId, useRef, useState } from "react"
import { BorradorRecuperado } from "@/components/borrador-recuperado"
import { Boton } from "@/components/ui/boton"
import { Casilla } from "@/components/ui/casilla"
import { clasesDeBoton } from "@/components/ui/clases-de-boton"
import { Eleccion } from "@/components/ui/filas"
import { ICONO } from "@/components/ui/icono"
import { LineaDeBloqueo } from "@/components/ui/linea-de-bloqueo"
import { LineaDeError } from "@/components/ui/linea-de-error"
import { CLASES_DE_VOLVER, Volver } from "@/components/ui/volver"
import { useBorrador } from "@/components/use-borrador"
import type { EpisodioVisto } from "@/lib/acciones/enlace-de-audio"
import { ERROR_GENERICO, ERROR_SESION_VENCIDA } from "@/lib/acciones/resultado"
import type { AutorDeLista } from "@/lib/dominio/biblioteca/autores"
import {
  armarEntrada,
  type EntradaDeSubida,
  GUARDANDO,
  HREF_TRAS_SUBIR,
  juntarArchivos,
  moverArchivo,
  PREPARANDO,
  progresoDeSubida,
} from "@/lib/dominio/biblioteca/borrador-de-subida"
import type { FuenteDeLista } from "@/lib/dominio/biblioteca/fuentes"
import { AYUDA_DE_ROL, ETIQUETA_DE_ROL, ROLES, type Rol, type TipoDeMaterial } from "@/lib/dominio/biblioteca/modelo"
import { PALABRAS } from "@/lib/dominio/biblioteca/palabras"
import {
  ACEPTA_TODO,
  ACEPTA_VIDEO,
  AYUDA_DEL_CAMPO,
  detectarTipo,
  EXTENSIONES_POR_TIPO,
  extensionDe,
  FALTA_EL_ARCHIVO,
  FALTA_EL_EPISODIO,
  FALTA_LA_ENTRADA,
  GUARDADO_SIN_INICIAR,
  leerEntrada,
  NO_ENCONTRE,
  NO_RECONOZCO,
  normalizarEnlace,
  PESA_DEMASIADO,
  TAMANO_MAXIMO_BYTES,
  tipoEfectivo,
  YA_LO_SUBISTE,
} from "@/lib/dominio/biblioteca/subir"
import { esYoutube, PASOS_DE_YOUTUBE } from "@/lib/dominio/biblioteca/youtube"
import type { Tarifas } from "@/lib/dominio/material-de-lote/estimar"
import { AYUDA_DE_PANTALLA, LEER_PANTALLA } from "@/lib/dominio/material-de-lote/palabras"
import { claseDeEnlace } from "@/lib/dominio/podcasts/enlace"
import { REVISANDO_EL_ENLACE } from "@/lib/dominio/podcasts/palabras"
import { abrirHuellas } from "@/lib/navegador/huella"
import { NO_PUDE_LEERLO } from "@/lib/navegador/revisar-carpeta"
import { cn } from "@/lib/utils"
import {
  confirmarMaterialAccion,
  crearAutorAccion,
  crearFuenteAccion,
  crearMaterialAccion,
  descartarMaterialAccion,
} from "../acciones"
import { Campo, CLASES_DE_CAMPO } from "../campo"
import { SelectorDeAutor } from "../selector-de-autor"
import { SelectorDeFuente } from "../selector-de-fuente"
import { AvisoDeRepetido, type Hallazgo } from "./aviso-de-repetido"
import { EnlaceRevisado } from "./enlace-revisado"
import { ListaDeImagenes } from "./lista-de-imagenes"
import { pedir } from "./pedir"
import { subirArchivos } from "./subida-cliente"
import { TipoDetectado } from "./tipo-detectado"
import { type Respuesta, useEnlaceRevisado } from "./use-enlace-revisado"

type Lectura = { ok: true; entrada: EntradaDeSubida; aSubir: File[] } | { ok: false; error: string }

type DelEnlace = Pick<EntradaDeSubida, "episodio" | "esAudio">

/** What looking at the link adds to what is sent: nothing for a page. */
function delEnlace(respuesta: Respuesta | null, elegido: EpisodioVisto | null): DelEnlace {
  if (!respuesta?.ok || respuesta.revision.clase === "pagina") return {}
  if (respuesta.revision.clase === "audio") return { esAudio: true }
  return { episodio: elegido ? { podcastId: elegido.podcastId, guid: elegido.guid } : null }
}

/** One episode that needs no confirmation is already chosen. */
function episodioElegido(respuesta: Respuesta | null, guid: string | null): EpisodioVisto | null {
  if (!respuesta?.ok || respuesta.revision.clase !== "episodios") return null
  const { porConfirmar, episodios } = respuesta.revision
  return (porConfirmar ? episodios.find((episodio) => episodio.guid === guid) : episodios[0]) ?? null
}

interface Propiedades {
  autores: AutorDeLista[]
  fuentes: FuenteDeLista[]
  /** The page's heading, between the way back and the form. */
  encabezado: ReactNode
  /** The Biblioteca's pause text while Claude is paused (A6): she can prepare the upload, not send it. */
  pausa?: string | null
  /** For the estimate of a link that leads to an audio. */
  tarifas: Tarifas
}

export function FormularioDeSubida({ autores, fuentes, encabezado, pausa = null, tarifas }: Propiedades) {
  const router = useRouter()
  const id = useId()
  const principal = useRef<HTMLInputElement>(null)
  const elegirArchivo = useRef<HTMLButtonElement>(null)
  const botonSubir = useRef<HTMLButtonElement>(null)
  const delPost = useRef<HTMLInputElement>(null)
  const cajaDeEntrada = useRef<HTMLTextAreaElement>(null)
  const cajaDeTranscripcion = useRef<HTMLTextAreaElement>(null)
  // A tap that lands before the screen re-renders still sees `ocupado` false: the ref is the real lock.
  const enCurso = useRef(false)
  // Once the row exists, a retry only confirms it again (a second confirmation is a no-op): never a second material.
  const creadoId = useRef<string | null>(null)
  // The discard of a material she edited away from; the next Subir waits for it before creating the new one.
  const descartando = useRef<Promise<void>>(Promise.resolve())
  const [texto, setTexto] = useState("")
  const [archivos, setArchivos] = useState<File[]>([])
  const [manual, setManual] = useState<TipoDeMaterial | null>(null)
  // Each new input remounts the type line: an open Tipo select closes back to what is detected.
  const [entradaNumero, setEntradaNumero] = useState(0)
  const [transcripcion, setTranscripcion] = useState("")
  const [referencia, setReferencia] = useState("")
  const [videoDelPost, setVideoDelPost] = useState<File | null>(null)
  const [titulo, setTitulo] = useState("")
  const [autorId, setAutorId] = useState("")
  const [fuenteId, setFuenteId] = useState<string | null>(null)
  const [rol, setRol] = useState<Rol | "">("")
  const [declaracion, setDeclaracion] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [progreso, setProgreso] = useState<string | null>(null)
  const [leerPantalla, setLeerPantalla] = useState(false)
  /** What was already there when she pressed Subir; «Subir igual» sends it anyway. */
  const [repetido, setRepetido] = useState<Hallazgo | null>(null)
  /** The episode she chose among those found; an id of another link chooses nothing. */
  const [guid, setGuid] = useState<string | null>(null)
  /** She pressed Subir before seeing what the link is. */
  const [sinMirar, setSinMirar] = useState(false)
  const tarjeta = useRef<HTMLElement>(null)
  // A create form: "nuevo" clears once the material is kept, so the next upload starts empty.
  const borradorDeEntrada = useBorrador({
    campo: "subida-entrada",
    id: "nuevo",
    valor: texto,
    guardado: "",
    caja: cajaDeEntrada,
  })
  const borradorDeTranscripcion = useBorrador({
    campo: "subida-transcripcion",
    id: "nuevo",
    valor: transcripcion,
    guardado: "",
    caja: cajaDeTranscripcion,
  })

  /** Both boxes stay editable during the upload: what she typed after Subir stays as a draft for the next one. */
  function limpiarBorradores(enviados: { texto: string; transcripcion: string }) {
    borradorDeEntrada.limpiarSiSigue(enviados.texto, "")
    borradorDeTranscripcion.limpiarSiSigue(enviados.transcripcion, "")
  }

  const ocupado = progreso !== null

  // Leaving mid-upload would keep a material whose files never arrive (D10): the browser asks first.
  useEffect(() => {
    if (!ocupado) return
    const avisar = (evento: BeforeUnloadEvent) => evento.preventDefault()
    window.addEventListener("beforeunload", avisar)
    return () => window.removeEventListener("beforeunload", avisar)
  }, [ocupado])

  // An upload that ends after she left must not pull her back to the list.
  const montado = useRef(true)
  useEffect(() => {
    montado.current = true
    return () => {
      montado.current = false
    }
  }, [])
  const deteccion = detectarTipo({ texto, archivos })
  const efectivo = tipoEfectivo(deteccion, manual)
  const tipo = efectivo?.tipo ?? null
  // A PDF she calls Imagen has no thumbnail to show: the list of names stays until the server says no.
  const sonImagenes =
    archivos.length > 0 && archivos.every((archivo) => EXTENSIONES_POR_TIPO.imagen.includes(extensionDe(archivo.name)))
  // "youtu.be/abc" is the same link as "https://youtu.be/abc": the extras follow the address it points to.
  const enlaceLeido = normalizarEnlace(texto)
  const enlace = enlaceLeido ?? texto.trim()
  const porRevisar =
    tipo === "link" && enlaceLeido !== null && claseDeEnlace(enlaceLeido).clase !== "sin_mirar" ? enlaceLeido : null
  const { revisando, respuesta, revisar } = useEnlaceRevisado(porRevisar)
  const elegido = episodioElegido(respuesta, guid)
  const revision = respuesta?.ok ? respuesta.revision : null
  const enlaceEsVideo = (revision?.clase === "audio" ? revision.tipo : elegido?.tipo) === "video"

  /** Editing after a failed confirmation: that material is not the one she now sees, so it goes and Subir creates again. */
  function olvidarCreado() {
    // First: while the notice shows nothing was created, and what it says is about what she had before this edit.
    setRepetido(null)
    const viejo = creadoId.current
    if (!viejo) return
    creadoId.current = null
    descartando.current = descartando.current.then(async () => {
      const descartado = await pedir(() => descartarMaterialAccion(viejo))
      if (!descartado.ok) console.error(`No pude descartar el material ${viejo}`, descartado.error)
    })
  }

  // One field, two ways in (D4): typing clears the files, picking clears the text; either clears a manual type.
  function escribir(nuevo: string) {
    olvidarCreado()
    setTexto(nuevo)
    setArchivos([])
    setManual(null)
    setSinMirar(false)
    setEntradaNumero((numero) => numero + 1)
    setError(null)
  }

  function elegir(elegidos: File[]) {
    if (elegidos.length === 0) return
    olvidarCreado()
    const juntos = juntarArchivos(archivos, elegidos)
    setArchivos(juntos.archivos)
    setTexto("")
    setManual(null)
    setEntradaNumero((numero) => numero + 1)
    setError(juntos.error)
  }

  function quitarArchivo(indice: number) {
    olvidarCreado()
    const quedan = archivos.filter((_, posicion) => posicion !== indice)
    setArchivos(quedan)
    // The list goes away with its last file: the focus goes back to where files come from.
    if (quedan.length === 0) elegirArchivo.current?.focus()
  }

  function quitarRepetidas(repetidas: readonly File[]) {
    olvidarCreado()
    setArchivos(archivos.filter((archivo) => !repetidas.includes(archivo)))
    // The button she pressed goes away with the notice.
    botonSubir.current?.focus()
  }

  function elegirVideo(elegido: File | undefined) {
    if (!elegido) return
    if (elegido.size > TAMANO_MAXIMO_BYTES) {
      setError(PESA_DEMASIADO)
      return
    }
    olvidarCreado()
    setError(null)
    setVideoDelPost(elegido)
  }

  function elegirRol(opcion: Rol) {
    olvidarCreado()
    setRol(opcion)
    // What Coni says is by Coni: her author is the obvious pick while none is chosen.
    if (opcion === "voz_propia" && autorId === "") setAutorId(autores.find((autor) => autor.tipo === "coni")?.id ?? "")
    setError(null)
  }

  /** The same rules the server runs again (leerEntrada): nothing is sent while one fails. */
  function leerFormulario(visto: Respuesta | null): Lectura {
    if (!efectivo) return { ok: false, error: archivos.length > 0 ? NO_RECONOZCO : FALTA_LA_ENTRADA }
    const { entrada: armada, aSubir } = armarEntrada({
      tipo: efectivo.tipo,
      texto,
      archivos,
      videoDelPost,
      transcripcion,
      referencia,
      titulo,
      autorId,
      fuenteId,
      rol,
      declaracion,
    })
    const entrada = { ...armada, ...delEnlace(porRevisar ? visto : null, elegido) }
    const lectura = leerEntrada(entrada)
    return lectura.ok ? { ok: true, entrada, aSubir } : { ok: false, error: lectura.error }
  }

  function ir(ruta: string) {
    if (montado.current) router.push(ruta)
  }

  function fallar(mensaje: string) {
    setProgreso(null)
    if (mensaje === ERROR_SESION_VENCIDA) ir("/ingreso")
    else setError(mensaje)
  }

  /** Subir before the link was looked at: a page goes on; anything that costs more is shown to her first. */
  async function mirarAntes(cual: string): Promise<Respuesta | "detenido"> {
    setProgreso(REVISANDO_EL_ENLACE)
    const llegada = await revisar(cual)
    setProgreso(null)
    if (llegada.ok && llegada.revision.clase === "pagina") return llegada
    if (!llegada.ok && llegada.error === ERROR_SESION_VENCIDA) ir("/ingreso")
    setSinMirar(true)
    tarjeta.current?.focus()
    return "detenido"
  }

  /** Create the row and its signed uploads, put each file straight to the store, then confirm (spec section 3). */
  async function subir(subirIgual = false) {
    if (enCurso.current) return
    setError(null)
    setRepetido(null)
    setSinMirar(false)
    const pendiente = creadoId.current
    // What she can see is missing comes first; the episode is asked once the link was looked at.
    const antes = pendiente ? null : leerFormulario(respuesta)
    if (antes && !antes.ok && (antes.error !== FALTA_EL_EPISODIO || respuesta?.ok)) {
      setError(antes.error)
      return
    }
    enCurso.current = true
    try {
      const visto = pendiente || porRevisar === null || respuesta?.ok ? respuesta : await mirarAntes(porRevisar)
      if (visto === "detenido") return
      const leido = pendiente ? null : leerFormulario(visto)
      if (leido && !leido.ok) {
        setError(leido.error)
        return
      }
      await descartando.current
      if (pendiente) await confirmar(pendiente)
      else if (leido) await crearYSubir(leido, subirIgual)
    } finally {
      enCurso.current = false
    }
  }

  /** One fingerprint per file, in order; a file this browser cannot read is refused here, before any row exists. */
  async function huellasDe(aSubir: readonly File[]): Promise<string[]> {
    if (aSubir.length === 0) return []
    const huellas = abrirHuellas()
    try {
      const listas: string[] = []
      for (const archivo of aSubir) listas.push(await huellas.de(archivo))
      return listas
    } finally {
      huellas.cerrar()
    }
  }

  async function crearYSubir(leido: Extract<Lectura, { ok: true }>, subirIgual: boolean) {
    setProgreso(PREPARANDO)
    let huellas: string[]
    try {
      huellas = await huellasDe(leido.aSubir)
    } catch (falla) {
      console.error("No pude leer los archivos antes de subirlos", falla)
      fallar(NO_PUDE_LEERLO)
      return
    }
    const entrada = {
      ...leido.entrada,
      leerPantalla,
      subirIgual,
      archivos: leido.entrada.archivos.map((archivo, indice) => ({ ...archivo, huella: huellas[indice] ?? null })),
    }
    const creado = await pedir(() => crearMaterialAccion(entrada))
    if (!creado.ok) {
      fallar(creado.error)
      return
    }
    if (creado.estado === "repetido") {
      setProgreso(null)
      const [previo] = creado.repetidos
      const hallados = new Set(creado.repetidos.map(({ huella }) => huella))
      const repetidas = leido.aSubir.filter((_, indice) => hallados.has(huellas[indice] ?? null))
      const total = leido.aSubir.length
      const fotos = total > 1 && repetidas.length > 0 ? { repetidas, total } : null
      setRepetido(previo ? { previo, hoy: new Date(), fotos } : null)
      return
    }
    try {
      await subirArchivos({
        subidas: creado.subidas,
        archivos: leido.aSubir,
        alAvanzar: (hechos, total) => setProgreso(progresoDeSubida(hechos, total)),
      })
    } catch (falla) {
      // The row exists before the upload: a failed upload must not leave a material that will never have its file.
      const descartado = await pedir(() => descartarMaterialAccion(creado.materialId))
      if (!descartado.ok) console.error(`No pude descartar el material ${creado.materialId}`, descartado.error)
      fallar(falla instanceof Error ? falla.message : ERROR_GENERICO)
      return
    }
    creadoId.current = creado.materialId
    await confirmar(creado.materialId)
  }

  async function confirmar(materialId: string) {
    // This render's values: what was sent (any edit since forgets the created row, so a retry sends them again).
    const enviados = { texto, transcripcion }
    setProgreso(GUARDANDO)
    const confirmado = await pedir(() => confirmarMaterialAccion(materialId))
    if (confirmado.ok) {
      limpiarBorradores(enviados)
      ir(HREF_TRAS_SUBIR)
      return
    }
    // Saved but not started: the row on the list already offers Reintentar.
    if (confirmado.error === GUARDADO_SIN_INICIAR) {
      limpiarBorradores(enviados)
      ir("/biblioteca")
      return
    }
    // The server deleted a material whose file was wrong, or no longer finds it: the next Subir starts over.
    if ([FALTA_EL_ARCHIVO, PESA_DEMASIADO, NO_ENCONTRE, YA_LO_SUBISTE].includes(confirmado.error))
      creadoId.current = null
    fallar(confirmado.error)
  }

  return (
    <>
      {ocupado ? (
        // biome-ignore lint/a11y/useSemanticElements: an <a> with no href is not a link; this one says it is inactive
        <span
          role="link"
          aria-disabled="true"
          // No href while uploading: as a disabled Boton, still found by the focus and a screen reader, going nowhere.
          tabIndex={0}
          className={cn(CLASES_DE_VOLVER, "cursor-not-allowed bg-piedra-honda text-apagado shadow-none")}
        >
          <CaretLeft aria-hidden="true" size={ICONO.medio} />
          Volver a Biblioteca
        </span>
      ) : (
        <Volver href="/biblioteca">Volver a Biblioteca</Volver>
      )}
      {encabezado}
      <form
        aria-label="Subir material"
        noValidate
        className="grid gap-6 md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] md:items-start md:gap-10"
        onSubmit={(evento) => {
          evento.preventDefault()
          if (!ocupado && pausa === null) void subir()
        }}
      >
        {/* A computer shows what she uploads and who made it on the left, and how it gets filed on the right, whose
            actions stay in view while the left grows (a transcript, twenty images). The order is the phone's: the left
            comes first in the DOM, so the focus and a screen reader meet it first. */}
        <div className="grid min-w-0 gap-6">
          <div className="grid gap-3">
            <Campo id={`${id}-entrada`} etiqueta="Pega un enlace o elige un archivo" ayuda={AYUDA_DEL_CAMPO}>
              {borradorDeEntrada.recuperado ? (
                <BorradorRecuperado
                  recuperado={borradorDeEntrada.recuperado}
                  alUsar={() => escribir(borradorDeEntrada.usar())}
                  alDescartar={borradorDeEntrada.descartar}
                />
              ) : null}
              <textarea
                ref={cajaDeEntrada}
                id={`${id}-entrada`}
                rows={2}
                autoComplete="off"
                value={texto}
                aria-describedby={`${id}-entrada-ayuda`}
                onChange={(evento) => escribir(evento.target.value)}
                className={cn(CLASES_DE_CAMPO, "resize-none")}
              />
            </Campo>
            <Boton
              ref={elegirArchivo}
              variante="secundario"
              tamano="chico"
              className="w-fit"
              deshabilitado={ocupado}
              icono={<Paperclip aria-hidden="true" size={ICONO.medio} />}
              onClick={() => principal.current?.click()}
            >
              Elegir archivo
            </Boton>
            {/* Never the native "Choose File" (4d): the button above opens it. */}
            <input
              ref={principal}
              type="file"
              hidden
              multiple
              accept={ACEPTA_TODO}
              onChange={(evento) => {
                elegir(Array.from(evento.target.files ?? []))
                evento.target.value = ""
              }}
            />
            {tipo === "imagen" && sonImagenes ? (
              <ListaDeImagenes
                archivos={archivos}
                ocupado={ocupado}
                alMover={(indice, hacia) => {
                  olvidarCreado()
                  setArchivos(moverArchivo(archivos, indice, hacia))
                }}
                alQuitar={quitarArchivo}
              />
            ) : archivos.length > 0 ? (
              <ul aria-label="Archivos elegidos" className="grid gap-2">
                {archivos.map((archivo, indice) => (
                  // The key is the position: the same file may be picked twice.
                  <li
                    key={`${indice}-${archivo.name}`}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-bloque bg-piedra-honda p-3"
                  >
                    <span className="text-cuerpo break-words">{archivo.name}</span>
                    {archivos.length === 1 ? (
                      <Boton
                        variante="callado"
                        aria-label="Quitar el archivo"
                        deshabilitado={ocupado}
                        onClick={() => quitarArchivo(indice)}
                      >
                        Quitar
                      </Boton>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : null}
            {deteccion === null && archivos.length > 0 && error !== NO_RECONOZCO ? (
              <p className="text-meta text-apagado">{NO_RECONOZCO}</p>
            ) : null}
            <TipoDetectado
              key={entradaNumero}
              efectivo={efectivo}
              ocupado={ocupado}
              alElegir={(elegido) => {
                olvidarCreado()
                setManual(elegido)
              }}
            />
          </div>

          {tipo === "link" && esYoutube(enlace) ? (
            <Campo id={`${id}-transcripcion`} etiqueta="Transcripción del video" ayuda={PASOS_DE_YOUTUBE}>
              {borradorDeTranscripcion.recuperado ? (
                <BorradorRecuperado
                  recuperado={borradorDeTranscripcion.recuperado}
                  alUsar={() => {
                    const recuperado = borradorDeTranscripcion.usar()
                    olvidarCreado()
                    setTranscripcion(recuperado)
                  }}
                  alDescartar={borradorDeTranscripcion.descartar}
                />
              ) : null}
              <textarea
                ref={cajaDeTranscripcion}
                id={`${id}-transcripcion`}
                rows={6}
                value={transcripcion}
                aria-describedby={`${id}-transcripcion-ayuda`}
                onChange={(evento) => {
                  olvidarCreado()
                  setTranscripcion(evento.target.value)
                }}
                className={cn(CLASES_DE_CAMPO, "min-h-40 resize-none")}
              />
            </Campo>
          ) : null}
          {porRevisar === null ? null : (
            <EnlaceRevisado
              ref={tarjeta}
              nombre={`${id}-episodio`}
              revisando={revisando}
              respuesta={respuesta}
              elegido={elegido}
              tarifas={tarifas}
              rol={rol}
              leerPantalla={leerPantalla}
              sinMirar={sinMirar}
              alElegir={(cual) => {
                olvidarCreado()
                setGuid(cual)
                setError(null)
              }}
            />
          )}

          {tipo === "post" ? (
            <div className="grid gap-2">
              <p className="text-cuerpo font-semibold">
                Video <span className="font-normal text-apagado">(opcional)</span>
              </p>
              {videoDelPost ? (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-bloque bg-piedra-honda p-3">
                  <span className="text-cuerpo break-words">{videoDelPost.name}</span>
                  <Boton
                    variante="callado"
                    aria-label="Quitar el video"
                    deshabilitado={ocupado}
                    onClick={() => {
                      olvidarCreado()
                      setVideoDelPost(null)
                    }}
                  >
                    Quitar
                  </Boton>
                </div>
              ) : (
                <Boton
                  variante="secundario"
                  tamano="chico"
                  className="w-fit"
                  deshabilitado={ocupado}
                  onClick={() => delPost.current?.click()}
                >
                  Elegir video
                </Boton>
              )}
              <input
                ref={delPost}
                type="file"
                hidden
                accept={ACEPTA_VIDEO}
                onChange={(evento) => {
                  elegirVideo(evento.target.files?.[0])
                  evento.target.value = ""
                }}
              />
            </div>
          ) : null}

          {tipo === "video" || (porRevisar !== null && enlaceEsVideo) ? (
            <Casilla
              etiqueta={LEER_PANTALLA}
              detalle={AYUDA_DE_PANTALLA}
              marcada={leerPantalla}
              alCambiar={(marcada) => {
                olvidarCreado()
                setLeerPantalla(marcada)
              }}
            />
          ) : null}
          {tipo === "video" || tipo === "imagen" ? (
            <Campo id={`${id}-referencia`} etiqueta="Link de referencia (no se abre)">
              <input
                id={`${id}-referencia`}
                type="url"
                inputMode="url"
                autoComplete="off"
                placeholder="https://"
                value={referencia}
                onChange={(evento) => {
                  olvidarCreado()
                  setReferencia(evento.target.value)
                }}
                className={CLASES_DE_CAMPO}
              />
            </Campo>
          ) : null}

          <Campo
            id={`${id}-titulo`}
            etiqueta={
              <>
                Título <span className="font-normal text-apagado">(opcional)</span>
              </>
            }
          >
            <input
              id={`${id}-titulo`}
              type="text"
              value={titulo}
              onChange={(evento) => {
                olvidarCreado()
                setTitulo(evento.target.value)
              }}
              className={CLASES_DE_CAMPO}
            />
          </Campo>

          <SelectorDeAutor
            autores={autores}
            valor={autorId}
            alElegir={(elegido) => {
              olvidarCreado()
              setAutorId(elegido)
              setError(null)
            }}
            alCrear={crearAutorAccion}
          />

          <fieldset className="grid gap-1.5">
            <legend className="mb-1.5 text-cuerpo font-semibold">
              ¿Es parte de un evento? <span className="font-normal text-apagado">(opcional)</span>
            </legend>
            <SelectorDeFuente
              fuentes={fuentes}
              valor={fuenteId}
              alCambiar={(elegido) => {
                olvidarCreado()
                setFuenteId(elegido)
                setError(null)
              }}
              alCrear={crearFuenteAccion}
            />
          </fieldset>
        </div>

        <div className="grid min-w-0 gap-6 md:sticky md:top-24 md:rounded-panel md:bg-piedra-alta md:p-5">
          <fieldset className="elecciones grid">
            <legend className="text-cuerpo font-semibold">{PALABRAS.papel}</legend>
            {ROLES.map((opcion) => (
              <Eleccion
                key={opcion}
                nombre={`${id}-rol`}
                valor={opcion}
                elegido={rol === opcion}
                etiqueta={ETIQUETA_DE_ROL[opcion]}
                detalle={AYUDA_DE_ROL[opcion]}
                alElegir={() => elegirRol(opcion)}
              />
            ))}
          </fieldset>

          <Casilla
            etiqueta="Este material no contiene datos de pacientes"
            marcada={declaracion}
            alCambiar={(marcada) => {
              olvidarCreado()
              setDeclaracion(marcada)
            }}
          />

          {/* Rendered before it has text, or a screen reader may never say it. */}
          <div aria-live="polite" className="empty:sr-only">
            {repetido ? (
              <AvisoDeRepetido
                hallazgo={repetido}
                bloqueo={pausa !== null ? `${id}-pausa` : null}
                alSubirIgual={() => {
                  botonSubir.current?.focus()
                  void subir(true)
                }}
                alQuitar={quitarRepetidas}
              />
            ) : null}
          </div>
          {error ? <LineaDeError>{error}</LineaDeError> : null}
          {/* Empty, it leaves the grid (no extra gap) but stays rendered: a hidden live region may never announce. */}
          <output aria-live="polite" className="block text-cuerpo text-tinta empty:sr-only">
            {progreso}
          </output>

          {pausa !== null ? <LineaDeBloqueo id={`${id}-pausa`}>{pausa}</LineaDeBloqueo> : null}
          <div className="grid gap-3 md:flex md:items-center md:gap-6">
            <Boton
              ref={botonSubir}
              type="submit"
              cargando={ocupado}
              deshabilitado={pausa !== null}
              aria-describedby={pausa !== null ? `${id}-pausa` : undefined}
              className="md:w-auto"
            >
              Subir
            </Boton>
            {/* Leaving mid-upload would keep a material whose files never arrive (D10). */}
            {ocupado ? null : (
              <Link href="/biblioteca" className={clasesDeBoton({ variante: "callado", className: "justify-center" })}>
                Cancelar
              </Link>
            )}
          </div>
        </div>
      </form>
    </>
  )
}
