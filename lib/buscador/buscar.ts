import { randomUUID } from "node:crypto"
import type { SupabaseClient } from "@supabase/supabase-js"
import { z } from "zod"
import { leerInsigniasDeIdeas } from "@/lib/datos/afirmaciones"
import { listarAutores } from "@/lib/datos/biblioteca"
import { leerEstadoDeGuardado } from "@/lib/datos/colecciones"
import { leerCalibracion } from "@/lib/datos/huellas"
import { leerPausasAbiertas } from "@/lib/datos/pausas"
import { confirmarGasto, liberarGasto, reservarGastoGeneral } from "@/lib/datos/repositorio"
import type { Insignias } from "@/lib/dominio/biblioteca/etiquetas-de-afirmacion"
import {
  type Candidato,
  type CandidatoDeConexion,
  type ConexionElegida,
  conexionesNuevas,
  conReranker,
  costoDeBusqueda,
  type EnElRegistro,
  type EntradaDeBusqueda,
  loMasCercano,
  type MotivoDeModo,
  normalizarFrase,
  PARAMETROS_PROVISORIOS,
  type PasoDePerilla,
  Perilla,
  type PuntajeDeReranker,
  pareceNombre,
  tamanosDeBloques,
  VIAS,
  type Via,
} from "@/lib/dominio/buscador"
import type { ColeccionBreve, EstadoDeGuardado } from "@/lib/dominio/colecciones"
import { ESTIMADO_BUSQUEDA_USD } from "@/lib/dominio/estimados"
import type { ModeloDeHuellas } from "@/lib/dominio/parecido"
import { PausaDeProveedor, type ProveedorConPausa } from "@/lib/dominio/pausas"
import { abrirPausa } from "@/lib/pausas/abrir"
import type { Notificador } from "@/lib/proveedores/avisos"
import { costoReranker, costoVoyage, embeber, reordenar } from "@/lib/proveedores/voyage"
import type { Database } from "@/lib/supabase/database.types"

type Db = SupabaseClient<Database>

// A screen search waits less than a background job: past this, Coni gets words only (deviation 8).
const ESPERA_VOYAGE_MS = 8_000

export interface DepsBuscar {
  /** Coni's own client: the search and its log run under her row level security. */
  db: Db
  /** A `service_role` client, made on use: spend, cached phrases, the calibration and pauses. */
  servicio: () => Db
  /** Vercel's `VOYAGE_API_KEY`; undefined means words only («sin_llave»). */
  llaveVoyage: string | undefined
  avisos: () => Notificador
  ahora: () => string
}

export interface ResultadoDeBusqueda {
  afirmacionId: string
  texto: string
  materialId: string
  materialTitulo: string | null
  autorNombre: string | null
  temaId: string | null
  temaNombre: string | null
  oculta: boolean
  via: Via
  insignias: Insignias | null
  /** Only an idea with a confirmed author can go into a collection (change 1-C); null when it could not be read. */
  autorConfirmado: boolean | null
  /** The collections that already hold it. */
  guardadaEn: ColeccionBreve[]
}

/** A connection arrived by neither channel: it says the topic it came through instead (deviation 4). */
export interface ConexionDeBusqueda extends Omit<ResultadoDeBusqueda, "via"> {
  temaPuente: { id: string; nombre: string }
}

/** Spec «lib/buscador/buscar.ts»: words only has none; a failure is said like an empty block. */
export type EstadoDeConexiones = "listas" | "vacias" | "sin_significado" | "error"

export interface Busqueda {
  /** Null when the log could not be written: the results are shown all the same. */
  busquedaId: string | null
  resultados: ResultadoDeBusqueda[]
  conexiones: { estado: EstadoDeConexiones; resultados: ConexionDeBusqueda[] }
  /** The step this search ran with. */
  perilla: PasoDePerilla
  temas: { id: string; nombre: string }[]
  modo: "completo" | "solo_palabras"
  motivo: MotivoDeModo | null
  pareceNombre: boolean
}

