import { randomUUID } from "node:crypto"
import type { SupabaseClient } from "@supabase/supabase-js"
import { z } from "zod"
import { leerInsigniasDeIdeas } from "@/lib/datos/afirmaciones"
import { listarAutores } from "@/lib/datos/biblioteca"
import { leerCalibracion } from "@/lib/datos/huellas"
import { leerPausasAbiertas } from "@/lib/datos/pausas"
import { confirmarGasto, liberarGasto, reservarGastoGeneral } from "@/lib/datos/repositorio"
import type { Insignias } from "@/lib/dominio/biblioteca/etiquetas-de-afirmacion"
import {
  type Candidato,
  conReranker,
  costoDeBusqueda,
  type EnElRegistro,
  type EntradaDeBusqueda,
  loMasCercano,
  type MotivoDeModo,
  normalizarFrase,
  type PuntajeDeReranker,
  pareceNombre,
  VIAS,
  type Via,
} from "@/lib/dominio/buscador"
import { ESTIMADO_BUSQUEDA_USD } from "@/lib/dominio/estimados"
import { PausaDeProveedor } from "@/lib/dominio/pausas"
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
}

export interface Busqueda {
  /** Null when the log could not be written: the results are shown all the same. */
  busquedaId: string | null
  resultados: ResultadoDeBusqueda[]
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

interface Significado {
  /** The phrase's vector as pgvector text, or null in words-only mode. */
  vector: string | null
  motivo: MotivoDeModo | null
  /** Confirms or releases the reservation once the reranker is done; answers what was charged. */
  cerrar: (costoRerankUsd: number) => Promise<number>
}

const soloPalabras = (motivo: MotivoDeModo): Significado => ({ vector: null, motivo, cerrar: async () => 0 })

/** Change 1-A: the 20 closest claims to `frase`, by meaning and by words, and the topics named by its words. */
export async function buscarIdeas(deps: DepsBuscar, entrada: EntradaDeBusqueda): Promise<Busqueda> {
  const { frase, filtros, verOcultas } = entrada
  const esNombre = pareceNombre(frase, await listarAutores(deps.db))
  const significado = await buscarSignificado(deps, frase, esNombre)

  const { data, error } = await deps.db.rpc("buscar_ideas", {
    p_texto: frase,
    p_filtros: filtros,
    p_ver_ocultas: verOcultas,
    ...(significado.vector === null ? {} : { p_vector: significado.vector }),
  })
  if (error) {
    // Voyage may already have been paid for the phrase: settle it now instead of leaving the reservation open.
    await significado.cerrar(0)
    throw new Error(`No pude buscar en la biblioteca: ${error.message}`, { cause: error })
  }
  const filas = z.array(FilaDeBuscarIdeas).parse(data)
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
  const costoUsd = await significado.cerrar(reorden?.costoUsd ?? 0)
  const { mostrados, registro } = loMasCercano(conReranker(candidatos, reorden?.puntajes ?? null))

  const [insignias, temas, busquedaId] = await Promise.all([
    leerInsigniasDeIdeas(
      deps.db,
      mostrados.map(({ fila }) => ({ id: fila.afirmacion_id, tipo: fila.tipo, evidencia: fila.evidencia })),
    ),
    temasPorPalabras(deps.db, frase),
    anotarBusqueda(deps.db, {
      frase: esNombre ? null : frase,
      entrada,
      motivo: significado.motivo,
      conReranker: reorden !== null,
      costoUsd,
      registro,
    }),
  ])

  return {
    busquedaId,
    resultados: mostrados.map(({ fila }) => ({
      afirmacionId: fila.afirmacion_id,
      texto: fila.texto,
      materialId: fila.material_id,
      materialTitulo: fila.material_titulo,
      autorNombre: fila.autor_nombre,
      temaId: fila.tema_id,
      temaNombre: fila.tema_nombre,
      oculta: fila.oculta,
      via: fila.via,
      insignias: insignias.get(fila.afirmacion_id) ?? null,
    })),
    temas,
    modo: significado.motivo === null ? "completo" : "solo_palabras",
    motivo: significado.motivo,
    pareceNombre: esNombre,
  }
}

/** Decision 3 and spec «Modes»: no key, an open pause or the month's limit mean words only, and say which. */
async function buscarSignificado(deps: DepsBuscar, frase: string, esNombre: boolean): Promise<Significado> {
  const llave = deps.llaveVoyage
  if (!llave) return soloPalabras("sin_llave")
  if ((await leerPausasAbiertas(deps.db)).includes("voyage")) return soloPalabras("proveedor")
  const servicio = deps.servicio()
  const clave = `busqueda:${randomUUID()}`
  const reserva = await reservarGastoGeneral(servicio, {
    proveedor: "voyage",
    paso: "busqueda",
    estimadoUsd: ESTIMADO_BUSQUEDA_USD,
    clave,
    ahora: deps.ahora(),
  })
  if (reserva.limite) return soloPalabras("limite")
  try {
    const { vector, costoUsd } = await vectorDeLaFrase(servicio, llave, frase, esNombre)
    return {
      vector,
      motivo: null,
      cerrar: (costoRerankUsd) => cerrarGasto(servicio, clave, costoDeBusqueda(costoUsd, costoRerankUsd)),
    }
  } catch (error) {
    console.error("La búsqueda no pudo pedirle el significado a Voyage; sigue solo por palabras", error)
    await liberarGasto(servicio, clave)
    // Deviation 6: a rejected key here may be only Vercel's, so it does not stop ingestion in Trigger.
    if (error instanceof PausaDeProveedor && error.motivo !== "llave") {
      await abrirPausa({ db: servicio, avisos: deps.avisos() }, error)
    }
    return soloPalabras("proveedor")
  }
}

async function vectorDeLaFrase(
  servicio: Db,
  llave: string,
  frase: string,
  esNombre: boolean,
): Promise<{ vector: string; costoUsd: number }> {
  const { modelo } = await leerCalibracion(servicio)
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
async function cerrarGasto(servicio: Db, clave: string, costoUsd: number): Promise<number> {
  try {
    if (costoUsd > 0) await confirmarGasto(servicio, clave, costoUsd)
    else await liberarGasto(servicio, clave)
  } catch (error) {
    // The search already happened: an open reservation is swept by the nightly `gastos` step.
    console.error(`No pude cerrar el gasto ${clave} de la búsqueda`, error)
  }
  return costoUsd
}

async function temasPorPalabras(db: Db, frase: string): Promise<{ id: string; nombre: string }[]> {
  const { data, error } = await db.rpc("temas_por_palabras", { p_texto: frase })
  if (error) throw new Error(`No pude leer los temas de la búsqueda: ${error.message}`, { cause: error })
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
    registro: readonly EnElRegistro<Candidato>[]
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
    })
    .select("id")
    .single()
  if (error) {
    console.error("No pude anotar la búsqueda", error)
    return null
  }
  if (datos.registro.length === 0) return data.id
  const { error: errorDeResultados } = await db.from("busqueda_resultados").insert(
    datos.registro.map((r) => ({
      busqueda_id: data.id,
      afirmacion_id: r.afirmacionId,
      puesto: r.puesto,
      puesto_sin_reranker: r.puestoSinReranker,
      via: r.via,
      similitud: r.similitud,
      puntaje_reranker: r.puntajeReranker,
      bajo_umbral: r.bajoUmbral,
    })),
  )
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
