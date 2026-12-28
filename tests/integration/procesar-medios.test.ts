import { mkdtemp, readdir, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterAll, afterEach, describe, expect, it, vi } from "vitest"
import { buscarFfmpegBasico } from "@/lib/ingesta/fotogramas"
import { MOTIVO_PANTALLA_SIN_TIEMPO, procesarMaterial } from "@/lib/ingesta/procesar"
import { como, comoConi, pool } from "./db"
import {
  almacenEnMemoria,
  COSTO_CLAUDE_SONNET,
  conFfmpeg,
  crearMaterial,
  deps,
  fixture,
  gastos,
  limpiar,
  material,
  simularClaude,
  simularScribe,
  texto,
} from "./procesar-comun"

// The real extraction, with a wait no video can meet while `corta` is on: the real one is 15 minutes.
const espera = vi.hoisted(() => ({ corta: false }))
vi.mock("@/lib/ingesta/fotogramas", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/ingesta/fotogramas")>()
  const extraerFotogramas: typeof real.extraerFotogramas = (archivo, opciones) =>
    real.extraerFotogramas(archivo, espera.corta ? { ...opciones, esperaMs: 1 } : opciones)
  return { ...real, extraerFotogramas }
})

afterEach(() => {
  espera.corta = false
})
afterEach(limpiar)
afterAll(() => pool.end())

const FFMPEG = await buscarFfmpegBasico()
// A 1x1 lossy WebP: the ffmpeg of the test machine may not be able to encode WebP, but it decodes it.
const WEBP_1X1 = Uint8Array.from(Buffer.from("UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA", "base64"))
const SIN_VOZ_NI_TEXTO = "No encontré voz ni texto en el video"

const HABLA: [string, number][] = [
  ["Hola,", 0.4],
  ["soy", 0.8],
  ["Coni.", 1.2],
  ["Hablemos", 12.3],
  ["de", 12.6],
  ["límites.", 13],
]

/** What the screen shows in each second of the fixture reel: three lines and a gap. */
const PANTALLA = (id: string): string => {
  const segundo = Number(id)
  if (segundo < 2) return "Hola soy Coni"
  if (segundo < 4) return "Hablemos de limites"
  if (segundo < 5) return ""
  return "Gracias por ver"
}

