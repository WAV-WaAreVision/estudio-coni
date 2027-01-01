import { createHash } from "node:crypto"

/** One episode of a public feed with something to hear. */
export interface Episodio {
  guid: string
  nombre: string
  /** ISO date, or null when the feed gives none that can be read. */
  publicado: string | null
  segundos: number | null
  audioUrl: string
  tipo: "audio" | "video"
}

const ENTIDADES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " }

function sinEntidades(texto: string): string {
  return texto.replace(/&(?:#(\d{1,7})|#x([\da-f]{1,6})|(\w+));/gi, (entera, decimal, hexa, nombre) => {
    if (nombre !== undefined) return ENTIDADES[nombre.toLowerCase()] ?? entera
    const punto = decimal !== undefined ? Number(decimal) : Number.parseInt(hexa, 16)
    return punto > 0 && punto <= 0x10ffff ? String.fromCodePoint(punto) : entera
  })
}

const CDATA = /^<!\[CDATA\[([\s\S]*?)\]\]>$/

// Third-party text of up to 25 MB: an opening tag stops at the next `<`, and its closing one is searched once, so a tag
// that never closes cannot make this quadratic.
function campo(bloque: string, etiqueta: string): string | null {
  const apertura = new RegExp(`<${etiqueta}(?:\\s[^<>]*)?>`, "i").exec(bloque)
  if (!apertura) return null
  const resto = bloque.slice(apertura.index + apertura[0].length)
  const cierre = resto.search(new RegExp(`</${etiqueta}>`, "i"))
  const crudo = cierre === -1 ? "" : resto.slice(0, cierre).trim()
  if (!crudo) return null
  const literal = CDATA.exec(crudo)?.[1]
  return (literal ?? sinEntidades(crudo)).trim() || null
}

function atributo(etiqueta: string, nombre: string): string | null {
  const hallado = new RegExp(`\\s${nombre}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, "i").exec(etiqueta)
  const valor = hallado?.[1] ?? hallado?.[2]
  return valor ? sinEntidades(valor).trim() : null
}

/** "00:19:26", "19:26" or "1166". */
function segundosDe(texto: string | null): number | null {
  if (!texto || !/^\d+(:\d{1,2}){0,2}$/.test(texto)) return null
  const total = texto.split(":").reduce((suma, parte) => suma * 60 + Number(parte), 0)
  return total > 0 ? total : null
}

export function fechaIso(texto: string | null | undefined): string | null {
  const instante = Date.parse(texto ?? "")
  return Number.isNaN(instante) ? null : new Date(instante).toISOString()
}

/**
 * The episodes of an RSS feed. Read by its tags and not with an XML parser: feeds weigh up to several MB, this runs in
 * a request, and only five fields are needed. What does not look like one is skipped.
 */
export function leerFeed(xml: string): Episodio[] {
  return xml
    .split(/<item(?=[\s>])/i)
    .slice(1)
    .flatMap((resto) => {
      const bloque = resto.split(/<\/item>/i)[0] ?? ""
      const adjunto = /<enclosure\s[^<>]*>/i.exec(bloque)?.[0]
      const audioUrl = adjunto ? atributo(adjunto, "url") : null
      const nombre = campo(bloque, "title")
      if (!adjunto || !audioUrl || !nombre) return []
      return [
        {
          guid: campo(bloque, "guid") ?? createHash("sha256").update(audioUrl).digest("hex"),
          nombre,
          publicado: fechaIso(campo(bloque, "pubDate")),
          segundos: segundosDe(campo(bloque, "itunes:duration")),
          audioUrl,
          tipo: atributo(adjunto, "type")?.startsWith("video/") ? ("video" as const) : ("audio" as const),
        },
      ]
    })
}

/** The `<meta>` of a page, by `property` or `name`. */
export function leerMetas(html: string): Map<string, string> {
  const metas = new Map<string, string>()
  for (const [etiqueta] of html.matchAll(/<meta\s[^<>]*>/gi)) {
    const nombre = atributo(etiqueta, "property") ?? atributo(etiqueta, "name")
    const contenido = atributo(etiqueta, "content")
    if (nombre && contenido && !metas.has(nombre)) metas.set(nombre, contenido)
  }
  return metas
}
