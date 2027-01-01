/**
 * The formats ffmpeg may open. Each one is a single file: a playlist (HLS, DASH, concat) names other files and
 * addresses, and ffmpeg would open them from inside the task, whatever the extension says.
 */
export const SOLO_MEDIOS = [
  "-format_whitelist",
  "mov,mp4,m4a,3gp,3g2,mj2,mp3,wav,w64,aac,flac,ogg,matroska,webm,avi,mpegts,mpeg",
]

/** The bytes `extensionDeMedio` needs to see. */
export const BYTES_DE_CABECERA = 16

/**
 * The extension of a downloaded file by its first bytes, null when it is none the app plays. Not by the link or the
 * media type: anyone can write those. `tipo` tells an audio in an mp4 container from a video.
 */
export function extensionDeMedio(
  bytes: Uint8Array,
  tipo: "audio" | "video",
): "mp3" | "wav" | "m4a" | "mp4" | "mov" | null {
  const texto = Buffer.from(bytes.subarray(0, BYTES_DE_CABECERA)).toString("latin1")
  const [b0 = 0, b1 = 0] = bytes
  // An MPEG audio frame: the sync bits and a layer. Layer 0 is raw AAC, which the app does not store.
  if (texto.startsWith("ID3") || (b0 === 0xff && (b1 & 0xe0) === 0xe0 && (b1 & 0x06) !== 0)) return "mp3"
  if (texto.startsWith("RIFF") && texto.slice(8, 12) === "WAVE") return "wav"
  // An old QuickTime file starts with one of its own boxes.
  if (["moov", "mdat", "wide"].includes(texto.slice(4, 8))) return tipo === "audio" ? "m4a" : "mov"
  if (texto.slice(4, 8) !== "ftyp") return null
  if (tipo === "audio") return "m4a"
  return texto.slice(8, 12) === "qt  " ? "mov" : "mp4"
}
