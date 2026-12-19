import type { SupabaseClient } from "@supabase/supabase-js"
import { z } from "zod"
import { type InteresDeTema, valorDeInteres } from "@/lib/dominio/interes"
import { type AdivinanzasDeTema, FACTOR_ADIVINADO } from "@/lib/dominio/interes-adivinado"
import type { PesosDeTema } from "@/lib/dominio/interes-con-peso"
import type { CatalogoDePilares } from "@/lib/dominio/pilares"
import { type ComunCrudo, type ComunPresentado, ESQUEMA_COMUN, presentarComun } from "@/lib/dominio/taller/comun"
import { lineaDeRechazadas, type NivelDeEvidencia } from "@/lib/dominio/taller/opciones"
import {
  aprendizajeParaOrdenar,
  type CombinacionRegistrada,
  ESTADOS_DE_IDEA,
  type IdeaDelMotor,
  type OpcionRegistrada,
  ordenarOpciones,
} from "@/lib/dominio/taller/perfil"
import { ESTADOS_DE_RONDA, type EstadoDeRonda, rondaEnCurso, rondaReintentable } from "@/lib/dominio/taller/rondas"
import {
  ENFOQUES,
  ENTRADAS_DEL_TALLER,
  type Enfoque,
  FORMATOS_DEL_TALLER,
  type FormatoDelTaller,
  MOTIVOS_DE_DESCARTE,
  type MotivoDeDescarte,
  type OrigenDelTaller,
  REDES_DEL_TALLER,
  type RedDelTaller,
} from "@/lib/dominio/taller/seleccion"
import type { ParPosible, Sugerencia, TemaParaSugerir } from "@/lib/dominio/taller/sugerencias"
import type { Database } from "@/lib/supabase/database.types"
import { leerInteres } from "./interes"
import { leerAdivinanzas } from "./interes-adivinado"
import { leerPesos } from "./interes-con-peso"
import { leerPorRangos, leerTodas } from "./paginas"

type Db = SupabaseClient<Database>

const fallo = (mensaje: string, error: { message: string }) =>
  new Error(`${mensaje}: ${error.message}`, { cause: error })

const NIVELES: readonly NivelDeEvidencia[] = ["alto", "medio", "debil"]
const REACCIONES = ["guardada", "descartada"] as const

/** A text column the database already checks, read as its union; a value outside it means the schema moved. */
function deLista<T extends string>(lista: readonly T[], valor: string, columna: string): T {
  const encontrado = lista.find((opcion) => opcion === valor)
  if (encontrado === undefined) throw new Error(`Valor inesperado en ${columna}: ${valor}`)
  return encontrado
}

const deListaONulo = <T extends string>(lista: readonly T[], valor: string | null, columna: string): T | null =>
  valor === null ? null : deLista(lista, valor, columna)

export async function leerComun(db: Db, temas: readonly string[]): Promise<ComunPresentado> {
  const { data, error } = await db.rpc("taller_comun", { p_temas: [...temas] })
  if (error) throw fallo("No pude leer qué comparten los temas", error)
  return presentarComun(ESQUEMA_COMUN.parse(data))
}

export interface TemaParaElegir {
  id: string
  nombre: string
}

const TEMAS_POR_PAGINA = 40

/** Her live topics (merged ones resolve elsewhere), by name; the search is a plain «contains». */
export async function listarTemasParaElegir(db: Db, busqueda: string): Promise<TemaParaElegir[]> {
  let consulta = db.from("temas").select("id, nombre").is("fusionado_en", null).order("nombre").limit(TEMAS_POR_PAGINA)
  const limpia = busqueda.trim().replace(/[%_\\]/g, (c) => `\\${c}`)
  if (limpia) consulta = consulta.ilike("nombre", `%${limpia}%`)
  const { data, error } = await consulta
  if (error) throw fallo("No pude leer los temas", error)
  return data
}

export interface OpcionDelTaller {
  id: string
  enfoque: Enfoque
  red: RedDelTaller
  formato: FormatoDelTaller
  pilar: string
  gancho: string
  desarrollo: string
  nivelEvidencia: NivelDeEvidencia
  advertencias: string[]
  reaccion: (typeof REACCIONES)[number] | null
  motivoDescarte: MotivoDeDescarte | null
  ideaId: string | null
  respaldo: { afirmacionId: string; autor: string; texto: string }[]
}

