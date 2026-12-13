import { z } from "zod"
import { huellaDe } from "@/lib/ingesta/afirmar"
import { MaterialNoProcesable } from "@/lib/ingesta/falla-material"
import { type Contexto, falloDeBase, LIMITE, type Limite, pagadoAntes, pagar } from "@/lib/ingesta/gasto-material"
import {
  aPartes,
  FALTANTE_MAXIMO,
  faltante,
  fueraDeVentana,
  type Hueco,
  huecos,
  type NombreEnPantalla,
  pistasDelVideo,
  type Segmento,
  unirHueco,
  unirVentanas,
  type Ventana,
  type VozConocida,
  ventanasDe,
  ventanasDeHueco,
  vocesConocidasDe,
} from "@/lib/ingesta/gemini-tramos"
import type { Parte, PistaDeHablante } from "@/lib/ingesta/partes"
import { exigirTiempo } from "@/lib/ingesta/presupuesto-de-corrida"
import {
  cobroDeFallaDeGemini,
  costoGemini,
  ESPERA_GEMINI_MS,
  estimarPedidoGemini,
  MODELO_GEMINI,
  MOTIVO_SIN_TRANSCRIPCION,
  transcribirVentana,
} from "@/lib/proveedores/gemini"

/** Bump when the request changes in a way that should not reuse stored windows. */
const VERSION_DEL_PEDIDO = "5c-2"

const SegmentoGuardado = z.object({
  inicio: z.number(),
  fin: z.number(),
  hablante: z.string(),
  nombre: z.string().nullable(),
  pista: z.string().nullable(),
  texto: z.string(),
})
const NombreGuardado = z.object({ nombre: z.string(), rol: z.string().nullable(), hablante: z.string().nullable() })
const TramoGuardado = z.object({
  huella: z.string(),
  segmentos: z.array(SegmentoGuardado),
  enPantalla: z.array(NombreGuardado).default([]),
})

type Leida = { limite: false; segmentos: Segmento[]; enPantalla: NombreEnPantalla[] }

interface Pedido {
  llave: string
  idVideo: string
}

const archivoDeTramo = (material: string, numero: number, intento: 1 | 2) =>
  `materiales/${material}/gemini/tramo-${String(numero).padStart(3, "0")}${intento === 2 ? "-2" : ""}.json`

/**
 * One window, paid once: a stored answer with the same fingerprint (video, window, model, request version, known
 * voices, attempt) is read back instead of paying again.
 */
async function intentoDeVentana(
  ctx: Contexto,
  pedido: Pedido,
  ventana: Ventana,
  voces: readonly VozConocida[],
  intento: 1 | 2,
): Promise<Limite | Leida> {
  const archivo = archivoDeTramo(ctx.material.id, ventana.numero, intento)
  const huella = huellaDe(
    pedido.idVideo,
    `${ventana.desde}-${ventana.hasta}`,
    MODELO_GEMINI,
    VERSION_DEL_PEDIDO,
    JSON.stringify(voces),
    String(intento),
  )
  const previo = await pagadoAntes(ctx, archivo, TramoGuardado)
  if (previo?.huella === huella) return { limite: false, segmentos: previo.segmentos, enPantalla: previo.enPantalla }
  // Only before paying: a window read back from the store takes no time.
  exigirTiempo(ctx, ESPERA_GEMINI_MS)
  // The price of the moment this window is paid: a long video may cross 2027-01-01 between two windows.
  const fecha = new Date(ctx.deps.ahora())
  const estimadoUsd = estimarPedidoGemini(ventana.hasta - ventana.desde, fecha)
  const pagado = await pagar(ctx, {
    archivo,
    proveedor: "google",
    paso: "transcripcion",
    estimadoUsd,
    llamar: async () => {
      const r = await transcribirVentana(
        { llave: pedido.llave },
        { idVideo: pedido.idVideo, ventana, vocesConocidas: voces },
      )
      return { datos: { huella, segmentos: r.segmentos, enPantalla: r.enPantalla }, realUsd: costoGemini(r.uso, fecha) }
    },
    cobroDeFalla: (error) => cobroDeFallaDeGemini(error, estimadoUsd, fecha),
  })
  return pagado.limite
    ? LIMITE
    : { limite: false, segmentos: pagado.datos.segmentos, enPantalla: pagado.datos.enPantalla }
}

