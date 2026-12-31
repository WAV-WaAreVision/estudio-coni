"use client"

import { FolderOpen } from "@phosphor-icons/react"
import { useRouter } from "next/navigation"
import { useEffect, useId, useMemo, useRef, useState } from "react"
import { Boton } from "@/components/ui/boton"
import { Casilla } from "@/components/ui/casilla"
import { Eleccion } from "@/components/ui/filas"
import { ICONO } from "@/components/ui/icono"
import { LineaDeBloqueo } from "@/components/ui/linea-de-bloqueo"
import { LineaDeError } from "@/components/ui/linea-de-error"
import { Volver } from "@/components/ui/volver"
import { ERROR_GENERICO, ERROR_SESION_VENCIDA } from "@/lib/acciones/resultado"
import type { AutorDeLista } from "@/lib/dominio/biblioteca/autores"
import type { FuenteDeLista } from "@/lib/dominio/biblioteca/fuentes"
import { AYUDA_DE_ROL, ETIQUETA_DE_ROL, ROLES, type Rol } from "@/lib/dominio/biblioteca/modelo"
import { PALABRAS } from "@/lib/dominio/biblioteca/palabras"
import { rutaDeCarpeta } from "@/lib/dominio/lotes/estado"
import { estimarLote, type Tarifas } from "@/lib/dominio/material-de-lote/estimar"
import { DEJA_ABIERTA, SALIR_MIENTRAS_SUBE } from "@/lib/dominio/material-de-lote/palabras"
import {
  type Decisiones,
  type MaterialListo,
  medidaDe,
  proponer,
  type Respuestas,
} from "@/lib/dominio/material-de-lote/propuesta"
import { duracionDe } from "@/lib/navegador/duracion"
import { abrirHuellas } from "@/lib/navegador/huella"
import { leerDocumento } from "@/lib/navegador/leer-documento"
import { type ArchivoRevisado, revisarCarpeta } from "@/lib/navegador/revisar-carpeta"
import { avisarAlCerrar, preguntarAlSalir } from "@/lib/navegador/salir-de-la-pantalla"
import { faltaSubir, type MarcaDeSubida, type PorSubir, subirLote } from "@/lib/navegador/subir-lote"
import { cn } from "@/lib/utils"
import {
  buscarRepetidosAccion,
  confirmarMaterialAccion,
  crearAutorAccion,
  crearFuenteAccion,
  crearLoteAccion,
  crearMaterialAccion,
  descartarMaterialAccion,
} from "../../acciones"
import { cerrarSubidaAccion } from "../../carpetas/acciones"
import { SelectorDeAutor } from "../../selector-de-autor"
import { SelectorDeFuente } from "../../selector-de-fuente"
import { subirArchivos } from "../subida-cliente"
import {
  anuncioDeRevisada,
  anuncioDeRevision,
  anuncioDeSubida,
  anuncioDeSubidaTerminada,
  cuantosMateriales,
} from "./anuncios"
import { CambiarMarcados } from "./cambiar-marcados"
import { CostoDelLote } from "./costo-del-lote"
import { GruposDeRevision } from "./grupos-de-revision"
import { ListaDeListos } from "./lista-de-listos"

interface Propiedades {
  autores: AutorDeLista[]
  fuentes: FuenteDeLista[]
  pausa: string | null
  tarifas: Tarifas
  /** What is left of this month's limit. */
  quedaUsd: number
}

type Material = MaterialListo<ArchivoRevisado>
/** A material without the photos that an earlier try found in her Biblioteca, and which they were. */
type PorEnviar = Material & { yaEstaban: readonly string[] }

const FALTAN_RESPUESTAS = "Elige el autor y quién es para ti antes de subir."
const FALTA_LA_DECLARACION = "Marca que el material no contiene datos de pacientes."