export interface RondaDelTaller {
  id: string
  numero: number
  estado: EstadoDeRonda
  motivoFallo: string | null
  reintentable: boolean
  opciones: OpcionDelTaller[]
  lineaDeRechazadas: string | null
}

export interface CombinacionDelTaller {
  id: string
  temas: { id: string; nombre: string }[]
  rondas: RondaDelTaller[]
  /** The last round is waiting or writing: the screen polls. */
  enCurso: boolean
  /** Where it started; «Sumar un tercer tema» carries it to the next combination. */
  origen: OrigenDelTaller
}

const SELECCION_DE_COMBINACION =
  "id, temas, entrada, idea_origen, rondas_taller(id, numero, estado, motivo_fallo, pedida_en, tomada_en, opciones_taller(id, orden, enfoque, red, formato, pilar, gancho, desarrollo, nivel_evidencia, advertencias, visible, motivo_rechazo, reaccion, motivo_descarte, idea_id, opcion_afirmaciones(afirmacion_id, afirmaciones(texto, autores(nombre)))))"

export async function leerCombinacion(db: Db, id: string, ahora: number): Promise<CombinacionDelTaller | null> {
  const { data, error } = await db.from("combinaciones").select(SELECCION_DE_COMBINACION).eq("id", id).maybeSingle()
  if (error) throw fallo("No pude leer la combinación", error)
  if (!data) return null
  const { data: temas, error: errorTemas } = await db.from("temas").select("id, nombre").in("id", data.temas)
  if (errorTemas) throw fallo("No pude leer los temas de la combinación", errorTemas)

  const rondas = data.rondas_taller
    .toSorted((a, b) => a.numero - b.numero)
    .map((ronda): RondaDelTaller => {
      const estado = deLista(ESTADOS_DE_RONDA, ronda.estado, "rondas_taller.estado")
      const opciones = ronda.opciones_taller.toSorted((a, b) => a.orden - b.orden)
      return {
        id: ronda.id,
        numero: ronda.numero,
        estado,
        motivoFallo: ronda.motivo_fallo,
        reintentable: rondaReintentable({ estado, pedidaEn: ronda.pedida_en, tomadaEn: ronda.tomada_en }, ahora),
        lineaDeRechazadas: lineaDeRechazadas(
          opciones.map((o) => ({ visible: o.visible, motivoRechazo: o.motivo_rechazo })),
        ),
        // A visible option is complete (check opciones_taller_visible_completa): red, formato, pilar and level.
        opciones: opciones.flatMap((o): OpcionDelTaller[] =>
          o.visible && o.red !== null && o.formato !== null && o.pilar !== null && o.nivel_evidencia !== null
            ? [
                {
                  id: o.id,
                  enfoque: deLista(ENFOQUES, o.enfoque, "opciones_taller.enfoque"),
                  red: deLista(REDES_DEL_TALLER, o.red, "opciones_taller.red"),
                  formato: deLista(FORMATOS_DEL_TALLER, o.formato, "opciones_taller.formato"),
                  pilar: o.pilar,
                  gancho: o.gancho,
                  desarrollo: o.desarrollo,
                  nivelEvidencia: deLista(NIVELES, o.nivel_evidencia, "opciones_taller.nivel_evidencia"),
                  advertencias: o.advertencias,
                  reaccion: deListaONulo(REACCIONES, o.reaccion, "opciones_taller.reaccion"),
                  motivoDescarte: deListaONulo(
                    MOTIVOS_DE_DESCARTE,
                    o.motivo_descarte,
                    "opciones_taller.motivo_descarte",
                  ),
                  ideaId: o.idea_id,
                  respaldo: o.opcion_afirmaciones.flatMap((oa) =>
                    oa.afirmaciones
                      ? [
                          {
                            afirmacionId: oa.afirmacion_id,
                            autor: oa.afirmaciones.autores?.nombre ?? "",
                            texto: oa.afirmaciones.texto,
                          },
                        ]
                      : [],
                  ),
                },
              ]
            : [],
        ),
      }
    })
  const ultima = rondas.at(-1)
  return {
    id: data.id,
    temas: data.temas.flatMap((temaId) => temas.filter((t) => t.id === temaId)),
    rondas,
    enCurso: ultima ? rondaEnCurso(ultima.estado) : false,
    origen: {
      // The table also takes the Taller's future doors (buscador, cerebro, sugerencia): they read as the Taller.
      entrada: ENTRADAS_DEL_TALLER.find((e) => e === data.entrada) ?? "taller",
      ideaOrigen: data.idea_origen,
    },
  }
}

