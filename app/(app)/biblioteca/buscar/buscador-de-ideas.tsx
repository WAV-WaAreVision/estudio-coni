"use client"

import { MagnifyingGlass } from "@phosphor-icons/react"
import Link from "next/link"
import { useSearchParams } from "next/navigation"
import {
  type CSSProperties,
  type FormEvent,
  Fragment,
  type MouseEvent,
  type Ref,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react"
import { Boton } from "@/components/ui/boton"
import { clasesDeBoton } from "@/components/ui/clases-de-boton"
import { ICONO } from "@/components/ui/icono"
import { Interruptor } from "@/components/ui/interruptor"
import { LineaDeError } from "@/components/ui/linea-de-error"
import { MasOpciones } from "@/components/ui/mas-opciones"
import type { Busqueda, ConexionDeBusqueda, ResultadoDeBusqueda } from "@/lib/buscador/buscar"
import { hrefDeAfirmacion } from "@/lib/dominio/biblioteca/etiquetas-de-afirmacion"
import { hrefDeTema } from "@/lib/dominio/biblioteca/filtros-de-temas"
import {
  CLAVES_DE_FILTRO,
  type ClaveDeFiltro,
  EJEMPLOS_DE_BUSQUEDA,
  ETIQUETAS_DE_FILTRO,
  etiquetaDeVia,
  FILTROS_VACIOS,
  type FiltrosDeBusqueda,
  filtrosDeFormulario,
  hrefDeBusqueda,
  hrefDeIdeaEnMaterial,
  LARGO_MAXIMO_DE_FRASE,
  type OpcionDeFiltro,
  type OpcionesDeFiltros,
  PASOS_DE_PERILLA,
  type PasoDePerilla,
  pasoDeIndice,
  pasoDePerilla,
  RUTA_DE_BUSCAR,
  RUTA_DE_PRESUPUESTO,
  TEXTOS_DEL_BUSCADOR as T,
  type ValoresDeFiltros,
} from "@/lib/dominio/buscador"
import { type ColeccionBreve, rutaParaCombinar, TEXTOS_DE_COLECCIONES } from "@/lib/dominio/colecciones"
import { NOMBRE_DE_RED, REDES } from "@/lib/dominio/pilares"
import { Campo, CLASES_DE_CAMPO } from "../campo"
import { GuardarEnColeccion } from "../colecciones/guardar-en-coleccion"
import { InsigniasDeIdea } from "../insignias-de-idea"
import { abrirResultadoAccion, buscarAccion, cambiarPerillaAccion } from "./acciones"

/** What a search sent: the slider runs it again as it was, whatever the panel says now. */
interface Enviada {
  frase: string
  filtros: FiltrosDeBusqueda
  verOcultas: boolean
}

type Estado =
  | { tipo: "inicio" }
  // `anterior`: what stays on screen, dimmed, while the slider runs the same phrase again (deviation 10).
  | { tipo: "buscando"; anterior: Busqueda | null }
  | { tipo: "listo"; busqueda: Busqueda }
  | { tipo: "error"; mensaje: string }

function enPantalla(estado: Estado): Busqueda | null {
  if (estado.tipo === "listo") return estado.busqueda
  if (estado.tipo === "buscando") return estado.anterior
  return null
}

const ENLACE = "underline underline-offset-4"

function opcionesDe(clave: ClaveDeFiltro, opciones: OpcionesDeFiltros): OpcionDeFiltro[] {
  switch (clave) {
    case "red":
      return REDES.map((red) => ({ valor: red, etiqueta: NOMBRE_DE_RED[red] }))
    case "pilar_id":
      return opciones.pilares
    case "autor_id":
      return opciones.autores
    default:
      return opciones[clave]
  }
}

/** A middle click opens the claim in a new tab without a click event. */
function alClicMedio(alAbrir: () => void) {
  return (evento: MouseEvent<HTMLAnchorElement>) => {
    if (evento.button === 1) alAbrir()
  }
}

/** Fire and forget: a failure is logged and never stops her from opening the claim. */
function anotarApertura(busquedaId: string | null, afirmacionId: string): void {
  if (!busquedaId) return
  abrirResultadoAccion({ busquedaId, afirmacionId })
    .then((resultado) => {
      if (!resultado.ok) console.error("No pude anotar que abrió un resultado", resultado.error)
    })
    .catch((error: unknown) => console.error("No pude anotar que abrió un resultado", error))
}

/**
 * Biblioteca › Buscar (changes 1-A, 1-B and 1-C). `?q=` changes only when she searches (1-A deviation 12), so «Atrás» lands
 * on an earlier phrase and searches it again; the filters are not in the address. The slider lives in her account.
 */
export function BuscadorDeIdeas({
  colecciones,
  opciones,
  perilla: perillaGuardada,
}: {
  colecciones: readonly ColeccionBreve[]
  opciones: OpcionesDeFiltros
  perilla: PasoDePerilla
}) {
  const q = useSearchParams().get("q")
  const [frase, setFrase] = useState(q ?? "")
  const [filtros, setFiltros] = useState<ValoresDeFiltros>(FILTROS_VACIOS)
  const [verOcultas, setVerOcultas] = useState(false)
  const [estado, setEstado] = useState<Estado>({ tipo: "inicio" })
  const [perilla, setPerilla] = useState<PasoDePerilla>(perillaGuardada)
  const [errorDePerilla, setErrorDePerilla] = useState<string | null>(null)
  // The last step asked of the server: releasing on it again saves nothing.
  const perillaPedida = useRef<PasoDePerilla>(perillaGuardada)
  // The last step the server confirmed: a failed save goes back to it.
  const perillaConfirmada = useRef<PasoDePerilla>(perillaGuardada)
  // Saves take turns like searches: only the latest may put the slider back or search again.
  const turnoDePerilla = useRef(0)
  // The phrase on screen: a ?q= equal to it is our own pushState, not «Atrás».
  const buscada = useRef<string | null>(null)
  // Every run takes a turn: only the last one's answer counts, even when two runs share the phrase (the slider).
  const turno = useRef(0)
  // A name is taken out of the address once the server says so: the bare address that follows is ours, not «Atrás».
  const fueraDeLaDireccion = useRef<string | null>(null)
  // The button reads as disabled while searching, but Enter in the field submits the form too.
  const enCurso = useRef(false)
  // Only a search she started takes the focus to the results; one run from the address leaves it where it is.
  const enfocarAlTerminar = useRef(false)
  const titulo = useRef<HTMLHeadingElement>(null)
  // «Atrás» reruns with the filters she has now.
  const elegidos = useRef({ filtros, verOcultas })
  elegidos.current = { filtros, verOcultas }
  // The last search sent from the phrase: the slider repeats it, not filters changed in the panel since.
  const enviada = useRef<Enviada | null>(null)

  /** `repetir`: the slider runs a sent search again, keeping the results on screen dimmed meanwhile. */
  const buscar = useCallback(async (texto: string, repetir: Enviada | null = null) => {
    const limpia = texto.trim()
    if (!limpia) return
    const pedido: Enviada = repetir ?? {
      frase: limpia,
      filtros: filtrosDeFormulario(elegidos.current.filtros),
      verOcultas: elegidos.current.verOcultas,
    }
    if (repetir === null) enviada.current = pedido
    turno.current += 1
    const mio = turno.current
    buscada.current = limpia
    fueraDeLaDireccion.current = null
    enCurso.current = true
    setEstado((previo) => ({ tipo: "buscando", anterior: repetir ? enPantalla(previo) : null }))
    let siguiente: Estado
    try {
      const resultado = await buscarAccion(repetir ? { ...pedido, origen: "perilla" } : pedido)
      siguiente = resultado.ok
        ? { tipo: "listo", busqueda: resultado.busqueda }
        : { tipo: "error", mensaje: resultado.error }
    } catch (error) {
      console.error("La búsqueda no llegó al servidor", error)
      siguiente = { tipo: "error", mensaje: T.error }
    }
    // A newer search started while this one ran: its answer is the one that counts.
    if (buscada.current !== limpia || turno.current !== mio) return
    enCurso.current = false
    if (siguiente.tipo === "listo" && siguiente.busqueda.pareceNombre) {
      // Spec: a name is never kept; it leaves the browser's history and the requests a reload would send.
      fueraDeLaDireccion.current = limpia
      window.history.replaceState(null, "", RUTA_DE_BUSCAR)
    }
    if (siguiente.tipo === "listo") setErrorDePerilla(null)
    setEstado(siguiente)
  }, [])

  useEffect(() => {
    const deLaDireccion = q?.trim() ?? ""
    if (!deLaDireccion) {
      // «Atrás» to the bare screen: back to the examples; an answer still on its way is dropped.
      if (buscada.current === null || fueraDeLaDireccion.current === buscada.current) return
      buscada.current = null
      enCurso.current = false
      setFrase("")
      setEstado({ tipo: "inicio" })
      return
    }
    if (deLaDireccion === buscada.current) return
    setFrase(deLaDireccion)
    void buscar(deLaDireccion)
  }, [q, buscar])

  useEffect(() => {
    if (estado.tipo === "buscando" || !enfocarAlTerminar.current) return
    enfocarAlTerminar.current = false
    // An error stays in the field's reach, said by its alert; results take the focus to their heading.
    if (estado.tipo === "listo") titulo.current?.focus()
  }, [estado])

  function buscarYAnotar(texto: string): void {
    const limpia = texto.trim()
    if (!limpia || enCurso.current) return
    if (limpia !== q?.trim()) window.history.pushState(null, "", hrefDeBusqueda(limpia))
    enfocarAlTerminar.current = true
    void buscar(limpia)
  }

  function alEnviar(evento: FormEvent<HTMLFormElement>): void {
    evento.preventDefault()
    buscarYAnotar(frase)
  }

  /** Decision 9: saved on release; after a search, the same phrase runs again at the new step. */
  async function soltarPerilla(valor: PasoDePerilla): Promise<void> {
    if (valor === perillaPedida.current) return
    perillaPedida.current = valor
    // She is on the slider: a search still on its way must not pull the focus to the results.
    enfocarAlTerminar.current = false
    turnoDePerilla.current += 1
    const mio = turnoDePerilla.current
    setErrorDePerilla(null)
    let rechazo: string | null
    try {
      const resultado = await cambiarPerillaAccion(valor)
      rechazo = resultado.ok ? null : resultado.error
    } catch (error) {
      console.error("La perilla no llegó al servidor", error)
      rechazo = T.perillaError
    }
    if (rechazo === null) perillaConfirmada.current = valor
    // A newer save started while this one ran: its answer is the one that counts.
    if (turnoDePerilla.current !== mio) return
    if (rechazo !== null) {
      perillaPedida.current = perillaConfirmada.current
      setPerilla(perillaConfirmada.current)
      setErrorDePerilla(rechazo)
      return
    }
    if (buscada.current && enviada.current) void buscar(buscada.current, enviada.current)
  }

  const mostrada = enPantalla(estado)

  return (
    <div className="grid gap-6 lg:grid-cols-[18rem_minmax(0,1fr)] lg:items-start">
      <search aria-label="Buscar en tu biblioteca">
        <form onSubmit={alEnviar} className="grid gap-4">
          <Campo id="frase-de-busqueda" etiqueta={T.pregunta}>
            <input
              id="frase-de-busqueda"
              type="search"
              enterKeyHint="search"
              value={frase}
              maxLength={LARGO_MAXIMO_DE_FRASE}
              placeholder={T.ejemplo}
              onChange={(evento) => setFrase(evento.target.value)}
              className={CLASES_DE_CAMPO}
            />
          </Campo>
          <Boton
            type="submit"
            cargando={estado.tipo === "buscando"}
            icono={<MagnifyingGlass aria-hidden="true" size={ICONO.medio} />}
          >
            {T.boton}
          </Boton>
          <MasOpciones titulo={T.filtros}>
            <div className="grid gap-3">
              {CLAVES_DE_FILTRO.map((clave) => (
                <Campo key={clave} id={`filtro-${clave}`} etiqueta={ETIQUETAS_DE_FILTRO[clave]}>
                  <select
                    id={`filtro-${clave}`}
                    value={filtros[clave]}
                    onChange={(evento) => setFiltros({ ...filtros, [clave]: evento.target.value })}
                    className={CLASES_DE_CAMPO}
                  >
                    <option value="">{T.cualquiera}</option>
                    {opcionesDe(clave, opciones).map((opcion) => (
                      <option key={opcion.valor} value={opcion.valor}>
                        {opcion.etiqueta}
                      </option>
                    ))}
                  </select>
                </Campo>
              ))}
              <div className="flex min-h-objetivo items-center gap-3">
                <Interruptor
                  encendido={verOcultas}
                  aria-labelledby="ver-ocultas"
                  onClick={() => setVerOcultas(!verOcultas)}
                />
                <span id="ver-ocultas" className="text-cuerpo">
                  {T.verOcultas}
                </span>
              </div>
            </div>
          </MasOpciones>
        </form>
      </search>

      <div className="grid gap-4">
        <PerillaDelBuscador valor={perilla} alMover={setPerilla} alSoltar={(valor) => void soltarPerilla(valor)} />
        {errorDePerilla ? <LineaDeError>{errorDePerilla}</LineaDeError> : null}
        {estado.tipo === "inicio" ? (
          <div className="grid gap-2">
            <p className="text-meta font-semibold text-apagado">{T.pruebaCon}</p>
            <ul className="flex flex-wrap gap-2">
              {EJEMPLOS_DE_BUSQUEDA.map((ejemplo) => (
                <li key={ejemplo}>
                  <Boton
                    variante="secundario"
                    tamano="chico"
                    onClick={() => {
                      setFrase(ejemplo)
                      buscarYAnotar(ejemplo)
                    }}
                  >
                    {ejemplo}
                  </Boton>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        {/* Always mounted, so what arrives in it is announced: the wait, then why it searched as it did. */}
        <div aria-live="polite" className="grid gap-2 empty:sr-only">
          {estado.tipo === "buscando" ? <p className="text-cuerpo text-apagado">{T.buscando}</p> : null}
          {estado.tipo === "listo" ? <AvisosDeBusqueda busqueda={estado.busqueda} /> : null}
        </div>
        {estado.tipo === "error" ? <LineaDeError>{estado.mensaje}</LineaDeError> : null}
        {mostrada ? (
          <Resultados
            busqueda={mostrada}
            colecciones={colecciones}
            refDelTitulo={titulo}
            atenuado={estado.tipo === "buscando"}
          />
        ) : null}
      </div>
    </div>
  )
}

/** A native range, so keyboard and screen reader work as usual; it moves by index over the five steps. */
function PerillaDelBuscador({
  valor,
  alMover,
  alSoltar,
}: {
  valor: PasoDePerilla
  alMover: (valor: PasoDePerilla) => void
  alSoltar: (valor: PasoDePerilla) => void
}) {
  const indice = PASOS_DE_PERILLA.indexOf(valor)
  const leer = (evento: { currentTarget: HTMLInputElement }) => pasoDeIndice(Number(evento.currentTarget.value))
  const rango = useRef<HTMLInputElement>(null)
  const soltar = useRef(alSoltar)
  soltar.current = alSoltar
  // React's onChange is the input event. The native change event is the commit, and the only one that screen readers,
  // switch access or a cancelled pointer send: it saves too. Repeats are absorbed by the saved-step guard.
  useEffect(() => {
    const input = rango.current
    if (!input) return
    const alConfirmar = () => soltar.current(pasoDeIndice(Number(input.value)))
    input.addEventListener("change", alConfirmar)
    return () => input.removeEventListener("change", alConfirmar)
  }, [])
  return (
    <div className="grid gap-1">
      <label htmlFor="perilla-del-buscador" className="text-meta font-semibold text-tinta">
        {T.perilla}
      </label>
      {/* Saved on release (pointer, key, native change or leaving it), not on every step it passes while dragging
          (deviation 9). */}
      <input
        ref={rango}
        id="perilla-del-buscador"
        type="range"
        min={0}
        max={PASOS_DE_PERILLA.length - 1}
        step={1}
        value={indice}
        aria-valuetext={pasoDePerilla(valor)}
        onChange={(evento) => alMover(leer(evento))}
        onPointerUp={(evento) => alSoltar(leer(evento))}
        onKeyUp={(evento) => alSoltar(leer(evento))}
        onBlur={(evento) => alSoltar(leer(evento))}
        className="avance px-2.5"
        style={{ "--p": `${(indice / (PASOS_DE_PERILLA.length - 1)) * 100}%` } as CSSProperties}
      />
      <p aria-hidden="true" className="flex justify-between text-meta text-apagado">
        <span>{T.cerca}</span>
        <span>{T.explorar}</span>
      </p>
    </div>
  )
}

function AvisosDeBusqueda({ busqueda }: { busqueda: Busqueda }) {
  return (
    <>
      {busqueda.motivo === "limite" ? (
        <p className="text-cuerpo">
          {T.limiteAntes}
          <Link href={RUTA_DE_PRESUPUESTO} className={ENLACE}>
            {T.limiteEnlace}
          </Link>
          .
        </p>
      ) : null}
      {busqueda.motivo === "proveedor" || busqueda.motivo === "sin_llave" ? (
        <p className="text-cuerpo">{T.soloPalabras}</p>
      ) : null}
      {busqueda.pareceNombre ? <p className="text-cuerpo">{T.nombre}</p> : null}
    </>
  )
}

// While the slider runs the phrase again, the previous blocks stay on screen, dimmed and marked busy (deviation 10).
const clasesDeBloque = (atenuado: boolean) => `grid gap-4 ${atenuado ? "opacity-60" : ""}`

function Resultados({
  busqueda,
  colecciones,
  refDelTitulo,
  atenuado,
}: {
  busqueda: Busqueda
  colecciones: readonly ColeccionBreve[]
  refDelTitulo: Ref<HTMLHeadingElement>
  atenuado: boolean
}) {
  const alAbrir = (afirmacionId: string) => () => anotarApertura(busqueda.busquedaId, afirmacionId)
  return (
    <>
      <section aria-labelledby="lo-mas-cercano" aria-busy={atenuado || undefined} className={clasesDeBloque(atenuado)}>
        <h2 id="lo-mas-cercano" ref={refDelTitulo} tabIndex={-1} className="text-pieza outline-none">
          {T.titulo}
        </h2>
        {busqueda.temas.length > 0 ? (
          <p className="text-cuerpo">
            {T.temas}{" "}
            {busqueda.temas.map((tema, i) => (
              <Fragment key={tema.id}>
                {i > 0 ? ", " : null}
                <Link href={hrefDeTema(tema.id)} className={ENLACE}>
                  {tema.nombre}
                </Link>
              </Fragment>
            ))}
          </p>
        ) : null}
        {busqueda.resultados.length === 0 ? (
          <p className="text-cuerpo text-apagado">{T.vacio}</p>
        ) : (
          <ol className="grid gap-4 xl:grid-cols-2">
            {busqueda.resultados.map((resultado) => (
              <li key={resultado.afirmacionId} className="grid">
                <TarjetaDeResultado
                  resultado={resultado}
                  colecciones={colecciones}
                  busquedaId={busqueda.busquedaId}
                  alAbrir={alAbrir(resultado.afirmacionId)}
                />
              </li>
            ))}
          </ol>
        )}
      </section>
      <Conexiones busqueda={busqueda} colecciones={colecciones} atenuado={atenuado} alAbrir={alAbrir} />
    </>
  )
}

function Conexiones({
  busqueda,
  colecciones,
  atenuado,
  alAbrir,
}: {
  busqueda: Busqueda
  colecciones: readonly ColeccionBreve[]
  atenuado: boolean
  alAbrir: (afirmacionId: string) => () => void
}) {
  const { estado, resultados } = busqueda.conexiones
  const vacio = estado === "sin_significado" ? T.sinSignificado : T.sinConexiones
  return (
    <section aria-labelledby="conexiones-nuevas" aria-busy={atenuado || undefined} className={clasesDeBloque(atenuado)}>
      <h2 id="conexiones-nuevas" className="text-pieza">
        {T.conexiones}
      </h2>
      {resultados.length === 0 ? (
        <p className="text-cuerpo text-apagado">{vacio}</p>
      ) : (
        <ol className="grid gap-4 xl:grid-cols-2">
          {resultados.map((conexion) => (
            <li key={conexion.afirmacionId} className="grid">
              <TarjetaDeResultado
                resultado={conexion}
                colecciones={colecciones}
                busquedaId={busqueda.busquedaId}
                alAbrir={alAbrir(conexion.afirmacionId)}
              />
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}

function TarjetaDeResultado({
  resultado,
  colecciones,
  busquedaId,
  alAbrir,
}: {
  resultado: ResultadoDeBusqueda | ConexionDeBusqueda
  colecciones: readonly ColeccionBreve[]
  busquedaId: string | null
  alAbrir: () => void
}) {
  const temaPuenteId = "temaPuente" in resultado ? resultado.temaPuente.id : null
  const origen = [
    resultado.materialTitulo ?? T.sinTitulo,
    resultado.autorNombre ?? T.sinAutor,
    resultado.temaNombre ?? T.sinTema,
  ].join(" · ")
  // A connection arrived by neither channel: its card says the path instead (deviation 4).
  const via = "via" in resultado ? etiquetaDeVia(resultado.via) : null
  return (
    <article className="grid content-start gap-3 rounded-panel bg-piedra p-4 shadow-relieve">
      <Link
        href={hrefDeAfirmacion(resultado.afirmacionId)}
        onClick={alAbrir}
        onAuxClick={alClicMedio(alAbrir)}
        className="text-cuerpo font-semibold text-tinta underline-offset-4 hover:underline"
      >
        {resultado.texto}
      </Link>
      <p className="text-meta text-apagado">{origen}</p>
      {"temaPuente" in resultado ? <CaminoDeConexion tema={resultado.temaPuente} /> : null}
      {via || resultado.oculta ? (
        <p className="flex flex-wrap items-center gap-2 text-meta">
          {via ? <span>{via}</span> : null}
          {resultado.oculta ? (
            <span className="rounded-casilla bg-piedra-honda px-2.5 py-1 font-semibold text-tinta">{T.oculta}</span>
          ) : null}
        </p>
      ) : null}
      {resultado.insignias ? (
        <InsigniasDeIdea afirmacionId={resultado.afirmacionId} insignias={resultado.insignias} alAbrir={alAbrir} />
      ) : null}
      <Link
        href={hrefDeIdeaEnMaterial(resultado.materialId, resultado.afirmacionId)}
        onClick={alAbrir}
        onAuxClick={alClicMedio(alAbrir)}
        className={clasesDeBoton({ variante: "callado" })}
      >
        {T.verEnElMaterial}
      </Link>
      {temaPuenteId ? <EnlaceParaCombinar temaPuenteId={temaPuenteId} temaId={resultado.temaId} /> : null}
      <GuardarEnColeccion
        afirmacionId={resultado.afirmacionId}
        autorConfirmado={resultado.autorConfirmado}
        guardadaEn={resultado.guardadaEn}
        colecciones={colecciones}
        temaPuenteId={temaPuenteId}
        busquedaId={busquedaId}
      />
    </article>
  )
}

function EnlaceParaCombinar(idea: { temaPuenteId: string; temaId: string | null }) {
  const ruta = rutaParaCombinar(idea)
  if (ruta === null) return null
  return (
    <Link href={ruta} className={clasesDeBoton({ variante: "callado" })}>
      {TEXTOS_DE_COLECCIONES.combinarEnElTaller}
    </Link>
  )
}

/** The arrows are for the eye; a screen reader hears caminoEnPalabras, with the topic still a link (deviation 12). */
function CaminoDeConexion({ tema }: { tema: { id: string; nombre: string } }) {
  return (
    <p className="text-meta text-apagado">
      <span aria-hidden="true">{T.tuFrase} → </span>
      <span className="sr-only">{T.caminoAntes}</span>
      <Link href={hrefDeTema(tema.id)} className={ENLACE}>
        {tema.nombre}
      </Link>
      <span className="sr-only">{T.caminoDespues}</span>
      <span aria-hidden="true"> → {T.estaIdea}</span>
    </p>
  )
}
