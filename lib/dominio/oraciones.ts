// Where a sentence ends, for grouping speech into stretches: Scribe's words (change 5a) and the subtitle lines of a
// transcript pasted from YouTube.

// A period after these does not end a sentence. Spanish + English, compared case-insensitively.
const ABREVIATURAS = new Set([
  "dr.",
  "dra.",
  "sr.",
  "sra.",
  "srta.",
  "ud.",
  "uds.",
  "etc.",
  "p.ej.",
  "aprox.",
  "mr.",
  "mrs.",
  "ms.",
  "vs.",
  "e.g.",
  "i.e.",
])

export function finDeOracion(texto: string): boolean {
  if (ABREVIATURAS.has(texto.toLowerCase())) return false
  return /[.!?…]["')\]]*$/.test(texto)
}