/**
 * The combination with each round's options in the order she tends to keep, learned from her other combinations
 * (Claude's order while she has fewer than 5 reactions). Display only: `orden` is not touched. The history (every
 * combination) is read only when some round has options to order: a waiting round polls this screen.
 */
export async function leerCombinacionOrdenada(db: Db, id: string, ahora: number): Promise<CombinacionDelTaller | null> {
  const combinacion = await leerCombinacion(db, id, ahora)
  if (!combinacion?.rondas.some((ronda) => ronda.opciones.length > 0)) return combinacion
  const aprendizaje = aprendizajeParaOrdenar(await leerHistorialDelTaller(db), id)
  return {
    ...combinacion,
    rondas: combinacion.rondas.map((ronda) => ({ ...ronda, opciones: ordenarOpciones(ronda.opciones, aprendizaje) })),
  }
}

const PROPUESTAS = ["coni", "sugerencia"] as const
const FUERZAS = ["alta", "media", "baja"] as const
/**
 * `creada_en` as PostgREST sends a timestamptz. Validated because the balance reads it with `Date.parse`, and a value it
 * cannot parse would silently leave the combination out of the month.
 */
const Instante = z.iso.datetime({ offset: true })

/** Every Taller combination with its visible options and her reactions: what the profile learns from. */
export async function leerHistorialDelTaller(db: Db): Promise<CombinacionRegistrada[]> {
  const filas = await leerTodas("las combinaciones del taller", (despuesDe, limite) => {
    const consulta = db
      .from("combinaciones")
      .select(
        "id, temas, propuesta_por, creada_en, rondas_taller(opciones_taller(enfoque, visible, reaccion, motivo_descarte))",
      )
    return (despuesDe === null ? consulta : consulta.gt("id", despuesDe)).order("id").limit(limite)
  })
  return filas.map((c) => ({
    id: c.id,
    temas: c.temas,
    propuestaPor: deLista(PROPUESTAS, c.propuesta_por, "combinaciones.propuesta_por"),
    creadaEn: Instante.parse(c.creada_en),
    opciones: c.rondas_taller.flatMap((r) =>
      r.opciones_taller.flatMap((o): OpcionRegistrada[] =>
        o.visible
          ? [
              {
                enfoque: deLista(ENFOQUES, o.enfoque, "opciones_taller.enfoque"),
                reaccion: deListaONulo(REACCIONES, o.reaccion, "opciones_taller.reaccion"),
                motivo: deListaONulo(MOTIVOS_DE_DESCARTE, o.motivo_descarte, "opciones_taller.motivo_descarte"),
              },
            ]
          : [],
      ),
    ),
  }))
}

/** The weekly engine's ideas with their theory's topics (the engine informs pairs at half weight). */
export async function leerIdeasDelMotor(db: Db): Promise<IdeaDelMotor[]> {
  const filas = await leerTodas("las ideas del motor", (despuesDe, limite) => {
    const consulta = db.from("ideas").select("id, estado, fijada_en, teorias!inner(temas)").eq("origen", "motor")
    return (despuesDe === null ? consulta : consulta.gt("id", despuesDe)).order("id").limit(limite)
  })
  return filas.map((f) => ({
    temas: f.teorias.temas,
    estado: deLista(ESTADOS_DE_IDEA, f.estado, "ideas.estado"),
    fijada: f.fijada_en !== null,
  }))
}

/**
 * Live topics with their pillars per network (layers and retired pillars out). Two flat reads instead of an embed:
 * `tema_pilares` points to `categorias` through a composite key, and its rows can pass max_rows. Interest (change 3a)
 * is a third read, the guesses (change 3b) a fourth and the weights (change 3c) a fifth; when any of them fails the
 * Taller still suggests without it (bare levels without weights) and the failure is logged.
 */