function porSubir(material: PorEnviar, loteId: string): PorSubir {
  return {
    id: material.id,
    varios: material.archivos.length > 1,
    crear: async () => {
      const creado = await crearMaterialAccion({
        tipo: material.tipo,
        titulo: material.titulo,
        autorId: material.autorId,
        fuenteId: material.fuenteId,
        rol: material.rol,
        declaracion: true,
        loteId,
        subirIgual: material.subirIgual,
        avisoRevisado: material.avisoRevisado,
        leerPantalla: material.leerPantalla,
        archivos: material.archivos.map(({ archivo, huella }) => ({
          nombre: archivo.name,
          tamano: archivo.size,
          huella,
        })),
      })
      if (!creado.ok) return creado
      if (creado.estado === "repetido") {
        const previas = new Set(creado.repetidos.map(({ huella }) => huella))
        const estaban = material.archivos.flatMap(({ huella }) => (huella && previas.has(huella) ? [huella] : []))
        const enParte = estaban.length > 0 && estaban.length < material.archivos.length
        return {
          ok: true,
          materialId: null,
          yaEstaban: enParte ? [...material.yaEstaban, ...estaban] : undefined,
          enviar: async () => {},
        }
      }
      const archivos = material.archivos.map(({ archivo }) => archivo)
      return {
        ok: true,
        materialId: creado.materialId,
        enviar: () => subirArchivos({ subidas: creado.subidas, archivos }),
      }
    },
  }
}

/** What the next try sends of it: without the photos that turned out to be there. */
function loQueFalta(material: Material, yaEstaban: readonly string[] = []): PorEnviar {
  const estaban = new Set<string | null>(yaEstaban)
  return { ...material, archivos: material.archivos.filter(({ huella }) => !estaban.has(huella)), yaEstaban }
}

const SIN_RESPONDER: Respuestas = { autorId: "", fuenteId: null, rol: "referente", leerPantalla: false }
const SIN_DECIDIR: Decisiones = { subirIgual: new Set(), noEsPaciente: new Set(), cambios: new Map() }

/** From here the folder can end. If this does not arrive, the maintenance closes it later: nothing for her to do. */
async function cerrar(loteId: string, sinSubir: number): Promise<void> {
  try {
    const cierre = await cerrarSubidaAccion({ loteId, sinSubir })
    if (!cierre.ok) console.error(`No cerré la subida de la carpeta: ${cierre.error}`)
  } catch (falla) {
    console.error("No cerré la subida de la carpeta", falla)
  }
}

/** The folder on the screen; `hoy` is when its review ended, so the server never writes a date of it. */
interface Revision {
  archivos: ArchivoRevisado[]
  hoy: Date
}