describe.skipIf(!FFMPEG)("audio y video (necesitan ffmpeg)", () => {
  const ffmpeg = FFMPEG ?? "ffmpeg"

  async function audioDePrueba(): Promise<Uint8Array> {
    return conFfmpeg(ffmpeg, ["-f", "lavfi", "-i", "sine=frequency=440:duration=3", "-c:a", "libmp3lame"], "salida.mp3")
  }

  it("transcribes an audio with Scribe, reserving the spend from its duration", async () => {
    const almacen = almacenEnMemoria()
    simularClaude()
    const scribe = simularScribe("spa", HABLA)
    const id = await crearMaterial(almacen, {
      tipo: "audio",
      archivo: { extension: "mp3", tipo: "audio/mpeg", datos: await audioDePrueba() },
    })

    await procesarMaterial(await deps(almacen), id)

    expect(scribe.n).toBe(1)
    expect(scribe.llaves).toEqual(["sk_eleven_de_prueba"])
    expect(texto(almacen, id, "texto-original.txt")).toBe(
      "[0:00 habla] Hola, soy Coni.\n[0:12 habla] Hablemos de límites.",
    )
    const filas = await gastos(id)
    const transcripcion = filas.find((g) => g.paso === "transcripcion")
    expect(transcripcion).toMatchObject({ proveedor: "elevenlabs", estado: "confirmado" })
    expect(transcripcion?.real).toBeGreaterThan(0)
    expect(transcripcion?.real).toBeLessThan(0.001)
    expect((await material(id)).estado).toBe("listo")
  })

  it("reads a transcription stored before 5a as it is, without paying Scribe again", async () => {
    const almacen = almacenEnMemoria()
    simularClaude()
    const scribe = simularScribe("spa", HABLA)
    const id = await crearMaterial(almacen, {
      tipo: "audio",
      archivo: { extension: "mp3", tipo: "audio/mpeg", datos: await audioDePrueba() },
    })
    const antes5a = { idioma: "es", segmentos: [{ segundo: 0, texto: "Hola, soy Coni." }] }
    await almacen.subir(
      `materiales/${id}/transcripcion.json`,
      new TextEncoder().encode(
        JSON.stringify({ gasto: { clave: `pagado-antes-${id}`, realUsd: 0.0003 }, datos: antes5a }),
      ),
      "application/json",
    )

    await procesarMaterial(await deps(almacen), id)

    expect(scribe.n).toBe(0)
    expect((await gastos(id)).filter((g) => g.proveedor === "elevenlabs")).toEqual([])
    const { rows } = await pool.query<{ ubicacion: unknown }>(
      "select ubicacion from public.afirmaciones where material_id = $1",
      [id],
    )
    expect(rows.map((r) => r.ubicacion)).toEqual([{ segundo: 0, pista: "voz" }])
    expect((await material(id)).estado).toBe("listo")
  })

  it("fails an audio where Scribe hears nothing", async () => {
    const almacen = almacenEnMemoria()
    simularClaude()
    simularScribe("spa", [])
    const id = await crearMaterial(almacen, {
      tipo: "audio",
      archivo: { extension: "mp3", datos: await audioDePrueba() },
    })

    await procesarMaterial(await deps(almacen), id)

    expect(await material(id)).toMatchObject({ estado: "fallido", motivo_fallo: "No encontré texto en el archivo." })
  })

  it("reads a reel on two tracks aligned by second, in Spanish of Chile", async () => {
    const almacen = almacenEnMemoria()
    const claude = simularClaude({ lectura: PANTALLA })
    simularScribe("spa", HABLA)
    const id = await crearMaterial(almacen, {
      tipo: "video",
      leerPantalla: true,
      origen_url: "https://www.instagram.com/reel/xyz/",
      archivo: { extension: "mp4", tipo: "video/mp4", datos: await fixture("reel-subtitulado.mp4") },
    })

    await procesarMaterial(
      await deps(almacen, {
        fetch: async () => {
          throw new Error("el link de un video nunca se abre")
        },
      }),
      id,
    )

    const guardado = texto(almacen, id, "texto-original.txt") ?? ""
    expect(guardado).toContain("[0:00 habla] Hola, soy Coni.")
    expect(guardado).toContain("[0:12 habla] Hablemos de límites.")
    expect(guardado).toContain("[0:00 pantalla] Hola soy Coni")
    expect(guardado).toContain("[0:02 pantalla] Hablemos de limites")
    expect(guardado).toContain("[0:05 pantalla] Gracias por ver")
    expect(guardado.indexOf("[0:00 habla]")).toBeLessThan(guardado.indexOf("[0:00 pantalla]"))
    expect(claude.visiones).toHaveLength(1)
    expect(claude.visiones[0]?.length).toBeLessThanOrEqual(4)
    const filas = await gastos(id)
    expect(filas.find((g) => g.paso === "pantalla")).toMatchObject({
      proveedor: "anthropic",
      estado: "confirmado",
      real: COSTO_CLAUDE_SONNET,
    })
    expect(filas.find((g) => g.paso === "transcripcion")).toMatchObject({
      proveedor: "elevenlabs",
      estado: "confirmado",
    })
    const fila = await material(id)
    expect(fila).toMatchObject({ estado: "listo", idioma_original: "es" })
  })

  it("keeps going with the screen text when the video has no audio stream, without calling Scribe", async () => {
    const almacen = almacenEnMemoria()
    simularClaude({ lectura: PANTALLA })
    const scribe = simularScribe("spa", HABLA)
    const sinAudio = await conFfmpeg(
      ffmpeg,
      ["-i", "entrada.mp4", "-an", "-c:v", "copy"],
      "salida.mp4",
      await fixture("reel-subtitulado.mp4"),
    )
    const id = await crearMaterial(almacen, { tipo: "video", archivo: { extension: "mp4", datos: sinAudio } })

    await procesarMaterial(await deps(almacen), id)

    expect(scribe.n).toBe(0)
    const guardado = texto(almacen, id, "texto-original.txt") ?? ""
    expect(guardado).not.toContain("habla]")
    expect(guardado).toContain("[0:00 pantalla] Hola soy Coni")
    expect((await material(id)).estado).toBe("listo")
  })

  it("keeps going with the screen text when Scribe hears only music", async () => {
    const almacen = almacenEnMemoria()
    simularClaude({ lectura: PANTALLA })
    const scribe = simularScribe("spa", [])
    const id = await crearMaterial(almacen, {
      tipo: "video",
      archivo: { extension: "mp4", datos: await fixture("reel-subtitulado.mp4") },
    })

    await procesarMaterial(await deps(almacen), id)

    expect(scribe.n).toBe(1)
    expect(texto(almacen, id, "texto-original.txt")).not.toContain("habla]")
    expect((await material(id)).estado).toBe("listo")
  })

  it("keeps going with the voice when the screen has no text", async () => {
    const almacen = almacenEnMemoria()
    simularClaude({ lectura: () => "" })
    simularScribe("spa", HABLA)
    const id = await crearMaterial(almacen, {
      tipo: "video",
      leerPantalla: true,
      archivo: { extension: "mp4", datos: await fixture("reel-subtitulado.mp4") },
    })

    await procesarMaterial(await deps(almacen), id)

    const guardado = texto(almacen, id, "texto-original.txt") ?? ""
    expect(guardado).toContain("habla]")
    expect(guardado).not.toContain("pantalla]")
    expect((await material(id)).estado).toBe("listo")
  })

  it("fails when the video has neither voice nor on-screen text", async () => {
    const almacen = almacenEnMemoria()
    simularClaude({ lectura: () => "" })
    simularScribe("spa", [])
    const id = await crearMaterial(almacen, {
      tipo: "video",
      archivo: { extension: "mp4", datos: await fixture("reel-subtitulado.mp4") },
    })

    const resultado = await procesarMaterial(await deps(almacen), id)

    expect(resultado).toEqual({ resultado: "fallido", motivo: SIN_VOZ_NI_TEXTO })
    expect(await material(id)).toMatchObject({ estado: "fallido", motivo_fallo: SIN_VOZ_NI_TEXTO })
  })

  it("keeps an English reel as it was said, with its language and no translation", async () => {
    const almacen = almacenEnMemoria()
    const claude = simularClaude({ lectura: () => "", idioma: "en" })
    simularScribe("eng", [
      ["Desire", 0.5],
      ["changes", 1],
      ["over", 1.5],
      ["time.", 2],
    ])
    const id = await crearMaterial(almacen, {
      tipo: "video",
      archivo: { extension: "mp4", datos: await fixture("reel-subtitulado.mp4") },
    })

    await procesarMaterial(await deps(almacen), id)

    expect(claude.adaptaciones).toEqual([])
    expect(texto(almacen, id, "texto-original.txt")).toBe("[0:00 habla] Desire changes over time.")
    expect(texto(almacen, id, "texto.txt")).toBeUndefined()
    expect((await material(id)).idioma_original).toBe("en")
  })

  it("does not pay transcription or vision again after a crash", async () => {
    const almacen = almacenEnMemoria()
    const caida = simularClaude({ lectura: PANTALLA, afirmacionesFallanDesde: 1 })
    const scribe = simularScribe("spa", HABLA)
    const id = await crearMaterial(almacen, {
      tipo: "video",
      leerPantalla: true,
      archivo: { extension: "mp4", datos: await fixture("reel-subtitulado.mp4") },
    })
    await expect(procesarMaterial(await deps(almacen, { corrida: "run_a" }), id)).rejects.toThrow()
    expect(caida.visiones).toHaveLength(1)

    const sana = simularClaude({ lectura: PANTALLA })
    await procesarMaterial(await deps(almacen, { corrida: "run_a" }), id)

    expect(scribe.n).toBe(1)
    expect(sana.visiones).toEqual([])
    const filas = await gastos(id)
    expect(filas.filter((g) => g.paso === "transcripcion")).toHaveLength(1)
    expect(filas.filter((g) => g.paso === "pantalla")).toHaveLength(1)
    expect((await material(id)).estado).toBe("listo")
  })

  it("does not read the screen of a video that talks, and reads it later without paying Scribe again", async () => {
    const almacen = almacenEnMemoria()
    const claude = simularClaude({ lectura: PANTALLA })
    const scribe = simularScribe("spa", HABLA)
    const id = await crearMaterial(almacen, {
      tipo: "video",
      archivo: { extension: "mp4", datos: await fixture("reel-subtitulado.mp4") },
    })
    await procesarMaterial(await deps(almacen), id)
    expect(claude.visiones).toEqual([])
    expect(texto(almacen, id, "texto-original.txt")).not.toContain("pantalla]")

    await como(comoConi, async (c) => {
      await c.query("select public.pedir_lectura_de_pantalla($1)", [id])
      await c.query("commit")
    })
    await procesarMaterial(await deps(almacen, { corrida: "run_b" }), id)

    expect(claude.visiones).toHaveLength(1)
    expect(scribe.n).toBe(1)
    expect(texto(almacen, id, "texto-original.txt")).toContain("[0:00 pantalla] Hola soy Coni")
    expect((await material(id)).estado).toBe("listo")
  })

  describe("when the screen of a long video takes most of a run", () => {
    /** Every run spends `minutos` before the screen: here, downloading the video. */
    function conReloj(minutos: number) {
      const base = almacenEnMemoria()
      let reloj = Date.now()
      const seguidos: string[] = []
      const almacen = {
        ...base,
        async bajarAArchivo(clave: string, ruta: string) {
          await base.bajarAArchivo(clave, ruta)
          reloj += minutos * 60_000
        },
      }
      const correr = async (id: string, corrida: string) =>
        procesarMaterial(
          await deps(almacen, {
            corrida,
            ahora: () => new Date(reloj).toISOString(),
            seguir: async () => {
              seguidos.push(corrida)
            },
          }),
          id,
        )
      return { almacen, correr, seguidos }
    }

    const reel = async () => ({ extension: "mp4", datos: await fixture("reel-subtitulado.mp4") })

    it("leaves the screen to a fresh run when this one paid the transcription and has under 20 minutes", async () => {
      const { almacen, correr, seguidos } = conReloj(6)
      const claude = simularClaude({ lectura: PANTALLA })
      const scribe = simularScribe("spa", HABLA)
      const id = await crearMaterial(almacen, { tipo: "video", leerPantalla: true, archivo: await reel() })

      expect(await correr(id, "run_a")).toEqual({ resultado: "sigue" })
      expect(claude.visiones).toEqual([])
      expect(await correr(id, "run_b")).toEqual({ resultado: "listo" })

      expect(claude.visiones).toHaveLength(1)
      expect(scribe.n).toBe(1)
      expect(seguidos).toEqual(["run_a"])
    })

    it("ends with a reason, not another run, when a fresh run has no time for one group", async () => {
      const { almacen, correr, seguidos } = conReloj(21)
      const claude = simularClaude({ lectura: PANTALLA })
      simularScribe("spa", HABLA)
      const id = await crearMaterial(almacen, { tipo: "video", leerPantalla: true, archivo: await reel() })

      expect(await correr(id, "run_a")).toEqual({ resultado: "sigue" })
      expect(await correr(id, "run_b")).toEqual({ resultado: "fallido", motivo: MOTIVO_PANTALLA_SIN_TIEMPO })

      expect(claude.visiones).toEqual([])
      expect(seguidos).toEqual(["run_a"])
      expect(await material(id)).toMatchObject({ estado: "fallido", motivo_fallo: MOTIVO_PANTALLA_SIN_TIEMPO })
    })

    it("keeps the ideas of the speech when the screen she asked for later cannot be read", async () => {
      const { almacen, correr, seguidos } = conReloj(21)
      const claude = simularClaude({ lectura: PANTALLA })
      simularScribe("spa", HABLA)
      const id = await crearMaterial(almacen, { tipo: "video", archivo: await reel() })
      expect(await correr(id, "run_a")).toEqual({ resultado: "sigue" })
      expect(await correr(id, "run_b")).toEqual({ resultado: "listo" })
      const gastado = await gastos(id)
      await como(comoConi, async (c) => {
        await c.query("select public.pedir_lectura_de_pantalla($1)", [id])
        await c.query("commit")
      })

      // The first run finds out that the screen does not fit; the next one puts the ideas back.
      expect(await correr(id, "run_c")).toEqual({ resultado: "sigue" })
      expect(await correr(id, "run_d")).toEqual({ resultado: "listo" })

      expect(seguidos).toEqual(["run_a", "run_c"])
      expect(claude.visiones).toEqual([])
      expect(await gastos(id)).toEqual(gastado)
      const { rows } = await pool.query(
        `select m.estado, m.leer_pantalla, m.motivo_fallo, count(a.id)::int as ideas
           from public.materiales m left join public.afirmaciones a on a.material_id = m.id
          where m.id = $1 group by m.id`,
        [id],
      )
      expect(rows).toEqual([{ estado: "listo", leer_pantalla: false, motivo_fallo: null, ideas: 1 }])
    })
  })

  describe("when taking the frames out of a video takes too long", () => {
    it("ends with the same reason as running out of time", async () => {
      const almacen = almacenEnMemoria()
      const claude = simularClaude({ lectura: PANTALLA })
      simularScribe("spa", HABLA)
      const id = await crearMaterial(almacen, {
        tipo: "video",
        leerPantalla: true,
        archivo: { extension: "mp4", datos: await fixture("reel-subtitulado.mp4") },
      })
      espera.corta = true

      const resultado = await procesarMaterial(await deps(almacen), id)

      expect(resultado).toEqual({ resultado: "fallido", motivo: MOTIVO_PANTALLA_SIN_TIEMPO })
      expect(claude.visiones).toEqual([])
    })

    it("keeps the ideas of the speech when she asked for the screen later", async () => {
      const almacen = almacenEnMemoria()
      simularClaude({ lectura: PANTALLA })
      simularScribe("spa", HABLA)
      const id = await crearMaterial(almacen, {
        tipo: "video",
        archivo: { extension: "mp4", datos: await fixture("reel-subtitulado.mp4") },
      })
      await procesarMaterial(await deps(almacen), id)
      const gastado = await gastos(id)
      await como(comoConi, async (c) => {
        await c.query("select public.pedir_lectura_de_pantalla($1)", [id])
        await c.query("commit")
      })
      espera.corta = true

      expect(await procesarMaterial(await deps(almacen), id)).toEqual({ resultado: "listo" })

      expect(await gastos(id)).toEqual(gastado)
      const { rows } = await pool.query(
        `select m.leer_pantalla, count(a.id)::int as ideas
           from public.materiales m left join public.afirmaciones a on a.material_id = m.id
          where m.id = $1 group by m.id`,
        [id],
      )
      expect(rows).toEqual([{ leer_pantalla: false, ideas: 1 }])
    })
  })

  it.each(["cortada", "otros ids"] as const)(
    "keeps the ideas of the speech when Claude's reading of the screen is useless but billed (%s), and pays it once",
    async (lecturaRota) => {
      const almacen = almacenEnMemoria()
      simularClaude()
      simularScribe("spa", HABLA)
      const id = await crearMaterial(almacen, {
        tipo: "video",
        archivo: { extension: "mp4", datos: await fixture("reel-subtitulado.mp4") },
      })
      const comoElla = (sql: string) =>
        como(comoConi, async (c) => {
          await c.query(sql, [id])
          await c.query("commit")
        })
      await procesarMaterial(await deps(almacen), id)
      const antes = await gastos(id)
      await comoElla("select public.pedir_lectura_de_pantalla($1)")
      const rota = simularClaude({ lecturaRota })

      expect(await procesarMaterial(await deps(almacen), id)).toEqual({ resultado: "listo" })

      const cobrado = [
        ...antes,
        { proveedor: "anthropic", paso: "pantalla", estado: "confirmado", real: COSTO_CLAUDE_SONNET },
      ]
      expect(await gastos(id)).toEqual(cobrado)
      const { rows } = await pool.query(
        `select m.leer_pantalla, count(a.id)::int as ideas
           from public.materiales m left join public.afirmaciones a on a.material_id = m.id
          where m.id = $1 group by m.id`,
        [id],
      )
      expect(rows).toEqual([{ leer_pantalla: false, ideas: 1 }])

      await comoElla("select public.reprocesar_material($1)")
      expect(await procesarMaterial(await deps(almacen), id)).toEqual({ resultado: "listo" })
      expect(rota.total).toBe(1)
      expect(await gastos(id)).toEqual(cobrado)
    },
  )

  it("remembers that the screen of a silent video was already read", async () => {
    const almacen = almacenEnMemoria()
    simularClaude({ lectura: PANTALLA })
    simularScribe("spa", [])
    const id = await crearMaterial(almacen, {
      tipo: "video",
      archivo: { extension: "mp4", datos: await fixture("reel-subtitulado.mp4") },
    })
    await procesarMaterial(await deps(almacen), id)
    const { rows } = await pool.query("select leer_pantalla from public.materiales where id = $1", [id])
    expect(rows).toEqual([{ leer_pantalla: true }])
  })

  it("reads 45 images in three groups", async () => {
    const base = almacenEnMemoria()
    const sucesos: string[] = []
    const almacen = {
      ...base,
      async bajar(clave: string) {
        if (clave.endsWith(".jpg")) sucesos.push("baja")
        return base.bajar(clave)
      },
    }
    const claude = simularClaude({
      lectura: (id) => {
        if (Number(id) % 20 === 1) sucesos.push("lee")
        return PANTALLA(id)
      },
    })
    const jpg = await conFfmpeg(
      ffmpeg,
      ["-i", "entrada.mp4", "-frames:v", "1"],
      "salida.jpg",
      await fixture("reel-subtitulado.mp4"),
    )
    const archivos = Array.from({ length: 45 }, () => ({ extension: "jpg", datos: jpg }))
    const id = await crearMaterial(almacen, { tipo: "imagen", archivos })
    await procesarMaterial(await deps(almacen), id)
    expect(claude.visiones.map((v) => v.length)).toEqual([20, 20, 5])
    // Only one group sits in memory at a time.
    const grupo = (n: number) => [...Array.from({ length: n }, () => "baja"), "lee"]
    expect(sucesos).toEqual([...grupo(20), ...grupo(20), ...grupo(5)])
  })

  it("reads at most 200 screens of a video that changes every second", async () => {
    const almacen = almacenEnMemoria()
    const claude = simularClaude({ lectura: (id) => `pantalla ${id}` })
    const ruido = await conFfmpeg(
      ffmpeg,
      ["-f", "lavfi", "-i", "nullsrc=s=36x64:r=1:d=215,geq=lum='random(1)*255':cb=128:cr=128", "-c:v", "libx264"],
      "salida.mp4",
    )
    const id = await crearMaterial(almacen, { tipo: "video", archivo: { extension: "mp4", datos: ruido } })

    await procesarMaterial(await deps(almacen), id)

    const leidas = claude.visiones.flat().map(Number)
    expect(claude.visiones).toHaveLength(10)
    expect(leidas.length).toBeGreaterThan(180)
    expect(leidas.length).toBeLessThanOrEqual(200)
    expect(leidas[0]).toBe(0)
    expect(leidas.at(-1)).toBe(214)
  }, 90_000)

  it("streams the original to disk, never whole into memory, and leaves no temporary folder when a step fails", async () => {
    const base = almacenEnMemoria()
    simularScribe("spa", [])
    const temporal = await mkdtemp(join(tmpdir(), "procesar-temporal-"))
    vi.stubEnv("TMPDIR", temporal)
    try {
      const rutas: string[] = []
      const almacen = {
        ...base,
        async bajar(clave: string) {
          if (clave.includes("/original")) throw new Error("El original se leyó entero en memoria.")
          return base.bajar(clave)
        },
        async bajarAArchivo(clave: string, ruta: string) {
          rutas.push(ruta)
          await base.bajarAArchivo(clave, ruta)
        },
      }
      const id = await crearMaterial(base, {
        tipo: "video",
        archivo: { extension: "mp4", datos: await fixture("reel-subtitulado.mp4") },
      })
      const rotas = simularClaude({
        lectura: () => {
          throw new Error("se cayó la lectura")
        },
      })

      await expect(procesarMaterial(await deps(almacen), id)).rejects.toThrow()

      expect(rotas.visiones).toHaveLength(1)
      expect(rutas).toHaveLength(1)
      expect(rutas[0]?.startsWith(temporal)).toBe(true)
      expect(await readdir(temporal)).toEqual([])
    } finally {
      vi.unstubAllEnvs()
      await rm(temporal, { recursive: true, force: true })
    }
  })

  it("transcribes the video of a post and puts the pasted text first", async () => {
    const almacen = almacenEnMemoria()
    simularClaude()
    simularScribe("spa", HABLA)
    const id = await crearMaterial(almacen, {
      tipo: "post",
      texto_pegado: "Pie del post sobre límites en la pareja.",
      archivo: { extension: "mp4", datos: await fixture("reel-subtitulado.mp4") },
    })

    await procesarMaterial(await deps(almacen), id)

    const guardado = texto(almacen, id, "texto-original.txt") ?? ""
    expect(guardado.startsWith("Pie del post sobre límites en la pareja.")).toBe(true)
    expect(guardado).toContain("[0:12 habla] Hablemos de límites.")
    expect(guardado).not.toContain("pantalla]")
  })
})