/** A window whose times fall outside it is asked again once; a second miss fails the material. */
async function ventanaVerificada(
  ctx: Contexto,
  pedido: Pedido,
  ventana: Ventana,
  voces: readonly VozConocida[],
): Promise<Limite | Leida> {
  const primero = await intentoDeVentana(ctx, pedido, ventana, voces, 1)
  if (primero.limite || !fueraDeVentana(primero.segmentos, ventana)) return primero
  const segundo = await intentoDeVentana(ctx, pedido, ventana, voces, 2)
  if (segundo.limite) return segundo
  if (fueraDeVentana(segundo.segmentos, ventana)) throw new MaterialNoProcesable(MOTIVO_SIN_TRANSCRIPCION)
  return segundo
}

/** Windows in order; each one after the first gets the voices heard so far, so the labels stay the same. */
async function ventanasEnOrden(
  ctx: Contexto,
  pedido: Pedido,
  ventanas: readonly Ventana[],
  oidos: readonly Segmento[],
): Promise<
  Limite | { limite: false; porVentana: { ventana: Ventana; segmentos: Segmento[] }[]; enPantalla: NombreEnPantalla[] }
> {
  const porVentana: { ventana: Ventana; segmentos: Segmento[] }[] = []
  const enPantalla: NombreEnPantalla[] = []
  const conocidos = [...oidos]
  for (const ventana of ventanas) {
    const r = await ventanaVerificada(ctx, pedido, ventana, vocesConocidasDe(conocidos))
    if (r.limite) return LIMITE
    porVentana.push({ ventana, segmentos: r.segmentos })
    enPantalla.push(...r.enPantalla)
    conocidos.push(...r.segmentos)
  }
  return { limite: false, porVentana, enPantalla }
}

/**
 * Change 5c: transcribes a public YouTube video with Gemini, window by window, asks once more for what it skipped and
 * saves what is still missing on the material. More than a quarter missing fails the material.
 */
export async function transcribirConGemini(
  ctx: Contexto,
  entrada: { llave: string; idVideo: string; segundos: number },
): Promise<Limite | { limite: false; partes: Parte[]; pistas: PistaDeHablante[] }> {
  const pedido: Pedido = { llave: entrada.llave, idVideo: entrada.idVideo }
  const ventanas = ventanasDe(entrada.segundos)
  const regulares = await ventanasEnOrden(ctx, pedido, ventanas, [])
  if (regulares.limite) return LIMITE
  let segmentos = unirVentanas(regulares.porVentana)
  const enPantalla = [...regulares.enPantalla]
  const porPedir = huecos(segmentos, entrada.segundos)
  // Asking again only fills gaps: past a quarter missing the material fails now, without paying for them.
  if (faltante(porPedir, entrada.segundos) > FALTANTE_MAXIMO) throw new MaterialNoProcesable(MOTIVO_SIN_TRANSCRIPCION)
  let siguiente = ventanas.length + 1
  for (const hueco of porPedir) {
    const deHueco = ventanasDeHueco(hueco, entrada.segundos, siguiente)
    siguiente += deHueco.length
    const r = await ventanasEnOrden(ctx, pedido, deHueco, segmentos)
    if (r.limite) return LIMITE
    segmentos = unirHueco(segmentos, hueco, r.porVentana)
    enPantalla.push(...r.enPantalla)
  }
  const faltan = huecos(segmentos, entrada.segundos)
  await anotarFaltantes(ctx, faltan)
  return { limite: false, partes: aPartes(segmentos), pistas: pistasDelVideo(segmentos, enPantalla) }
}

async function anotarFaltantes(ctx: Contexto, faltan: readonly Hueco[]): Promise<void> {
  const { error } = await ctx.deps.db
    .from("materiales")
    .update({ minutos_faltantes: faltan.length > 0 ? faltan.map(({ desde, hasta }) => ({ desde, hasta })) : null })
    .eq("id", ctx.material.id)
  if (error) throw falloDeBase("No pude guardar los minutos que faltan", error)
}