export async function leerTemasParaSugerir(
  db: Db,
  catalogo: CatalogoDePilares,
  leer: (db: Db) => Promise<Map<string, InteresDeTema>> = leerInteres,
  adivinar: (db: Db) => Promise<Map<string, AdivinanzasDeTema>> = leerAdivinanzas,
  pesar: (db: Db) => Promise<Map<string, PesosDeTema>> = leerPesos,
): Promise<Map<string, TemaParaSugerir>> {
  const [temas, filas, interes, adivinanzas, pesos] = await Promise.all([
    leerTodas("los temas para sugerir", (despuesDe, limite) => {
      const consulta = db.from("temas").select("id, nombre").is("fusionado_en", null)
      return (despuesDe === null ? consulta : consulta.gt("id", despuesDe)).order("id").limit(limite)
    }),
    leerPorRangos("los pilares de los temas", (desde, hasta) =>
      db
        .from("tema_pilares")
        .select("tema_id, pilar_id, red, fuerza")
        .eq("es_capa", false)
        .order("tema_id")
        .order("pilar_id")
        .range(desde, hasta),
    ),
    leer(db).catch((error: unknown) => {
      console.error("No pude leer el interés de los temas: sugiero sin él", error)
      return new Map<string, InteresDeTema>()
    }),
    adivinar(db).catch((error: unknown) => {
      console.error("No pude leer las adivinanzas de interés para el Taller; sigo sin ellas", error)
      return null
    }),
    pesar(db).catch((error: unknown) => {
      console.error("No pude leer el peso del interés para el Taller; sigo sin él", error)
      return null
    }),
  ])
  const pilares = new Map(catalogo.map((p) => [p.id, p]))
  const porTema = new Map<string, ComunCrudo["pilares"]>()
  for (const fila of filas) {
    const pilar = pilares.get(fila.pilar_id)
    if (!pilar?.activa) continue
    porTema.set(fila.tema_id, [
      ...(porTema.get(fila.tema_id) ?? []),
      {
        temaId: fila.tema_id,
        slug: pilar.slug,
        nombre: pilar.nombre,
        red: deLista(REDES_DEL_TALLER, fila.red, "tema_pilares.red"),
        fuerza: deListaONulo(FUERZAS, fila.fuerza, "tema_pilares.fuerza"),
      },
    ])
  }
  const valor = (temaId: string, red: RedDelTaller): number | null => {
    const calificacion = interes.get(temaId)?.[red]
    if (calificacion) return pesos?.get(temaId)?.[red]?.valor ?? valorDeInteres(calificacion.nivel)
    const adivinado = adivinanzas?.get(temaId)?.[red]?.nivel
    return adivinado ? valorDeInteres(adivinado) * FACTOR_ADIVINADO : null
  }
  const territorioNuevo = (temaId: string): boolean | null => {
    if (!adivinanzas) return null
    const porRed = adivinanzas.get(temaId)
    return REDES_DEL_TALLER.some((red) => porRed?.[red]?.territorioNuevo === true)
  }
  return new Map(
    temas.map((t) => [
      t.id,
      {
        nombre: t.nombre,
        pilares: porTema.get(t.id) ?? [],
        interes: { instagram: valor(t.id, "instagram"), linkedin: valor(t.id, "linkedin") },
        territorioNuevo: territorioNuevo(t.id),
      },
    ]),
  )
}

/** Each merged topic with the one that absorbed it (`fusionado_en`): the balance counts old combinations there. */
export async function leerFusiones(db: Db): Promise<Map<string, string>> {
  const filas = await leerTodas("los temas fusionados", (despuesDe, limite) => {
    const consulta = db.from("temas").select("id, fusionado_en").not("fusionado_en", "is", null)
    return (despuesDe === null ? consulta : consulta.gt("id", despuesDe)).order("id").limit(limite)
  })
  return new Map(filas.flatMap((f) => (f.fusionado_en === null ? [] : [[f.id, f.fusionado_en] as const])))
}

/**
 * Every pair of live topics with at least one author (`taller_pares`), page by page. 46 topics make 1035 pairs and
 * PostgREST caps an answer at max_rows (1000), so it pages like `lib/motor/datos.ts:83`: `.rpc(...)` then
 * `.order("a").order("b")` (a stable order over the function's table) and `.range(desde, hasta)`. Never one call.
 */
export async function leerPares(db: Db): Promise<ParPosible[]> {
  const filas = await leerPorRangos("los pares de temas", (desde, hasta) =>
    db.rpc("taller_pares", { p_minimo_autores: 1 }).order("a").order("b").range(desde, hasta),
  )
  return filas.map((f) => ({ a: f.a, b: f.b, puente: f.puente, autoresComunes: f.autores_comunes }))
}