// RETURNS TABLE columns come out of the generated types as non-null; the nullable ones are read as such here.
const FilaDeBuscarIdeas = z.object({
  afirmacion_id: z.string(),
  texto: z.string(),
  material_id: z.string(),
  material_titulo: z.string().nullable(),
  autor_nombre: z.string().nullable(),
  tema_id: z.string().nullable(),
  tema_nombre: z.string().nullable(),
  tipo: z.string(),
  evidencia: z.string(),
  oculta: z.boolean(),
  similitud: z.number().nullable(),
  via: z.enum(VIAS),
})

const FilaDeConexion = z.object({
  afirmacion_id: z.string(),
  texto: z.string(),
  material_id: z.string(),
  material_titulo: z.string().nullable(),
  autor_nombre: z.string().nullable(),
  tema_id: z.string().nullable(),
  tema_nombre: z.string().nullable(),
  tipo: z.string(),
  evidencia: z.string(),
  oculta: z.boolean(),
  tema_puente_id: z.string(),
  tema_puente_nombre: z.string(),
  salto1: z.number(),
  salto2: z.number(),
  pertinencia: z.number(),
  novedad: z.number(),
  otro_pilar: z.boolean(),
  otro_autor: z.boolean(),
  solida: z.boolean(),
})
type FilaDeConexion = z.infer<typeof FilaDeConexion>

type LecturaDeConexiones = { estado: "sin_significado" | "error" } | { estado: "leidas"; filas: FilaDeConexion[] }

type ConexionAnotada = ConexionElegida<CandidatoDeConexion & { fila: FilaDeConexion }>

type FilaParaMostrar = Pick<
  FilaDeConexion,
  "afirmacion_id" | "texto" | "material_id" | "material_titulo" | "autor_nombre" | "tema_id" | "tema_nombre" | "oculta"
>

interface Significado {
  /** The phrase's vector as pgvector text, or null in words-only mode. */
  vector: string | null
  motivo: MotivoDeModo | null
  /** What the search cost given the reranker's cost: zero in words-only mode. */
  costo: (costoRerankUsd: number) => number
  /** Confirms or releases the reservation; only the first call does anything, so every path can call it. */
  cerrar: (costoUsd: number) => Promise<void>
}

const soloPalabras = (motivo: MotivoDeModo): Significado => ({
  vector: null,
  motivo,
  costo: () => 0,
  cerrar: async () => undefined,
})

