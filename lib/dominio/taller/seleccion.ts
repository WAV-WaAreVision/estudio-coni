export const MINIMO_DE_TEMAS = 2
export const MAXIMO_DE_TEMAS = 3
export const RUTA_DEL_TALLER = "/biblioteca/taller"

/** Creative approaches. «enfoque», not «ángulo»: `ideas.angulo_id` already means a pillar's angle (change 15d). */
export const ENFOQUES = ["contraste", "mito_y_evidencia", "escena", "pregunta_espejo", "caso", "serie", "otro"] as const
export type Enfoque = (typeof ENFOQUES)[number]

/** Mirrored by `public.nombre_de_enfoque` (migration 20261208000400); `ideas.formato` stores this label. */
export const NOMBRE_DE_ENFOQUE: Record<Enfoque, string> = {
  contraste: "Contraste",
  mito_y_evidencia: "Mito y evidencia",
  escena: "Escena",
  pregunta_espejo: "Pregunta espejo",
  caso: "Caso",
  serie: "Serie",
  otro: "Otro enfoque",
}

export const REDES_DEL_TALLER = ["instagram", "linkedin"] as const
export type RedDelTaller = (typeof REDES_DEL_TALLER)[number]
export const NOMBRE_DE_RED: Record<RedDelTaller, string> = { instagram: "Instagram", linkedin: "LinkedIn" }

export const FORMATOS_DEL_TALLER = ["reel", "carrusel", "texto"] as const
export type FormatoDelTaller = (typeof FORMATOS_DEL_TALLER)[number]
export const NOMBRE_DE_FORMATO: Record<FormatoDelTaller, string> = {
  reel: "Reel",
  carrusel: "Carrusel",
  texto: "Texto",
}

export const MOTIVOS_DE_DESCARTE = ["muy_obvia", "no_es_mi_tono", "debil", "repetida", "otro"] as const
export type MotivoDeDescarte = (typeof MOTIVOS_DE_DESCARTE)[number]
export const NOMBRE_DE_MOTIVO: Record<MotivoDeDescarte, string> = {
  muy_obvia: "Muy obvia",
  no_es_mi_tono: "No es mi tono",
  debil: "Débil",
  repetida: "Repetida",
  otro: "Otro",
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

/** `?temas=a,b[,c]`: ids only, no repeats, at most three, in the order she picked them. */
export function temasDeLaDireccion(valor: string | string[] | undefined): string[] {
  const crudo = Array.isArray(valor) ? valor.join(",") : (valor ?? "")
  const ids = crudo
    .split(",")
    .map((parte) => parte.trim().toLowerCase())
    .filter((parte) => UUID.test(parte))
  return [...new Set(ids)].slice(0, MAXIMO_DE_TEMAS)
}

export type ResultadoDeSeleccion = { ok: true } | { ok: false; motivo: string }

export function validarSeleccion(temas: readonly string[]): ResultadoDeSeleccion {
  if (new Set(temas).size !== temas.length) return { ok: false, motivo: "Elegiste el mismo tema dos veces." }
  if (temas.length < MINIMO_DE_TEMAS) return { ok: false, motivo: "Elige al menos dos temas." }
  if (temas.length > MAXIMO_DE_TEMAS) return { ok: false, motivo: "Puedes combinar hasta tres temas." }
  return { ok: true }
}

export function rutaDelTaller(temas: readonly string[]): string {
  return temas.length === 0 ? RUTA_DEL_TALLER : `${RUTA_DEL_TALLER}?temas=${temas.join(",")}`
}

export function rutaDeCombinacion(id: string): string {
  return `${RUTA_DEL_TALLER}/${id}`
}

export type EntradaDelTaller = "temas" | "idea" | "taller"

/** Where she came from: `?idea=<id>` from a bank card, `?desde=temas` from the Temas list, else the Taller. */
export function origenDeLaDireccion(params: Record<string, string | string[] | undefined>): {
  entrada: EntradaDelTaller
  ideaOrigen: string | null
} {
  const idea = typeof params.idea === "string" ? params.idea.toLowerCase() : ""
  if (UUID.test(idea)) return { entrada: "idea", ideaOrigen: idea }
  if (params.desde === "temas") return { entrada: "temas", ideaOrigen: null }
  return { entrada: "taller", ideaOrigen: null }
}

/** The bank card's «Combinar con otro tema»: only when the idea's theory leaves room for one more topic. */
export function enlaceParaCombinar(ideaId: string, temas: readonly string[]): string | null {
  if (temas.length === 0 || temas.length >= MAXIMO_DE_TEMAS) return null
  return `${rutaDelTaller(temas)}&idea=${ideaId}`
}
