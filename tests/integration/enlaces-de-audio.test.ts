import { randomUUID } from "node:crypto"
import type { SupabaseClient } from "@supabase/supabase-js"
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { confirmarMaterial, crearMaterial, type DepsSubir } from "@/lib/acciones/biblioteca"
import { ERROR_GENERICO } from "@/lib/acciones/resultado"
import { FALTA_EL_EPISODIO } from "@/lib/dominio/biblioteca/subir"
import { almacenEnMemoria } from "@/lib/proveedores/almacen"
import type { EpisodioDePodcast } from "@/lib/proveedores/podcasts"
import type { Database } from "@/lib/supabase/database.types"
import { como, comoPostgres, fallaCon, pool } from "./db"
import { clienteDeConi } from "./sesion-coni"
import { borrarSembrado, sembrarAutor } from "./siembra-biblioteca"

const creados: string[] = []
const disparados: string[] = []
const almacen = almacenEnMemoria()
let coni: SupabaseClient<Database>
let autor = ""
let guid = ""

const episodio = (): EpisodioDePodcast => ({
  podcastId: "12",
  podcast: "Psicología al desnudo",
  guid,
  nombre: "Amor infiel",
  publicado: "2020-08-11T14:46:45.000Z",
  segundos: 1166,
  audioUrl: "https://a.test/viejo.mp3",
  tipo: "audio",
})
const enlaces = {
  episodio: vi.fn(async () => episodio()),
  audio: vi.fn(
    async (url: string): ReturnType<DepsSubir["enlaces"]["audio"]> => ({
      tipo: "video",
      audioUrl: `${url}?directo`,
      bytes: 9,
      nombre: "Charla",
    }),
  ),
}
const deps = (): DepsSubir => ({
  db: coni,
  almacen,
  enlaces,
  disparar: { material: async (id) => void disparados.push(id), materialDeLote: async () => {} },
  nuevoId: () => {
    const id = randomUUID()
    creados.push(id)
    return id
  },
})

const APPLE = "https://podcasts.apple.com/cl/podcast/x/id12?i=5"
const SPOTIFY = "https://open.spotify.com/episode/abc"
const entrada = (url: string, extra = {}) => ({
  autorId: autor,
  rol: "referente",
  declaracion: true,
  tipo: "link",
  titulo: "",
  url,
  archivos: [],
  ...extra,
})
const delPodcast = (url: string, extra = {}) => entrada(url, { episodio: { podcastId: "12", guid }, ...extra })

async function crear(datos: unknown): Promise<string> {
  const r = await crearMaterial(deps(), datos)
  if (!r.ok || r.estado !== "creado") throw new Error(`No se creó: ${JSON.stringify(r)}`)
  expect(r.subidas).toEqual([])
  return r.materialId
}
const fila = async (id: string) =>
  (await pool.query("select * from public.materiales where id = $1", [id])).rows[0] as Record<string, unknown>

beforeAll(async () => {
  coni = await clienteDeConi()
  autor = await sembrarAutor(`Autora ${randomUUID().slice(0, 8)}`)
})
beforeEach(() => {
  guid = `g-${randomUUID()}`
  vi.clearAllMocks()
  disparados.length = 0
})
afterEach(async () => {
  await pool.query("delete from public.materiales where id = any($1::uuid[])", [creados.splice(0)])
})
afterAll(async () => {
  await borrarSembrado([], [], [autor])
  await pool.end()
})

describe("crear un material desde un enlace de audio", () => {
  it("keeps an episode as an audio with its name, its podcast and her link, and starts it without a file", async () => {
    const id = await crear(delPodcast(APPLE))

    expect(enlaces.episodio).toHaveBeenCalledWith({ podcastId: "12", guid })
    expect(await fila(id)).toMatchObject({
      tipo: "audio",
      titulo: "Amor infiel",
      origen_url: APPLE,
      audio_url: "https://a.test/viejo.mp3",
      archivo_clave: null,
      enlace_normalizado: `podcast:12:${guid}`,
      podcast: {
        nombre: "Psicología al desnudo",
        episodio: "Amor infiel",
        publicado: "2020-08-11T14:46:45.000Z",
        segundos: 1166,
      },
    })
    expect(await confirmarMaterial(deps(), id)).toEqual({ ok: true })
    expect(disparados).toEqual([id])
  })

  it("knows the same episode from Spotify, and takes it anyway when she says so", async () => {
    await confirmarMaterial(deps(), await crear(delPodcast(APPLE)))

    expect(await crearMaterial(deps(), delPodcast(SPOTIFY))).toMatchObject({ ok: true, estado: "repetido" })
    await crear(delPodcast(SPOTIFY, { subirIgual: true, titulo: "Mi título" }))
  })

  it("offers «Subir igual» for a link whose run already failed, as the notice of that run tells her", async () => {
    const id = await crear(delPodcast(APPLE))
    await confirmarMaterial(deps(), id)
    await pool.query("update public.materiales set estado = 'fallido' where id = $1", [id])
    expect(await crearMaterial(deps(), delPodcast(APPLE))).toMatchObject({ ok: true, estado: "repetido" })
  })

  it("keeps a direct link as what the site says it is", async () => {
    const url = `https://a.test/${guid}`
    const id = await crear(entrada(url, { esAudio: true, leerPantalla: true }))

    expect(await fila(id)).toMatchObject({
      tipo: "video",
      titulo: "Charla",
      origen_url: url,
      audio_url: `${url}?directo`,
      enlace_normalizado: `a.test/${guid}`,
      podcast: null,
      leer_pantalla: true,
    })
  })

  it("keeps a link that turned into a page as a page", async () => {
    enlaces.audio.mockResolvedValueOnce(null)
    const id = await crear(entrada(`https://a.test/${guid}`, { esAudio: true }))
    expect(await fila(id)).toMatchObject({ tipo: "link", audio_url: null })
  })

  it("refuses a podcast link without its episode, before asking anyone", async () => {
    expect(await crearMaterial(deps(), entrada(SPOTIFY))).toEqual({ ok: false, error: FALTA_EL_EPISODIO })
    expect(enlaces.episodio).not.toHaveBeenCalled()
  })

  it("creates nothing when the directory fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {})
    enlaces.episodio.mockRejectedValueOnce(new Error("HTTP 503"))
    expect(await crearMaterial(deps(), delPodcast(APPLE))).toEqual({ ok: false, error: ERROR_GENERICO })
    expect(creados).toEqual([])
  })
})

describe("materiales.audio_url", () => {
  it.each([
    ["a page", "link", "https://a.test/x.mp3"],
    ["another protocol", "audio", "file:///etc/passwd"],
  ])("is refused on %s", async (_, tipo, url) => {
    await como(comoPostgres, async (c) => {
      const sql = `insert into public.materiales (tipo, autor_id, rol, origen_url, audio_url, declaracion_sin_pacientes_en, subido_por)
        select '${tipo}', '${autor}', 'referente', 'https://a.test', '${url}', now(), subido_por from public.materiales limit 1`
      const conUno = sql.replace("subido_por from public.materiales limit 1", "(select id from auth.users limit 1)")
      expect((await fallaCon(c, conUno)).message).toContain("materiales_audio_de_enlace")
    })
  })
})
