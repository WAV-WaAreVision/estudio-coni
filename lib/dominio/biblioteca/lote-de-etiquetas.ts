import { type MaterialParaEscuchar, type MomentoParaEscuchar, origenDe } from "@/lib/dominio/escuchar"
import {
  type AfirmacionLeida,
  type CampoDeEtiqueta,
  type CatalogoDeEtiquetas,
  esMarca,
  etiquetaDe,
  type GrupoDeOpciones,
  hrefDeAfirmacion,
  opcionesDe,
  type RedDeEtiqueta,
  revisionDe,
  tituloDeEtiqueta,
} from "./etiquetas-de-afirmacion"
import type { VozDelMaterial } from "./voces"

/** Change 6c-2: why a tag is in the week's batch, in the order a batch is filled (20261203000100, 6d adds retirado). */
export const MOTIVOS_DE_DUDA = ["sin_clasificar", "otro", "retirado", "gancho", "certeza_baja"] as const
export type MotivoDeDuda = (typeof MOTIVOS_DE_DUDA)[number]

/** One row of `lote_de_la_semana()`. */
export interface ItemDeLote {
  posicion: number
  afirmacionId: string
  campo: CampoDeEtiqueta
  red: RedDeEtiqueta
  /** The mark's row; null for tipo, evidencia and the hook, and for a mark that was removed. */
  marcaId: string | null
  motivo: MotivoDeDuda
  /** No longer doubtful: Coni confirmed or corrected it, the mark was removed, or the tipo left sin_clasificar. */
  hecha: boolean
}

export const RUTA_DE_REVISION_DE_ETIQUETAS = "/biblioteca/etiquetas/revisar"

export const TEXTOS_DE_REVISION = {
  titulo: "Para revisar esta semana",
  quienHabla: "Quién habla",
  etiquetas: "Etiquetas",
  listo: "Listo por esta semana. El próximo lote llega el lunes.",
  vacio: "No hay etiquetas dudosas esta semana.",
  error: "No pude cargar lo que hay para revisar. Vuelve a intentarlo en un rato.",
  verAfirmacion: "Ver la afirmación",
  yaNoEsta: "Ya no está",
  yaNoEstaPendiente: "Ya no está pendiente",
} as const

export function porQueEstaAqui(motivo: MotivoDeDuda, porQue: string | null): string {
  switch (motivo) {
    case "certeza_baja":
      return "Claude no estaba segura"
    case "otro":
      return porQue ? `Quedó en Otro: ${porQue}` : "Quedó en Otro"
    case "retirado":
      return "Su valor se retiró de la lista"
    case "gancho":
      return "Tipo de gancho sugerido"
    case "sin_clasificar":
      return "Quedó sin clasificar"
  }
}

/** Change 5d-3: one voice of the week's batch, with what its card shows. */
export interface VozDeLaSemana {
  posicion: number
  /** Confirmed now, whichever screen confirmed it. */
  hecha: boolean
  voz: VozDelMaterial
  /** The title of the material the voice was heard in. */
  material: string | null
  /** «Escuchar» at the phrase where the voice was introduced; null when there is nothing to hear. */
  momento: MomentoParaEscuchar | null
}

/** A voice as `leerVocesConMaterial` reads it. */
export interface VozConMaterial {
  voz: VozDelMaterial
  material: (MaterialParaEscuchar & { titulo: string | null }) | null
}

export function vozDeLaSemana(
  item: { posicion: number; hecha: boolean },
  { voz, material }: VozConMaterial,
): VozDeLaSemana {
  const origen = material === null ? null : origenDe(material)
  // A name read on screen has no phrase: she hears it where it first appears, as the material's page links it.
  const desde = voz.segundo ?? voz.primerSegundo
  return {
    posicion: item.posicion,
    hecha: item.hecha,
    voz,
    material: material?.titulo ?? null,
    momento: origen !== null && desde !== null ? { autor: voz.nombre, desde, hasta: null, origen } : null,
  }
}

/**
 * Inicio's count, on cards like the page, plus the week's voices (5d-3): a pending item without a card (its claim
 * hidden) is not counted.
 */
export const pendientesDeLote = (
  tarjetas: readonly TarjetaDeEtiqueta[],
  voces: readonly Pick<VozDeLaSemana, "hecha">[] = [],
): number => tarjetas.filter((t) => t.estado === "pendiente").length + voces.filter((v) => !v.hecha).length

/**
 * «2 de 5»: the done cards and voices over all drawn. Counted on cards, not items: a done item without a card (its
 * claim hidden after the batch was built) would make the counter disagree with the page.
 */
