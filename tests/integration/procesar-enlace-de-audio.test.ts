import { createHash, randomUUID } from "node:crypto"
import { writeFile } from "node:fs/promises"
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { bajarAudio } from "@/lib/ingesta/bajar-audio"
import { buscarFfmpegBasico } from "@/lib/ingesta/fotogramas"
import { MISMO_AUDIO, NO_ES_UN_AUDIO, NO_SE_PUDO_BAJAR } from "@/lib/ingesta/original-de-enlace"
import { procesarMaterial } from "@/lib/ingesta/procesar"
import type { AlmacenEnMemoria } from "@/lib/proveedores/almacen"
import { pool, sinLimiteFijado } from "./db"
import {
  almacenEnMemoria,
  conFfmpeg,
  crearMaterial,
  deps,
  gastos,
  limpiar,
  material,
  simularClaude,
  simularScribe,
} from "./procesar-comun"

const FFMPEG = await buscarFfmpegBasico()
const AUDIO_URL = "https://a.test/episodio.mp3"

beforeEach(sinLimiteFijado)
afterEach(limpiar)
afterAll(() => pool.end())

const sitio = (datos: Uint8Array, estado = 200) =>
  vi.fn<typeof bajarAudio>(async ({ destino }) => {
    if (estado !== 200) return { estado, tipo: "", bytes: 0, huella: null }
    await writeFile(destino, datos)
    return {
      estado,
      tipo: "audio/mpeg",
      bytes: datos.length,
      huella: createHash("sha256").update(datos).digest("hex"),
    }
  })

async function desdeEnlace(almacen: AlmacenEnMemoria, aceptado = false): Promise<string> {
  const id = await crearMaterial(almacen, { tipo: "audio", origen_url: `https://a.test/${randomUUID()}` })
  await pool.query(
    "update public.materiales set audio_url = $2, confirmado_en = now(), repetido_aceptado_en = $3 where id = $1",
    [id, AUDIO_URL, aceptado ? new Date() : null],
  )
  return id
}
const original = async (id: string) =>
  (await pool.query("select archivo_clave, huella from public.materiales where id = $1", [id])).rows[0]

