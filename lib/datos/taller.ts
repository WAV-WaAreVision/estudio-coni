import type { SupabaseClient } from "@supabase/supabase-js"
import { type ComunPresentado, ESQUEMA_COMUN, presentarComun } from "@/lib/dominio/taller/comun"
import { lineaDeRechazadas, type NivelDeEvidencia } from "@/lib/dominio/taller/opciones"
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
import type { Database } from "@/lib/supabase/database.types"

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