describe.skipIf(!FFMPEG)("imágenes (necesitan ffmpeg)", () => {
  const ffmpeg = FFMPEG ?? "ffmpeg"

  async function imagen(formato: "png" | "jpg", color: string): Promise<Uint8Array> {
    return conFfmpeg(
      ffmpeg,
      ["-f", "lavfi", "-i", `color=c=${color}:s=64x64:d=1`, "-frames:v", "1"],
      `salida.${formato}`,
    )
  }

  it("converts PNG and WebP to JPEG and reads each image in upload order, keeping the numbers", async () => {
    const almacen = almacenEnMemoria()
    const claude = simularClaude({ lectura: (id) => `texto de la imagen ${id}` })
    const id = await crearMaterial(almacen, {
      tipo: "imagen",
      archivos: [
        { extension: "png", tipo: "image/png", datos: await imagen("png", "red") },
        { extension: "jpg", tipo: "image/jpeg", datos: await imagen("jpg", "blue") },
        { extension: "webp", tipo: "image/webp", datos: WEBP_1X1 },
      ],
    })

    await procesarMaterial(await deps(almacen), id)

    expect(claude.visiones).toEqual([["1", "2", "3"]])
    expect(texto(almacen, id, "texto-original.txt")).toBe(
      "[imagen 1] texto de la imagen 1\n[imagen 2] texto de la imagen 2\n[imagen 3] texto de la imagen 3",
    )
    const filas = await gastos(id)
    expect(filas.find((g) => g.paso === "imagen")).toMatchObject({ proveedor: "anthropic", estado: "confirmado" })
    expect((await material(id)).estado).toBe("listo")
  })

  it("fails when no image has text", async () => {
    const almacen = almacenEnMemoria()
    simularClaude({ lectura: () => "" })
    const id = await crearMaterial(almacen, {
      tipo: "imagen",
      archivos: [{ extension: "png", datos: await imagen("png", "red") }],
    })

    await procesarMaterial(await deps(almacen), id)

    expect(await material(id)).toMatchObject({ estado: "fallido", motivo_fallo: "No encontré texto en el archivo." })
  })

  it("reads the single file of an image material that has no list of files", async () => {
    const almacen = almacenEnMemoria()
    const claude = simularClaude()
    const id = await crearMaterial(almacen, {
      tipo: "imagen",
      origen_url: "https://www.instagram.com/p/abc/",
      archivo: { extension: "png", datos: await imagen("png", "red") },
    })

    await procesarMaterial(await deps(almacen), id)

    expect(claude.visiones).toEqual([["1"]])
  })
})