export function progresoDeLote(
  tarjetas: readonly TarjetaDeEtiqueta[],
  voces: readonly Pick<VozDeLaSemana, "hecha">[] = [],
): string {
  const hechas = tarjetas.filter((t) => t.estado === "hecha").length + voces.filter((v) => v.hecha).length
  return `${hechas} de ${tarjetas.length + voces.length}`
}

/** Voices and tags are both «cosas» for her (5d-3). */
export function lineaDeCosasPorRevisar(pendientes: number): string {
  return pendientes === 1 ? "Tienes 1 cosa para revisar" : `Tienes ${pendientes} cosas para revisar`
}

interface Comun {
  posicion: number
  afirmacionId: string
  /** The claim's text; the card shortens it with CSS. */
  texto: string
  autor: string | null
  /** «Emoción en LinkedIn»: names the tag and, for a per-network mark, its network. */
  titulo: string
  frase: string | null
  /** The claim's page, with the way back to the batch. */
  href: string
}

export interface TarjetaPendiente extends Comun {
  estado: "pendiente"
  campo: CampoDeEtiqueta
  red: RedDeEtiqueta
  marcaId: string | null
  valor: string
  etiqueta: string
  porQue: string | null
  certezaBaja: boolean
  /** Why it is here, in her words. */
  motivo: string
  opciones: GrupoDeOpciones[]
  conFrase: boolean
  /** A value the list no longer offers (sin_clasificar, a retired one) cannot be confirmed: only «Cambiar». */
  confirmable: boolean
}

export interface TarjetaHecha extends Comun {
  estado: "hecha"
  /** Null when the mark was removed. */
  etiqueta: string | null
  revision: string
}

export type TarjetaDeEtiqueta = TarjetaPendiente | TarjetaHecha

interface Actual {
  valor: string
  frase: string | null
  porQue: string | null
  certezaBaja: boolean
}

/** What the tag says now on the claim; null when its mark or hook is gone. */
function actualDe(item: ItemDeLote, afirmacion: AfirmacionLeida): Actual | null {
  if (esMarca(item.campo)) {
    const marca = item.marcaId ? afirmacion.marcas.find((m) => m.id === item.marcaId) : undefined
    return marca
      ? { valor: marca.valor, frase: marca.frase, porQue: marca.porQue, certezaBaja: marca.certeza === "baja" }
      : null
  }
  if (item.campo === "tipo_de_gancho") {
    const gancho = afirmacion.gancho
    return gancho
      ? { valor: gancho.tipo, frase: gancho.fraseExacta, porQue: null, certezaBaja: gancho.certeza === "baja" }
      : null
  }
  const valor = item.campo === "tipo" ? afirmacion.tipo : afirmacion.evidencia
  return { valor, frase: null, porQue: null, certezaBaja: false }
}

/** One card of the batch (spec 6c-2); null when there is nothing to show (claim gone, pending mark gone). */
export function tarjetaDeItem(
  item: ItemDeLote,
  afirmacion: AfirmacionLeida | null,
  catalogo: CatalogoDeEtiquetas,
): TarjetaDeEtiqueta | null {
  if (afirmacion === null) return null
  const actual = actualDe(item, afirmacion)
  const comun: Comun = {
    posicion: item.posicion,
    afirmacionId: afirmacion.id,
    texto: afirmacion.texto,
    autor: afirmacion.autor?.nombre ?? null,
    titulo: tituloDeEtiqueta(item.campo, item.red),
    frase: actual?.frase ?? null,
    href: hrefDeAfirmacion(afirmacion.id, RUTA_DE_REVISION_DE_ETIQUETAS),
  }
  if (item.hecha) {
    if (actual === null) return { ...comun, estado: "hecha", etiqueta: null, revision: TEXTOS_DE_REVISION.yaNoEsta }
    return {
      ...comun,
      estado: "hecha",
      etiqueta: etiquetaDe(catalogo, item.campo, item.red, actual.valor),
      revision:
        revisionDe(afirmacion.correcciones, item.campo, item.red, item.marcaId) ?? TEXTOS_DE_REVISION.yaNoEstaPendiente,
    }
  }
  if (actual === null) return null
  const opciones = opcionesDe(catalogo, item.campo, item.red)
  return {
    ...comun,
    estado: "pendiente",
    campo: item.campo,
    red: item.red,
    marcaId: item.marcaId,
    valor: actual.valor,
    etiqueta: etiquetaDe(catalogo, item.campo, item.red, actual.valor),
    porQue: actual.porQue,
    certezaBaja: actual.certezaBaja,
    motivo: porQueEstaAqui(item.motivo, actual.porQue),
    opciones,
    conFrase: esMarca(item.campo),
    confirmable:
      opciones.length === 0 || opciones.some((grupo) => grupo.opciones.some((o) => o.valor === actual.valor)),
  }
}