/** Changes 1-A and 1-B: the closest claims to `frase`, its new connections, and the topics named by its words. */
export async function buscarIdeas(deps: DepsBuscar, entrada: EntradaDeBusqueda): Promise<Busqueda> {
  const { frase } = entrada
  const [autores, pausas, perilla] = await Promise.all([
    listarAutores(deps.db),
    // Without a key no pause matters, so it is not read.
    deps.llaveVoyage ? leerPausasAbiertas(deps.db) : Promise.resolve<ProveedorConPausa[]>([]),
    leerPerilla(deps.db),
  ])
  const esNombre = pareceNombre(frase, autores)
  const significado = await buscarSignificado(deps, frase, esNombre, pausas.includes("voyage"))
  try {
    const [filas, temas, lectura] = await Promise.all([
      leerCandidatos(deps.db, entrada, significado.vector),
      temasPorPalabras(deps.db, frase),
      leerConexiones(deps.db, entrada, significado.vector),
    ])
    const candidatos = filas.map((fila, i) => ({
      afirmacionId: fila.afirmacion_id,
      via: fila.via,
      similitud: fila.similitud,
      puestoSinReranker: i + 1,
      fila,
    }))

    const reorden =
      significado.vector !== null && deps.llaveVoyage && candidatos.length > 0
        ? await reordenarOSeguir(
            deps.llaveVoyage,
            frase,
            candidatos.map((c) => c.fila.texto),
          )
        : null
    const costoUsd = significado.costo(reorden?.costoUsd ?? 0)
    const ordenados = conReranker(candidatos, reorden?.puntajes ?? null)
    // Deviation 13: «Lo más cercano» gives room only to connections that are shown. They are chosen against the
    // smaller block; with none, the block keeps its full size (a larger block only removes candidates).
    const achicado = loMasCercano(ordenados, tamanosDeBloques(perilla).cercanos)
    const elegidas =
      lectura.estado === "leidas"
        ? conexionesNuevas(
            lectura.filas.map(aCandidatoDeConexion),
            new Set(achicado.mostrados.map((m) => m.afirmacionId)),
            perilla,
          )
        : []
    const { mostrados, registro } = elegidas.length > 0 ? achicado : loMasCercano(ordenados)
    // One block per claim (deviation 3): a connection leaves the close log.
    const comoConexion = new Set(elegidas.map((e) => e.afirmacionId))

    const ids = [...mostrados, ...elegidas].map(({ fila }) => fila.afirmacion_id)
    const [insignias, , busquedaId, guardado] = await Promise.all([
      leerInsigniasDeIdeas(
        deps.db,
        [...mostrados, ...elegidas].map(({ fila }) => ({
          id: fila.afirmacion_id,
          tipo: fila.tipo,
          evidencia: fila.evidencia,
        })),
      ),
      significado.cerrar(costoUsd),
      anotarBusqueda(deps.db, {
        frase: esNombre ? null : frase,
        entrada,
        motivo: significado.motivo,
        conReranker: reorden !== null,
        costoUsd,
        perilla,
        registro: registro.filter((r) => !comoConexion.has(r.afirmacionId)),
        conexiones: elegidas,
      }),
      // Saving is a convenience: a failed read leaves the cards without the save instead of breaking the search.
      leerEstadoDeGuardado(deps.db, ids).catch((error: unknown) => {
        console.error("No pude leer el estado de guardado; las tarjetas salen sin guardar", error)
        return null
      }),
    ])

    return {
      busquedaId,
      resultados: mostrados.map(({ fila }) => ({ ...paraMostrar(fila, insignias, guardado), via: fila.via })),
      conexiones: {
        estado: lectura.estado === "leidas" ? (elegidas.length > 0 ? "listas" : "vacias") : lectura.estado,
        resultados: elegidas.map(({ fila, temaPuente }) => ({ ...paraMostrar(fila, insignias, guardado), temaPuente })),
      },
      perilla,
      temas,
      modo: significado.motivo === null ? "completo" : "solo_palabras",
      motivo: significado.motivo,
      pareceNombre: esNombre,
    }
  } finally {
    // Any failure above (the library, its rows, the badges) still settles what Voyage was paid; a no-op otherwise.
    await significado.cerrar(significado.costo(0))
  }
}

function paraMostrar(
  fila: FilaParaMostrar,
  insignias: Map<string, Insignias>,
  guardado: Map<string, EstadoDeGuardado> | null,
): Omit<ResultadoDeBusqueda, "via"> {
  // A failed read (null) says nothing about the author; a claim deleted between the search and a read that worked is
  // missing from the map, and it cannot be saved.
  const estado = guardado?.get(fila.afirmacion_id)
  return {
    afirmacionId: fila.afirmacion_id,
    texto: fila.texto,
    materialId: fila.material_id,
    materialTitulo: fila.material_titulo,
    autorNombre: fila.autor_nombre,
    temaId: fila.tema_id,
    temaNombre: fila.tema_nombre,
    oculta: fila.oculta,
    insignias: insignias.get(fila.afirmacion_id) ?? null,
    autorConfirmado: guardado === null ? null : (estado?.autorConfirmado ?? false),
    guardadaEn: estado?.guardadaEn ?? [],
  }
}

