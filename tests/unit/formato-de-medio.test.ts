// @vitest-environment node
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { extensionDeMedio } from "@/lib/ingesta/formato-de-medio"
import { buscarFfmpegBasico } from "@/lib/ingesta/fotogramas"
import { extraerAudio, sondearMedio } from "@/lib/ingesta/medios"

const ftyp = (marca: string) => Buffer.concat([Buffer.from([0, 0, 0, 32]), Buffer.from(`ftyp${marca}`)])

describe("extensionDeMedio", () => {
  it.each([
    ["an mp3 with its tag", Buffer.from("ID3\x04\x00\x00\x00\x00\x00\x00"), "audio", "mp3"],
    ["an mp3 without it", Buffer.from([0xff, 0xfb, 0x90, 0x64, 0, 0, 0, 0, 0, 0, 0, 0]), "audio", "mp3"],
    ["a wav", Buffer.from("RIFF\x00\x00\x00\x00WAVE"), "audio", "wav"],
    ["an m4a", ftyp("M4A "), "audio", "m4a"],
    ["an audio in a plain mp4", ftyp("isom"), "audio", "m4a"],
    ["a video", ftyp("isom"), "video", "mp4"],
    ["a QuickTime video", ftyp("qt  "), "video", "mov"],
    ["an old QuickTime video", Buffer.from("\x00\x00\x10\x00moov\x00\x00\x00\x6c"), "video", "mov"],
    ["raw AAC", Buffer.from([0xff, 0xf1, 0x50, 0x80, 0, 0, 0, 0, 0, 0, 0, 0]), "audio", null],
    ["a playlist", Buffer.from("#EXTM3U\n#EXTINF:1,\n/etc/hosts\n"), "audio", null],
    ["a page", Buffer.from("<!doctype html><html>"), "audio", null],
    ["nothing", Buffer.alloc(0), "audio", null],
  ] as const)("knows %s", (_, bytes, tipo, extension) => {
    expect(extensionDeMedio(bytes, tipo)).toBe(extension)
  })
})

describe("ffmpeg with a file that came from outside", () => {
  let carpeta: string
  beforeAll(async () => {
    carpeta = await mkdtemp(join(tmpdir(), "formato-"))
  })
  afterAll(() => rm(carpeta, { recursive: true, force: true }))

  it("never follows a playlist hidden behind an mp3 tag", async () => {
    const ffmpeg = await buscarFfmpegBasico()
    if (!ffmpeg) throw new Error("esta prueba necesita ffmpeg")
    const archivo = join(carpeta, "original.mp3")
    const lista = "#EXTM3U\n#EXT-X-TARGETDURATION:10\n#EXTINF:10,\nhttp://127.0.0.1:9/x.ts\n#EXT-X-ENDLIST\n"
    await writeFile(
      archivo,
      Buffer.concat([Buffer.from("ID3\x04\x00\x00\x00\x00\x00\x00", "latin1"), Buffer.from(lista)]),
    )

    await expect(sondearMedio({ ffmpeg, archivo })).rejects.toMatchObject({
      cause: { stderr: expect.stringMatching(/whitelist|Invalid data/i) },
    })
    await expect(extraerAudio({ ffmpeg, archivo })).rejects.toThrow("ffmpeg falló")
  })
})
