import { z } from "zod"
import { type Linea, lineasDeJson3 } from "@/lib/atribucion/json3"
import _JNCRvPzL3U from "@/lib/atribucion/subtitulos/_JNCRvPzL3U.json"
import _j7w2ctz2Y from "@/lib/atribucion/subtitulos/_j7w2-ctz2Y.json"
import DyoA290EGtY from "@/lib/atribucion/subtitulos/DyoA290EGtY.json"
import ghP6VBE5crY from "@/lib/atribucion/subtitulos/ghP6VBE5crY.json"
import plQq8i3weq4 from "@/lib/atribucion/subtitulos/plQq8i3weq4.json"
import poqUajy_Dn0 from "@/lib/atribucion/subtitulos/poqUajy_Dn0.json"

export { type Linea, lineasDeJson3 }

const Archivo = z.object({
  idVideo: z.string(),
  lineas: z.array(z.tuple([z.number(), z.number(), z.string()])),
})

/** The captions of the 6 symposium videos, committed by `scripts/subtitulos-5e.ts`. */
const ARCHIVOS: readonly unknown[] = [DyoA290EGtY, ghP6VBE5crY, poqUajy_Dn0, _JNCRvPzL3U, _j7w2ctz2Y, plQq8i3weq4]

/** The caption files by video id; two files for one video is a mistake when refreshing them, not a choice. */
export function registroDeSubtitulos(archivos: readonly unknown[]): Map<string, Linea[]> {
  const registro = new Map<string, Linea[]>()
  for (const archivo of archivos) {
    const { idVideo, lineas } = Archivo.parse(archivo)
    if (registro.has(idVideo)) throw new Error(`Hay dos archivos de subtítulos para el video ${idVideo}.`)
    registro.set(idVideo, lineas)
  }
  return registro
}

let registro: Map<string, Linea[]> | null = null

/** A video's caption lines, or null when none were committed for it. */
export function subtitulosDe(idVideo: string): Linea[] | null {
  registro ??= registroDeSubtitulos(ARCHIVOS)
  return registro.get(idVideo) ?? null
}