export function SubirCarpeta({ autores: deLaPagina, fuentes, pausa, tarifas, quedaUsd }: Propiedades) {
  const router = useRouter()
  const id = useId()
  const entrada = useRef<HTMLInputElement>(null)
  const tituloDeListos = useRef<HTMLHeadingElement>(null)
  const [autorId, setAutorId] = useState("")
  const [fuenteId, setFuenteId] = useState<string | null>(null)
  const [rol, setRol] = useState<Rol | "">("")
  const [declaracion, setDeclaracion] = useState(false)
  const [creados, setCreados] = useState<AutorDeLista[]>([])
  const [creadosAlCambiar, setCreadosAlCambiar] = useState(0)
  const [fuentesCreadas, setFuentesCreadas] = useState<FuenteDeLista[]>([])
  const [revisada, setRevisada] = useState<Revision | null>(null)
  const [avance, setAvance] = useState<{ hechos: number; total: number } | null>(null)
  const [subirIgual, setSubirIgual] = useState<ReadonlySet<string>>(new Set())
  const [noEsPaciente, setNoEsPaciente] = useState<ReadonlySet<string>>(new Set())
  const [cambios, setCambios] = useState<ReadonlyMap<string, Partial<Respuestas>>>(new Map())
  const [marcas, setMarcas] = useState<ReadonlyMap<string, MarcaDeSubida>>(new Map())
  /** The photos of each group found in her Biblioteca: apart from its mark, which the next try replaces. */
  const [yaEstaban, setYaEstaban] = useState<ReadonlyMap<string, readonly string[]>>(new Map())
  /** The materials she ticked to change together. */
  const [marcados, setMarcados] = useState<ReadonlySet<string>>(new Set())
  const [subiendo, setSubiendo] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // The batch survives a retry: what failed goes again in the same one.
  const lote = useRef<string | null>(null)
  const enCurso = useRef(false)
  // The review going on: another folder, or leaving the page, cancels it and closes its worker.
  const enRevision = useRef<{ cancelar: () => void } | null>(null)
  const montado = useRef(true)

  useEffect(() => {
    // React does not know the attribute; a browser without it opens the same button on several files.
    entrada.current?.setAttribute("webkitdirectory", "")
  }, [])

  useEffect(() => {
    montado.current = true
    return () => {
      montado.current = false
      enRevision.current?.cancelar()
    }
  }, [])

  useEffect(() => {
    if (subiendo) return preguntarAlSalir(SALIR_MIENTRAS_SUBE)
  }, [subiendo])

  const propuesta = useMemo(
    () =>
      proponer(
        revisada?.archivos ?? [],
        // Until she picks a role the cost is worked out as for most material.
        { autorId, fuenteId, rol: rol === "" ? "referente" : rol, leerPantalla: false },
        { subirIgual, noEsPaciente, cambios },
      ),
    [revisada, autorId, fuenteId, rol, subirIgual, noEsPaciente, cambios],
  )
  const faltan = useMemo(
    () =>
      propuesta.listos
        .filter(({ id: material }) => faltaSubir(marcas.get(material)))
        .map((material) => loQueFalta(material, yaEstaban.get(material.id))),
    [propuesta, marcas, yaEstaban],
  )
  const estimado = useMemo(() => estimarLote(tarifas, faltan.map(medidaDe)), [tarifas, faltan])
  const resumen = useMemo(
    () => (revisada ? anuncioDeRevisada(proponer(revisada.archivos, SIN_RESPONDER, SIN_DECIDIR)) : ""),
    [revisada],
  )
  const empezo = marcas.size > 0
  const soloFallidos = faltan.length > 0 && faltan.every(({ id: m }) => marcas.get(m)?.estado === "fallo")
  // What goes up was fixed when it started: an answer changed now would do nothing, and a retry must go as the first try.
  const cerradas = subiendo || empezo
  const elegidos = cerradas ? [] : propuesta.listos.filter((material) => marcados.has(material.id))
  const conRol = (material: string) => rol !== "" || cambios.get(material)?.rol !== undefined
  // The page's lists win; what she creates here is in every selector and in the rows at once.
  const autores = [...deLaPagina, ...creados.filter(({ id: autor }) => !deLaPagina.some((a) => a.id === autor))]
  const eventos = [...fuentes, ...fuentesCreadas.filter(({ id: f }) => !fuentes.some((fuente) => fuente.id === f))]

  function fallar(mensaje: string) {
    if (mensaje !== ERROR_SESION_VENCIDA) setError(mensaje)
    else if (montado.current) router.push("/ingreso")
  }

  const crearAutor: typeof crearAutorAccion = async (datos) => {
    const creado = await crearAutorAccion(datos)
    if (creado.ok)
      setCreados((previos) => [...previos.filter(({ id: autor }) => autor !== creado.autor.id), creado.autor])
    return creado
  }

  const crearFuente: typeof crearFuenteAccion = async (datos) => {
    const creada = await crearFuenteAccion(datos)
    if (creada.ok)
      setFuentesCreadas((previas) => [...previas.filter(({ id: f }) => f !== creada.fuente.id), creada.fuente])
    return creada
  }

  function cambiar(materiales: string[], cambio: Partial<Respuestas>) {
    setCambios((previos) => {
      const copia = new Map(previos)
      for (const material of materiales) copia.set(material, { ...copia.get(material), ...cambio })
      return copia
    })
  }

  /** The button she pressed goes away with its row or its panel: the focus goes to where the files went. */
  const volverALosListos = () => tituloDeListos.current?.focus({ preventScroll: true })

  async function revisar(elegidosPorElla: File[]) {
    if (elegidosPorElla.length === 0) return
    enRevision.current?.cancelar()
    const huellas = abrirHuellas()
    const control = new AbortController()
    const esta = {
      cancelar: () => {
        control.abort()
        huellas.cerrar()
      },
    }
    enRevision.current = esta
    setError(null)
    setRevisada(null)
    setMarcas(new Map())
    setYaEstaban(new Map())
    setMarcados(new Set())
    setSubirIgual(new Set())
    setNoEsPaciente(new Set())
    setCambios(new Map())
    // It was about the other folder.
    setDeclaracion(false)
    setAvance({ hechos: 0, total: elegidosPorElla.length })
    lote.current = null
    try {
      const resultado = await revisarCarpeta(elegidosPorElla, {
        huella: huellas.de,
        leer: leerDocumento,
        duracion: duracionDe,
        repetidos: (lista) => buscarRepetidosAccion({ huellas: lista }),
        alAvanzar: (hechos, total) => {
          if (!control.signal.aborted) setAvance({ hechos, total })
        },
        cancelada: control.signal,
      })
      if (control.signal.aborted) return
      if (resultado.ok) setRevisada({ archivos: resultado.archivos, hoy: new Date() })
      else fallar(resultado.error)
    } catch (falla) {
      // Cancelled by her: whoever cancelled it already closed the worker and shows something else.
      if (control.signal.aborted) return
      console.error("La revisión de la carpeta no terminó", falla)
      setError(ERROR_GENERICO)
    } finally {
      if (enRevision.current === esta) {
        enRevision.current = null
        if (!control.signal.aborted) {
          huellas.cerrar()
          setAvance(null)
        }
      }
    }
  }

  async function subir(materiales: PorEnviar[]) {
    if (enCurso.current) return
    const [primero] = materiales
    if (!primero || materiales.some((material) => material.autorId === "" || !conRol(material.id)))
      return setError(FALTAN_RESPUESTAS)
    if (!declaracion) return setError(FALTA_LA_DECLARACION)
    enCurso.current = true
    // Of the upload and not of the screen: if she goes to another one, it goes on, and closing the tab would cut it.
    const dejarDeAvisar = avisarAlCerrar()
    setSubiendo(true)
    setError(null)
    setMarcados(new Set())
    try {
      if (lote.current === null) {
        const creado = await crearLoteAccion({
          // She may have answered material by material and left the folder's own answers empty.
          autorId: autorId === "" ? primero.autorId : autorId,
          fuenteId,
          rol: rol === "" ? primero.rol : rol,
          declaracion: true,
          archivos: materiales.reduce((suma, material) => suma + material.archivos.length, 0),
          repetidos: propuesta.ya.length,
          estimado: { min: estimado.min, max: estimado.max, desglose: estimado.desglose },
        })
        if (!creado.ok) return fallar(creado.error)
        lote.current = creado.loteId
      }
      const loteId = lote.current
      const alFinal = new Map<string, MarcaDeSubida>()
      const { detenido } = await subirLote(
        materiales.map((material) => porSubir(material, loteId)),
        {
          confirmar: confirmarMaterialAccion,
          descartar: descartarMaterialAccion,
          alCambiar: (material, marca) => {
            alFinal.set(material, marca)
            setMarcas((previas) => new Map(previas).set(material, marca))
            if (marca.estado === "en_parte") setYaEstaban((previas) => new Map(previas).set(material, marca.yaEstaban))
          },
        },
      )
      await cerrar(loteId, materiales.filter(({ id: material }) => faltaSubir(alFinal.get(material))).length)
      if (detenido !== null) fallar(detenido)
    } catch (falla) {
      console.error("La subida de la carpeta no terminó", falla)
      setError(ERROR_GENERICO)
    } finally {
      dejarDeAvisar()
      enCurso.current = false
      setSubiendo(false)
    }
  }

  function anuncio(): string {
    const total = propuesta.listos.length
    const estados = propuesta.listos.map(({ id: material }) => marcas.get(material)?.estado ?? "espera")
    if (avance) return anuncioDeRevision(avance.hechos, avance.total)
    if (subiendo)
      return anuncioDeSubida(estados.filter((estado) => estado !== "espera" && estado !== "subiendo").length, total)
    if (empezo) {
      const fallidos = estados.filter((estado) => estado === "fallo").length
      return anuncioDeSubidaTerminada({ total, faltan: faltan.length, fallidos })
    }
    // Said once, as the review left it: from there the title of the list tells what her answers change.
    return error === null ? resumen : ""
  }

  const guardados = propuesta.listos.length - faltan.length
  const terminado = empezo && faltan.length === 0 && !subiendo
  // A folder whose files were all in her Biblioteca already has nothing to follow.
  const conCarpeta = propuesta.listos.some(({ id: material }) => {
    const estado = marcas.get(material)?.estado
    return estado === "listo" || estado === "sin_iniciar"
  })
  const verLaCarpeta = () => {
    if (lote.current !== null) router.push(rutaDeCarpeta(lote.current))
  }
  const paraCambiar = {
    marcados: elegidos,
    conRol,
    autores,
    fuentes: eventos,
    alCambiar: cambiar,
    alTerminar: () => {
      setMarcados(new Set())
      volverALosListos()
    },
    alCrearAutor: async (datos: Parameters<typeof crearAutorAccion>[0]) => {
      const creado = await crearAutor(datos)
      if (creado.ok) setCreadosAlCambiar((cuantos) => cuantos + 1)
      return creado
    },
    alCrearFuente: crearFuente,
  }

  return (
    <div className="grid w-full gap-6">
      <Volver href="/biblioteca/subir">Volver a Subir material</Volver>
      <h1 className="text-pantalla text-balance">Subir una carpeta</h1>
      <output aria-live="polite" className="sr-only">
        {anuncio()}
      </output>
      {/* As in «Subir material»: what goes up on the left, and on the right how it gets filed, what it costs and the
          button. On a computer only the answers scroll inside the panel: the declaration, the cost and the button stay. */}
      <div className="grid gap-6 md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] md:items-start md:gap-8 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] lg:gap-10">
        <section aria-label="Archivos de la carpeta" className="grid min-w-0 gap-6">
          <Boton
            variante="secundario"
            className="w-fit"
            deshabilitado={subiendo}
            icono={<FolderOpen aria-hidden="true" size={ICONO.medio} />}
            onClick={() => entrada.current?.click()}
          >
            {revisada === null && avance === null ? "Elegir carpeta" : "Elegir otra carpeta"}
          </Boton>
          <input
            ref={entrada}
            type="file"
            hidden
            multiple
            aria-label="Carpeta"
            onChange={(evento) => {
              void revisar(Array.from(evento.target.files ?? []))
              evento.target.value = ""
            }}
          />
          {avance ? (
            <p className="text-cuerpo text-tinta tabular-nums">
              {`Revisando ${avance.hechos} de ${avance.total} en tu dispositivo`}
            </p>
          ) : null}
          {revisada === null && avance === null ? (
            <div className="grid max-w-prose gap-2 text-cuerpo leading-prosa text-apagado">
              <p>Primero la reviso en tu dispositivo y te muestro qué entra, cuánto puede costar y qué queda fuera.</p>
              <p>Las imágenes de una misma subcarpeta quedan juntas, como un solo material.</p>
            </div>
          ) : null}
          {revisada !== null ? (
            <>
              <ListaDeListos
                materiales={propuesta.listos}
                autores={autores}
                conRol={conRol}
                marcas={marcas}
                bloqueada={cerradas}
                marcados={marcados}
                alMarcar={setMarcados}
                tituloRef={tituloDeListos}
              />
              <CambiarMarcados {...paraCambiar} className="rounded-panel bg-piedra-alta p-5 md:hidden" />
              <GruposDeRevision
                propuesta={propuesta}
                hoy={revisada.hoy}
                subiendo={subiendo}
                empezo={empezo}
                alSubirIgual={(ruta) => {
                  setSubirIgual((previas) => new Set(previas).add(ruta))
                  volverALosListos()
                }}
                alDescartarSenal={(rutas) => {
                  setNoEsPaciente((previas) => new Set([...previas, ...rutas]))
                  volverALosListos()
                }}
              />
            </>
          ) : null}
        </section>

        <div className="grid min-w-0 gap-6 md:sticky md:top-24 md:flex md:max-h-[calc(100dvh-7rem)] md:flex-col md:overflow-y-auto md:rounded-panel md:bg-piedra-alta md:p-5">
          {cerradas ? null : (
            // Another panel for the ticked files: it opens from its title, not where the folder's answers were scrolled to.
            <div
              key={elegidos.length > 0 ? "marcados" : "carpeta"}
              className="md:-mx-5 md:-mt-5 md:min-h-48 md:overflow-y-auto md:px-5 md:pt-5 md:pb-3"
            >
              <CambiarMarcados {...paraCambiar} className="hidden md:grid" />
              <div className={cn("grid gap-6", elegidos.length > 0 && "md:hidden")}>
                {/* Remounted when an author is created while changing some: it keeps its own list. */}
                <SelectorDeAutor
                  key={creadosAlCambiar}
                  autores={autores}
                  valor={autorId}
                  alElegir={setAutorId}
                  alCrear={crearAutor}
                />
                <fieldset className="grid gap-1.5">
                  <legend className="mb-1.5 text-cuerpo font-semibold">
                    ¿Es parte de un evento? <span className="font-normal text-apagado">(opcional)</span>
                  </legend>
                  <SelectorDeFuente fuentes={eventos} valor={fuenteId} alCambiar={setFuenteId} alCrear={crearFuente} />
                </fieldset>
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
                      alElegir={() => setRol(opcion)}
                    />
                  ))}
                </fieldset>
              </div>
            </div>
          )}
          <div className="grid gap-6 md:shrink-0 md:gap-4">
            {terminado ? null : (
              <>
                {cerradas ? (
                  <p className="text-cuerpo text-apagado">
                    La carpeta sube con las respuestas que diste.
                    {subiendo ? null : " Para cambiarlas, elige la carpeta de nuevo."}
                  </p>
                ) : (
                  <Casilla
                    etiqueta="Nada de esta carpeta contiene datos de pacientes"
                    marcada={declaracion}
                    alCambiar={setDeclaracion}
                  />
                )}
                {faltan.length > 0 && !subiendo ? <CostoDelLote estimado={estimado} quedaUsd={quedaUsd} /> : null}
              </>
            )}
            {error ? <LineaDeError>{error}</LineaDeError> : null}
            {pausa !== null ? <LineaDeBloqueo id={`${id}-pausa`}>{pausa}</LineaDeBloqueo> : null}
            {empezo ? (
              <p className="text-cuerpo tabular-nums">
                {`${guardados} de ${cuantosMateriales(propuesta.listos.length)} en tu Biblioteca.`}
              </p>
            ) : null}
            {subiendo ? <p className="text-meta text-apagado">{DEJA_ABIERTA}</p> : null}
            {terminado ? (
              conCarpeta ? (
                <Boton onClick={verLaCarpeta}>Ver cómo va</Boton>
              ) : (
                <Boton onClick={() => router.push("/biblioteca")}>Ver mi Biblioteca</Boton>
              )
            ) : (
              <Boton
                cargando={subiendo}
                deshabilitado={pausa !== null || avance !== null || faltan.length === 0}
                aria-describedby={pausa !== null ? `${id}-pausa` : undefined}
                onClick={() => void subir(faltan)}
              >
                {subiendo
                  ? "Subiendo"
                  : soloFallidos
                    ? "Reintentar los que fallaron"
                    : faltan.length === 0
                      ? "Subir"
                      : `Subir ${cuantosMateriales(faltan.length)}`}
              </Boton>
            )}
            {empezo && !subiendo && !terminado && conCarpeta ? (
              <Boton variante="callado" onClick={verLaCarpeta}>
                Ver cómo va lo que subió
              </Boton>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  )
}