/** Decision 1: the slider lives in Coni's account. A failed read is logged and the search runs at the default step. */
export async function leerPerilla(db: Db): Promise<PasoDePerilla> {
  const { data, error } = await db.from("ajustes").select("perilla_del_buscador").maybeSingle()
  if (error || !data) {
    console.error("No pude leer la perilla del buscador; busco con la de siempre", error)
    return PARAMETROS_PROVISORIOS.perilla
  }
  const paso = Perilla.safeParse(Number(data.perilla_del_buscador))
  if (!paso.success) {
    console.error("La perilla del buscador no está en un paso; busco con la de siempre", paso.error)
    return PARAMETROS_PROVISORIOS.perilla
  }
  return paso.data
}

/** Saves Coni's slider; the database refuses anyone else and any value off the five steps. */
export async function cambiarPerilla(db: Db, valor: PasoDePerilla): Promise<void> {
  const { error } = await db.rpc("cambiar_perilla_del_buscador", { p_valor: valor })
  if (error) throw new Error(`No pude guardar la perilla del buscador: ${error.message}`, { cause: error })
}

/** Spec: words only has no connections; a failure is logged (never the phrase) and the search goes on without them. */
async function leerConexiones(db: Db, entrada: EntradaDeBusqueda, vector: string | null): Promise<LecturaDeConexiones> {
  if (vector === null) return { estado: "sin_significado" }
  const { data, error } = await db.rpc("conexiones_nuevas", {
    p_vector: vector,
    p_filtros: entrada.filtros,
    p_ver_ocultas: entrada.verOcultas,
    p_haz: PARAMETROS_PROVISORIOS.haz,
  })
  if (error) {
    console.error("No pude leer las conexiones nuevas; la búsqueda sigue sin ellas", error)
    return { estado: "error" }
  }
  const filas = z.array(FilaDeConexion).safeParse(data)
  if (!filas.success) {
    console.error("Las conexiones nuevas llegaron con otra forma; la búsqueda sigue sin ellas", filas.error)
    return { estado: "error" }
  }
  return { estado: "leidas", filas: filas.data }
}

function aCandidatoDeConexion(fila: FilaDeConexion): CandidatoDeConexion & { fila: FilaDeConexion } {
  return {
    afirmacionId: fila.afirmacion_id,
    temaPuente: { id: fila.tema_puente_id, nombre: fila.tema_puente_nombre },
    salto1: fila.salto1,
    salto2: fila.salto2,
    pertinencia: fila.pertinencia,
    novedad: fila.novedad,
    otroPilar: fila.otro_pilar,
    otroAutor: fila.otro_autor,
    solida: fila.solida,
    fila,
  }
}

async function leerCandidatos(
  db: Db,
  entrada: EntradaDeBusqueda,
  vector: string | null,
): Promise<z.infer<typeof FilaDeBuscarIdeas>[]> {
  const { data, error } = await db.rpc("buscar_ideas", {
    p_texto: entrada.frase,
    p_filtros: entrada.filtros,
    p_ver_ocultas: entrada.verOcultas,
    ...(vector === null ? {} : { p_vector: vector }),
  })
  if (error) throw new Error(`No pude buscar en la biblioteca: ${error.message}`, { cause: error })
  return z.array(FilaDeBuscarIdeas).parse(data)
}

