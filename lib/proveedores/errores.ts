// coni.py truncates ElevenLabs errors the same way: a gateway HTML page must not flood a notice.
const LARGO_MAXIMO = 400

function esRegistro(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === "object" && valor !== null && !Array.isArray(valor)
}

// What a machine-readable code looks like: no spaces, so a sentence in its place is not copied.
const CODIGO = /^[\w.:-]{1,80}$/

export function esCodigo(valor: unknown): boolean {
  return typeof valor === "number" || (typeof valor === "string" && CODIGO.test(valor))
}

/**
 * What a provider's error body says in codes: the fields named in `campos` (at the root or inside `error`), each with
 * its label. Its message is left out because it can quote what we sent. With no code to read, only the size of the body.
 */
export function codigosDeError(cuerpo: string, campos: Record<string, string>): string {
  const medida = `${cuerpo.length} caracteres`
  let datos: unknown
  try {
    datos = JSON.parse(cuerpo)
  } catch {
    // Not JSON (a gateway page, plain text): there are no codes to read.
    return medida
  }
  if (!esRegistro(datos)) return medida
  const error = esRegistro(datos.error) ? datos.error : datos
  const codigos = Object.entries(campos).flatMap(([campo, nombre]) => {
    const valor = error[campo]
    return esCodigo(valor) ? [`${nombre} ${valor}`] : []
  })
  return codigos.join(", ") || medida
}

/** Machine-readable `error.code` of a HeyGen v3 error body (`content_policy_violation`, `unauthorized`, ...), if any. */
export function codigoErrorHeygen(cuerpo: string): string | null {
  let datos: unknown
  try {
    datos = JSON.parse(cuerpo)
  } catch {
    // Not JSON (a proxy page, a plain-text error): there is no code to read.
    return null
  }
  const error = esRegistro(datos) ? datos.error : undefined
  return esRegistro(error) && typeof error.code === "string" ? error.code : null
}

/** FastAPI's validation list: the field and the reason. Its `input` repeats the text we sent, so it is left out. */
function motivosDeValidacion(lista: unknown[]): string {
  const motivos = lista.flatMap((item) => {
    if (!esRegistro(item) || typeof item.msg !== "string") return []
    return [Array.isArray(item.loc) ? `${item.loc.join(".")}: ${item.msg}` : item.msg]
  })
  return motivos.join(" · ").slice(0, LARGO_MAXIMO) || "error de validación sin detalle legible"
}

/**
 * Readable reason from an ElevenLabs error body: `{"detail": {"status", "message"}}` or `{"detail": "text"}`.
 * Port of `error_elevenlabs` in coni.py, but never empty and never longer than 400 characters.
 */
export function mensajeErrorElevenlabs(cuerpo: string): string {
  const texto = cuerpo.trim()
  const crudo = texto.slice(0, LARGO_MAXIMO) || "sin detalle"
  let datos: unknown
  try {
    datos = JSON.parse(texto)
  } catch {
    // Not JSON (a gateway page, plain text): the raw text is the best explanation we have.
    return crudo
  }
  const detalle = esRegistro(datos) ? datos.detail : undefined
  if (typeof detalle === "string") {
    return detalle.trim().slice(0, LARGO_MAXIMO) || "sin detalle"
  }
  if (Array.isArray(detalle)) return motivosDeValidacion(detalle)
  if (esRegistro(detalle)) {
    const partes = [detalle.status, detalle.message]
      .filter((parte): parte is string => typeof parte === "string" && parte.trim() !== "")
      .map((parte) => parte.trim())
    if (partes.length > 0) return partes.join(" · ").slice(0, LARGO_MAXIMO)
  }
  // An unknown shape can repeat the text we sent: only its size goes on.
  return `respuesta sin motivo legible (${texto.length} caracteres)`
}
