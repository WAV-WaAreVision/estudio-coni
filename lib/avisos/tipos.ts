import { NOMBRE_DE_LA_APP } from "@/lib/diseno/marca"

/** The kinds of notice Coni gets (design "Avisos a Coni"); `avisos.tipo` in the database accepts exactly these. */
export const TIPOS_DE_AVISO = [
  "ideas_propuestas",
  "guion_listo",
  "video_listo",
  "error_definitivo",
  "publicado",
  "tope_alcanzado",
  "instagram_por_vencer",
  "recordatorio_48h",
  "listo_para_subir",
  "linkedin_por_vencer",
  "revision_de_inventario",
  "limite_alcanzado",
  "equilibrio_de_angulo",
  "pausa_cerrada",
  "lote_en_pausa",
] as const
export type TipoDeAviso = (typeof TIPOS_DE_AVISO)[number]

export type CanalDeAviso = "push" | "correo"

export function esTipoDeAviso(valor: string): valor is TipoDeAviso {
  return (TIPOS_DE_AVISO as readonly string[]).includes(valor)
}

export function esCanalDeAviso(valor: string): valor is CanalDeAviso {
  return valor === "push" || valor === "correo"
}

/**
 * What identifies a notice. `clave` is the dedup key: the same event (a retried run) has the same key and is stored
 * once. `piezaId` is the piece the notice opens when she taps it.
 */
export interface DatosDeAviso {
  tipo: TipoDeAviso
  clave: string
  piezaId?: string
}

/** What a push carries. The words come from the kind, never from the notice's text: a lock screen is public. */
export interface MensajePush {
  titulo: string
  cuerpo: string
  url: string
}

export const TITULO_DE_PUSH = NOMBRE_DE_LA_APP

const CUERPO_DE_PUSH: Record<TipoDeAviso, string> = {
  ideas_propuestas: "Tienes ideas nuevas para elegir",
  guion_listo: "Tienes un guion listo para revisar",
  video_listo: "Tienes un video listo para revisar",
  error_definitivo: "Algo no salió como esperábamos. Mira qué pasó",
  publicado: "Tu reel ya está publicado",
  tope_alcanzado: "Llegaste al tope de gasto de este mes",
  instagram_por_vencer: "Tu conexión con Instagram necesita atención",
  recordatorio_48h: "Tienes algo esperando tu firma",
  listo_para_subir: "Tu reel está listo para subir",
  linkedin_por_vencer: "Tu conexión con LinkedIn necesita atención",
  revision_de_inventario: "Te toca revisar tus datos personales",
  limite_alcanzado: "Llegaste a tu límite de gasto de este mes",
  equilibrio_de_angulo: "Un ángulo de tus pilares necesita piezas",
  pausa_cerrada: "Ya puedes seguir con lo que estaba en pausa",
  lote_en_pausa: "Una carpeta costó más de lo estimado y quedó en pausa",
}

/** The mark a notice's route carries (change 28a): on that screen «Volver» goes to Inicio, not back. */
export const MARCA_DE_AVISO = { parametro: "desde", valor: "aviso" } as const

/** `ruta` with the notice's mark. Inicio stays bare: it has no «Volver». */
export function conMarcaDeAviso(ruta: string): string {
  if (ruta === "/") return ruta
  const separador = ruta.includes("?") ? "&" : "?"
  return `${ruta}${separador}${MARCA_DE_AVISO.parametro}=${MARCA_DE_AVISO.valor}`
}

/** Whether a query (`location.search`, with or without its `?`) carries the notice's mark. */
export function vieneDeAviso(busqueda: string): boolean {
  return new URLSearchParams(busqueda).get(MARCA_DE_AVISO.parametro) === MARCA_DE_AVISO.valor
}

/** A redirect's destination keeps the mark when the request had it (`desde` is the request's own parameter). */
export function seguirMarcaDeAviso(ruta: string, desde: string | undefined): string {
  return desde === MARCA_DE_AVISO.valor ? conMarcaDeAviso(ruta) : ruta
}

function pantallaDeAviso(aviso: { tipo: TipoDeAviso; piezaId?: string | null }): string {
  if (aviso.tipo === "revision_de_inventario") return "/ajustes/datos-personales"
  if (aviso.tipo === "limite_alcanzado") return "/ajustes/presupuesto"
  if (aviso.tipo === "equilibrio_de_angulo") return "/biblioteca/temas"
  if (aviso.tipo === "lote_en_pausa") return "/biblioteca/carpetas"
  if (!aviso.piezaId) return "/"
  return aviso.tipo === "guion_listo" ? `/guion/${aviso.piezaId}` : `/video/${aviso.piezaId}`
}

/**
 * Where tapping a notice leads: the piece it is about, the register for the yearly review, the budget for the month's
 * limit, Temas for an angle that falls short, the folders for one the brake stopped, or Inicio. Never an approve action. Marked as a notice's (change 28a).
 */
export function rutaDeAviso(aviso: { tipo: TipoDeAviso; piezaId?: string | null }): string {
  return conMarcaDeAviso(pantallaDeAviso(aviso))
}

export function mensajePush(aviso: { tipo: TipoDeAviso; piezaId?: string | null }): MensajePush {
  return { titulo: TITULO_DE_PUSH, cuerpo: CUERPO_DE_PUSH[aviso.tipo], url: rutaDeAviso(aviso) }
}