/**
 * Pairs she answered «No me interesa», any week, one entry per discard: `sugerir` never offers them again and
 * `aprender` counts each one against its pair (`Historial.sugerenciasDescartadas`).
 */
export async function leerSugerenciasDescartadas(db: Db): Promise<[string, string][]> {
  const filas = await leerTodas("las sugerencias descartadas", (despuesDe, limite) => {
    const consulta = db.from("taller_sugerencias").select("id, temas").eq("estado", "descartada")
    return (despuesDe === null ? consulta : consulta.gt("id", despuesDe)).order("id").limit(limite)
  })
  return filas.flatMap((f): [string, string][] => {
    const [a, b] = f.temas
    return a && b ? [[a, b]] : []
  })
}

export interface TemaDeSugerencia {
  id: string
  nombre: string
}

export interface SugerenciaDelTaller {
  id: string
  /** In alphabetical order of their names. */
  temas: [TemaDeSugerencia, TemaDeSugerencia]
  razon: string
  exploracion: boolean
}

/**
 * The current week's suggestions: `hay` says whether the week was already computed (even if she discarded every one),
 * `nuevas` are the ones still open, by score (then id) with the exploration last. The week comes from `semana_del_taller()`, the
 * same clock `guardar_sugerencias` files them under.
 */
export async function leerSugerenciasDeLaSemana(db: Db): Promise<{ hay: boolean; nuevas: SugerenciaDelTaller[] }> {
  const { data: semana, error: errorSemana } = await db.rpc("semana_del_taller")
  if (errorSemana) throw fallo("No pude saber qué semana es", errorSemana)
  const { data, error } = await db
    .from("taller_sugerencias")
    .select("id, temas, razon, exploracion, estado, puntaje")
    .eq("semana", semana)
    // A tie in score keeps this order (`toSorted` is stable), so the same week always shows the same way.
    .order("id")
    // The panel reads the week, stores it and reads it again in one render. Next memoizes identical GETs within a
    // render, so the second read would answer the first one's empty list; a fetch with its own signal is never deduped.
    .abortSignal(new AbortController().signal)
  if (error) throw fallo("No pude leer las sugerencias de la semana", error)
  const abiertas = data.filter((s) => s.estado === "nueva")
  const ids = [...new Set(abiertas.flatMap((s) => s.temas))]
  // A merged topic has no name here, so its suggestion drops instead of offering a topic she no longer has.
  const { data: temas, error: errorTemas } =
    ids.length === 0
      ? { data: [], error: null }
      : await db.from("temas").select("id, nombre").in("id", ids).is("fusionado_en", null)
  if (errorTemas) throw fallo("No pude leer los temas de las sugerencias", errorTemas)
  const nombres = new Map(temas.map((t) => [t.id, t.nombre]))
  return {
    hay: data.length > 0,
    nuevas: abiertas
      .toSorted((a, b) => Number(a.exploracion) - Number(b.exploracion) || b.puntaje - a.puntaje)
      .flatMap((s): SugerenciaDelTaller[] => {
        const [a, b] = s.temas
          .flatMap((id) => {
            const nombre = nombres.get(id)
            return nombre === undefined ? [] : [{ id, nombre }]
          })
          .toSorted((x, y) => x.nombre.localeCompare(y.nombre, "es"))
        return a && b ? [{ id: s.id, temas: [a, b], razon: s.razon, exploracion: s.exploracion }] : []
      }),
  }
}

/** Files them under the current week (`semana_del_taller()`), chosen by the database, never by the caller. */
export async function guardarSugerencias(db: Db, sugerencias: readonly Sugerencia[]): Promise<void> {
  const { error } = await db.rpc("guardar_sugerencias", {
    p_sugerencias: sugerencias.map((s) => ({
      temas: [...s.temas],
      razon: s.razon,
      exploracion: s.exploracion,
      origen: s.origen,
      puntaje: s.puntaje,
    })),
  })
  if (error) throw fallo("No pude guardar las sugerencias de la semana", error)
}

/** The suggestion a Taller address carries, while it is still open. */
export async function leerSugerenciaNueva(db: Db, id: string): Promise<{ id: string; temas: string[] } | null> {
  const { data, error } = await db
    .from("taller_sugerencias")
    .select("id, temas")
    .eq("id", id)
    .eq("estado", "nueva")
    .maybeSingle()
  if (error) throw fallo("No pude leer la sugerencia", error)
  return data
}