/** Decision 3 and spec «Modes»: no key, an open pause or the month's limit mean words only, and say which. */
async function buscarSignificado(
  deps: DepsBuscar,
  frase: string,
  esNombre: boolean,
  voyageEnPausa: boolean,
): Promise<Significado> {
  const llave = deps.llaveVoyage
  if (!llave) return soloPalabras("sin_llave")
  if (voyageEnPausa) return soloPalabras("proveedor")
  const servicio = deps.servicio()
  const clave = `busqueda:${randomUUID()}`
  const [reserva, calibracion] = await Promise.allSettled([
    reservarGastoGeneral(servicio, {
      proveedor: "voyage",
      paso: "busqueda",
      estimadoUsd: ESTIMADO_BUSQUEDA_USD,
      clave,
      ahora: deps.ahora(),
    }),
    leerCalibracion(servicio),
  ])
  if (reserva.status === "rejected") {
    // Without a reservation nothing paid may be called; the words still answer. The phrase stays out of the log.
    console.error("La búsqueda no pudo reservar el gasto de Voyage; sigue solo por palabras", reserva.reason)
    return soloPalabras("proveedor")
  }
  if (reserva.value.limite) return soloPalabras("limite")
  try {
    if (calibracion.status === "rejected") throw calibracion.reason
    const { vector, costoUsd } = await vectorDeLaFrase(servicio, llave, frase, esNombre, calibracion.value.modelo)
    let cerrado = false
    return {
      vector,
      motivo: null,
      costo: (costoRerankUsd) => costoDeBusqueda(costoUsd, costoRerankUsd),
      cerrar: async (total) => {
        if (cerrado) return
        cerrado = true
        await cerrarGasto(servicio, clave, total)
      },
    }
  } catch (error) {
    console.error("La búsqueda no pudo pedirle el significado a Voyage; sigue solo por palabras", error)
    await sinFallar("No pude liberar la reserva de la búsqueda", () => liberarGasto(servicio, clave))
    // Deviation 6: a rejected key here may be only Vercel's, so it does not stop ingestion in Trigger.
    if (error instanceof PausaDeProveedor && error.motivo !== "llave") {
      await sinFallar("No pude abrir la pausa de Voyage desde la búsqueda", () =>
        abrirPausa({ db: servicio, avisos: deps.avisos() }, error),
      )
    }
    return soloPalabras("proveedor")
  }
}

/** The words-only fallback must not fail on its own bookkeeping: a failure is logged for WAV and the search goes on. */
async function sinFallar(contexto: string, paso: () => Promise<unknown>): Promise<void> {
  try {
    await paso()
  } catch (error) {
    console.error(contexto, error)
  }
}

async function vectorDeLaFrase(
  servicio: Db,
  llave: string,
  frase: string,
  esNombre: boolean,
  modelo: ModeloDeHuellas,
): Promise<{ vector: string; costoUsd: number }> {
  const normalizada = normalizarFrase(frase)
  if (!esNombre) {
    const { data, error } = await servicio.rpc("usar_termino", { p_texto: normalizada, p_modelo: modelo })
    if (error) console.error("No pude leer el vector guardado de la frase; la vuelvo a pedir", error)
    else if (data) return { vector: data, costoUsd: 0 }
  }
  const { vectores, tokens } = await embeber({
    clave: llave,
    textos: [frase],
    tipo: "query",
    modelo,
    esperaMs: ESPERA_VOYAGE_MS,
  })
  const [primero] = vectores
  if (!primero) throw new Error("Voyage no devolvió el vector de la frase.")
  const vector = JSON.stringify(primero)
  if (!esNombre) {
    const { error } = await servicio.rpc("anotar_termino", { p_texto: normalizada, p_vector: vector, p_modelo: modelo })
    if (error) console.error("No pude guardar el vector de la frase", error)
  }
  return { vector, costoUsd: costoVoyage(tokens, modelo) }
}

/** Spec: a reranker failure keeps the fused order; it never opens a pause. */
async function reordenarOSeguir(
  llave: string,
  frase: string,
  documentos: string[],
): Promise<{ puntajes: PuntajeDeReranker[]; costoUsd: number } | null> {
  try {
    const { puntajes, tokens } = await reordenar({
      clave: llave,
      consulta: frase,
      documentos,
      esperaMs: ESPERA_VOYAGE_MS,
    })
    return { puntajes, costoUsd: costoReranker(tokens) }
  } catch (error) {
    console.error("El reranker de Voyage falló; queda el orden de la fusión", error)
    return null
  }
}