describe.skipIf(!FFMPEG)("un audio que viene de un enlace", () => {
  // Another frequency each time: the fingerprint is unique in the whole local database.
  const audio = () =>
    conFfmpeg(
      FFMPEG ?? "",
      [
        "-f",
        "lavfi",
        "-i",
        `sine=frequency=${200 + Math.floor(Math.random() * 7000)}:duration=3`,
        "-c:a",
        "libmp3lame",
      ],
      "salida.mp3",
    )

  it("is downloaded once, kept as her original and transcribed", async () => {
    const almacen = almacenEnMemoria()
    const datos = await audio()
    const bajar = sitio(datos)
    simularClaude()
    simularScribe("es", [
      ["Hola,", 0.4],
      ["soy", 0.8],
      ["Coni.", 1.2],
    ])
    const id = await desdeEnlace(almacen)

    expect(await procesarMaterial(await deps(almacen, { bajarAudio: bajar }), id)).toEqual({ resultado: "listo" })

    const clave = `materiales/${id}/original.mp3`
    expect(bajar).toHaveBeenCalledExactlyOnceWith({ url: AUDIO_URL, destino: expect.any(String) })
    expect(await original(id)).toEqual({
      archivo_clave: clave,
      huella: createHash("sha256").update(datos).digest("hex"),
    })
    expect(almacen.obtener(clave)).toMatchObject({ tipo: "audio/mpeg" })
    expect(Buffer.from(almacen.obtener(clave)?.datos ?? [])).toEqual(Buffer.from(datos))
  })

  it("leaves the transcription to another run after a slow download, which starts from the store", async () => {
    const almacen = almacenEnMemoria()
    const bajado = sitio(await audio())
    simularClaude()
    const scribe = simularScribe("es", [
      ["Hola,", 0.4],
      ["soy", 0.8],
      ["Coni.", 1.2],
    ])
    const id = await desdeEnlace(almacen)
    let adelanto = 0
    const ahora = () => new Date(Date.now() + adelanto).toISOString()
    const bajar: typeof bajarAudio = async (entrada) => {
      adelanto = 10 * 60_000
      return bajado(entrada)
    }

    expect(
      await procesarMaterial(await deps(almacen, { bajarAudio: bajar, ahora, seguir: async () => {} }), id),
    ).toEqual({
      resultado: "sigue",
    })
    expect(scribe.n).toBe(0)
    expect((await original(id)).archivo_clave).toBe(`materiales/${id}/original.mp3`)

    expect(await procesarMaterial(await deps(almacen, { bajarAudio: bajar }), id)).toEqual({ resultado: "listo" })
    expect(bajado).toHaveBeenCalledOnce()
    expect(scribe.n).toBe(1)
  })

  it("stores and pays nothing when she deletes it during the download", async () => {
    const almacen = almacenEnMemoria()
    const bajado = sitio(await audio())
    const id = await desdeEnlace(almacen)
    const bajar: typeof bajarAudio = async (entrada) => {
      await pool.query("delete from public.materiales where id = $1", [id])
      return bajado(entrada)
    }
    await procesarMaterial(await deps(almacen, { bajarAudio: bajar }), id)
    expect(almacen.claves()).toEqual([])
  })

  it("ends before paying when she already has those bytes, unless she accepted it", async () => {
    const almacen = almacenEnMemoria()
    const bajar = sitio(await audio())
    simularClaude()
    simularScribe("es", [
      ["Hola,", 0.4],
      ["soy", 0.8],
      ["Coni.", 1.2],
    ])
    const primero = await desdeEnlace(almacen)
    await procesarMaterial(await deps(almacen, { bajarAudio: bajar }), primero)

    const segundo = await desdeEnlace(almacen)
    expect(await procesarMaterial(await deps(almacen, { bajarAudio: bajar }), segundo)).toEqual({
      resultado: "fallido",
      motivo: MISMO_AUDIO,
    })
    expect(await gastos(segundo)).toEqual([])
    expect(await original(segundo)).toEqual({ archivo_clave: null, huella: null })

    const aceptado = await desdeEnlace(almacen, true)
    expect(await procesarMaterial(await deps(almacen, { bajarAudio: bajar }), aceptado)).toEqual({ resultado: "listo" })
  })

  it.each([
    [403, NO_SE_PUDO_BAJAR],
    [404, NO_SE_PUDO_BAJAR],
  ])("ends with words for her when the site answers %d", async (estado, motivo) => {
    const almacen = almacenEnMemoria()
    const id = await desdeEnlace(almacen)
    const d = await deps(almacen, { bajarAudio: sitio(new Uint8Array(), estado) })
    expect(await procesarMaterial(d, id)).toEqual({ resultado: "fallido", motivo })
    expect(await gastos(id)).toEqual([])
  })

  it("tries again when the site is down, and then goes on", async () => {
    const almacen = almacenEnMemoria()
    simularClaude()
    simularScribe("es", [
      ["Hola,", 0.4],
      ["soy", 0.8],
      ["Coni.", 1.2],
    ])
    const id = await desdeEnlace(almacen)
    const caido = await deps(almacen, { bajarAudio: sitio(new Uint8Array(), 503) })
    await expect(procesarMaterial(caido, id)).rejects.toThrow("HTTP 503")
    expect((await material(id)).estado).toBe("procesando")

    const arriba = await deps(almacen, { bajarAudio: sitio(await audio()), corrida: caido.corrida })
    expect(await procesarMaterial(arriba, id)).toEqual({ resultado: "listo" })
  })

  it("keeps nothing of a page that calls itself audio", async () => {
    const almacen = almacenEnMemoria()
    const id = await desdeEnlace(almacen)
    const d = await deps(almacen, { bajarAudio: sitio(Buffer.from("<!doctype html><html>Inicia sesión</html>")) })
    expect(await procesarMaterial(d, id)).toEqual({ resultado: "fallido", motivo: NO_ES_UN_AUDIO })
    expect(almacen.claves()).toEqual([])
  })
})
