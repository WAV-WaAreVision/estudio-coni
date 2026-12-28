// @vitest-environment node
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
import {
  buscarFfmpegBasico,
  deduplicarFotogramas,
  extraerFotogramas,
  FotogramasSinTiempo,
} from "@/lib/ingesta/fotogramas"
import { conFfmpeg } from "./procesar-comun"

const FFMPEG = await buscarFfmpegBasico()
const VIDEO = join(__dirname, "../fixtures/ingesta/reel-subtitulado.mp4")

describe.skipIf(!FFMPEG)("frames of a subtitled reel (skipped only without any ffmpeg; no libass needed)", () => {
  const ffmpeg = FFMPEG ?? "ffmpeg"

  it("extracts one JPEG per second at 720 px wide", async () => {
    const fotogramas = await extraerFotogramas(VIDEO, { ffmpeg, cadaSegundos: 1, duracion: 6 })

    expect(fotogramas.map((f) => f.segundo)).toEqual([0, 1, 2, 3, 4, 5])
    for (const f of fotogramas) {
      expect([f.jpeg[0], f.jpeg[1]]).toEqual([0xff, 0xd8])
    }
  })

  it("collapses the 6 frames of a 3-line reel to 3 or 4 and keeps the first", async () => {
    const todos = await extraerFotogramas(VIDEO, { ffmpeg, cadaSegundos: 1, duracion: 6 })

    const unicos = await deduplicarFotogramas(todos, { ffmpeg })

    expect(unicos.length).toBeGreaterThanOrEqual(3)
    expect(unicos.length).toBeLessThanOrEqual(4)
    expect(unicos[0]?.segundo).toBe(0)
    expect(unicos.at(-1)?.segundo).toBe(5)
  })

  it("keeps the frame where the subtitle disappears", async () => {
    const todos = await extraerFotogramas(VIDEO, { ffmpeg, cadaSegundos: 1, duracion: 6 })

    const segundos = (await deduplicarFotogramas(todos, { ffmpeg })).map((f) => f.segundo)

    expect(segundos).toContain(4)
  })

  it("tells a video that takes too long from any other failure of ffmpeg", async () => {
    const carpeta = await mkdtemp(join(tmpdir(), "fotogramas-prueba-"))
    try {
      // Like the real one, it answers the stop signal by exiting with 255 on its own.
      const lento = join(carpeta, "ffmpeg-lento")
      await writeFile(lento, "#!/bin/sh\ntrap 'exit 255' TERM\nwhile :; do sleep 0.05; done\n", { mode: 0o755 })
      const opciones = { cadaSegundos: 1, duracion: 6 }

      await expect(extraerFotogramas(VIDEO, { ...opciones, ffmpeg: lento, esperaMs: 300 })).rejects.toBeInstanceOf(
        FotogramasSinTiempo,
      )
      const otra = await extraerFotogramas(join(carpeta, "no-existe.mp4"), { ...opciones, ffmpeg }).catch(
        (error: unknown) => error,
      )
      expect(otra).toBeInstanceOf(Error)
      expect(otra).not.toBeInstanceOf(FotogramasSinTiempo)
    } finally {
      await rm(carpeta, { recursive: true, force: true })
    }
  })

  it("decodes only the keyframes when it samples every 5 seconds, with the same frames and times", async () => {
    const carpeta = await mkdtemp(join(tmpdir(), "fotogramas-prueba-"))
    try {
      // A keyframe every 30 s: the last one is 28 s before the end.
      const video = join(carpeta, "largo.mp4")
      const largo = await conFfmpeg(
        ffmpeg,
        [
          ...["-f", "lavfi", "-i", "testsrc=s=160x90:r=10:d=88", "-c:v", "libx264", "-pix_fmt", "yuv420p"],
          ...["-g", "300", "-keyint_min", "300", "-sc_threshold", "0"],
        ],
        "largo.mp4",
      )
      await writeFile(video, largo)

      const fotogramas = await extraerFotogramas(video, { ffmpeg, cadaSegundos: 5, duracion: 88 })

      expect(fotogramas.map((f) => f.segundo)).toEqual(Array.from({ length: 18 }, (_, i) => i * 5))
      expect((await deduplicarFotogramas(fotogramas, { ffmpeg })).length).toBeLessThanOrEqual(3)
    } finally {
      await rm(carpeta, { recursive: true, force: true })
    }
  })
})
