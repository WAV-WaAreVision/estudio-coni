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

/** Where a combination started, which the Taller's address carries so the combination records it. */
export interface OrigenDelTaller {
  entrada: EntradaDelTaller
  ideaOrigen: string | null
}

export function rutaDelTaller(temas: readonly string[], origen?: OrigenDelTaller): string {
  if (temas.length === 0) return RUTA_DEL_TALLER
  const ruta = `${RUTA_DEL_TALLER}?temas=${temas.join(",")}`
  if (origen?.entrada === "idea" && origen.ideaOrigen) return `${ruta}&idea=${origen.ideaOrigen}`
  if (origen?.entrada === "temas") return `${ruta}&desde=temas`
  if (origen?.entrada === "buscador") return `${ruta}&desde=buscador`
  return ruta
}

export function rutaDeCombinacion(id: string): string {
  return `${RUTA_DEL_TALLER}/${id}`
}

/** A suggestion's «Combinar»: free, it only picks the two topics and attaches the suggestion. */
export function rutaDeSugerencia(temas: readonly string[], sugerenciaId: string): string {
  return `${RUTA_DEL_TALLER}?temas=${temas.join(",")}&sugerencia=${sugerenciaId}`
}

export function sugerenciaDeLaDireccion(params: Record<string, string | string[] | undefined>): string | null {
  const valor = typeof params.sugerencia === "string" ? params.sugerencia.toLowerCase() : ""
  return UUID.test(valor) ? valor : null
}

/** The suggestion goes with «Combinar» only while its two topics are picked (a third one is fine). */
export function sugerenciaQueCalza(
  sugerencia: { id: string; temas: readonly string[] } | null,
  elegidos: readonly string[],
): string | null {
  return sugerencia?.temas.every((t) => elegidos.includes(t)) ? sugerencia.id : null
}

export const ENTRADAS_DEL_TALLER = ["temas", "idea", "taller", "buscador"] as const
export type EntradaDelTaller = (typeof ENTRADAS_DEL_TALLER)[number]

/** Where she came from: `?idea=<id>` from a bank card, `?desde=temas` from the Temas list, `?desde=buscador` from a saved connection, else the Taller. */
export function origenDeLaDireccion(params: Record<string, string | string[] | undefined>): {
  entrada: EntradaDelTaller
  ideaOrigen: string | null
} {
  const idea = typeof params.idea === "string" ? params.idea.toLowerCase() : ""
  if (UUID.test(idea)) return { entrada: "idea", ideaOrigen: idea }
  if (params.desde === "temas") return { entrada: "temas", ideaOrigen: null }
  if (params.desde === "buscador") return { entrada: "buscador", ideaOrigen: null }
  return { entrada: "taller", ideaOrigen: null }
}

/** The bank card's «Combinar con otro tema»: only when the idea's theory leaves room for one more topic. */
export function enlaceParaCombinar(ideaId: string, temas: readonly string[]): string | null {
  if (temas.length === 0 || temas.length >= MAXIMO_DE_TEMAS) return null
  return rutaDelTaller(temas, { entrada: "idea", ideaOrigen: ideaId })
}