/** A cost of zero (a cached phrase and no rerank) releases the reservation instead of confirming it. */
async function cerrarGasto(servicio: Db, clave: string, costoUsd: number): Promise<void> {
  try {
    if (costoUsd > 0) await confirmarGasto(servicio, clave, costoUsd)
    else await liberarGasto(servicio, clave)
  } catch (error) {
    // The search already happened: an open reservation is swept by the nightly `gastos` step.
    console.error(`No pude cerrar el gasto ${clave} de la búsqueda`, error)
  }
}

async function temasPorPalabras(db: Db, frase: string): Promise<{ id: string; nombre: string }[]> {
  const { data, error } = await db.rpc("temas_por_palabras", { p_texto: frase })
  if (error) {
    // The topics are a side line: without them the claims are still worth showing.
    console.error("No pude leer los temas de la búsqueda", error)
    return []
  }
  return data.map(({ id, nombre }) => ({ id, nombre }))
}

/** Spec «Search log»: a failure here is logged and never hides the results. */
async function anotarBusqueda(
  db: Db,
  datos: {
    frase: string | null
    entrada: EntradaDeBusqueda
    motivo: MotivoDeModo | null
    conReranker: boolean
    costoUsd: number
    perilla: PasoDePerilla
    registro: readonly EnElRegistro<Candidato>[]
    conexiones: readonly ConexionAnotada[]
  },
): Promise<string | null> {
  const { data, error } = await db
    .from("busquedas")
    .insert({
      frase: datos.frase,
      filtros: datos.entrada.filtros,
      ver_ocultas: datos.entrada.verOcultas,
      modo: datos.motivo === null ? "completo" : "solo_palabras",
      motivo_modo: datos.motivo,
      con_reranker: datos.conReranker,
      costo_usd: datos.costoUsd,
      perilla: datos.perilla,
      origen: datos.entrada.origen,
    })
    .select("id")
    .single()
  if (error) {
    console.error("No pude anotar la búsqueda", error)
    return null
  }
  const filas = [
    ...datos.registro.map((r) => ({
      busqueda_id: data.id,
      afirmacion_id: r.afirmacionId,
      bloque: "cercano",
      puesto: r.puesto,
      puesto_sin_reranker: r.puestoSinReranker,
      via: r.via,
      similitud: r.similitud,
      puntaje_reranker: r.puntajeReranker,
      bajo_umbral: r.bajoUmbral,
    })),
    ...datos.conexiones.map((c) => ({
      busqueda_id: data.id,
      afirmacion_id: c.afirmacionId,
      bloque: "conexion",
      puesto: c.puesto,
      similitud: c.pertinencia,
      camino: {
        tema_puente_id: c.temaPuente.id,
        tema_puente_nombre: c.temaPuente.nombre,
        salto1: c.salto1,
        salto2: c.salto2,
        novedad: c.novedad,
      },
    })),
  ]
  if (filas.length === 0) return data.id
  // A bulk insert sends the union of the rows' keys: without this, a key one block lacks goes in as null
  // (bajo_umbral is not null) instead of taking the column's default.
  const { error: errorDeResultados } = await db.from("busqueda_resultados").insert(filas, { defaultToNull: false })
  if (errorDeResultados) {
    console.error("No pude anotar los resultados de la búsqueda", errorDeResultados)
    return null
  }
  return data.id
}

/** Records that Coni opened one result of a search. The composite key refuses a claim that was not a result. */
export async function anotarApertura(db: Db, apertura: { busquedaId: string; afirmacionId: string }): Promise<void> {
  const { error } = await db
    .from("busqueda_eventos")
    .insert({ busqueda_id: apertura.busquedaId, afirmacion_id: apertura.afirmacionId, tipo: "abierto" })
  if (error) throw new Error(`No pude anotar que abriste un resultado: ${error.message}`, { cause: error })
}
