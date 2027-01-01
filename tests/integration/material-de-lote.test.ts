import { randomUUID } from "node:crypto"
import { inspect } from "node:util"
import type { SupabaseClient } from "@supabase/supabase-js"
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest"
import {
  buscarRepetidos,
  confirmarMaterial,
  crearLote,
  crearMaterial,
  type DepsSubir,
  reintentarMaterial,
} from "@/lib/acciones/biblioteca"
import { ERROR_GENERICO } from "@/lib/acciones/resultado"
import { YA_LO_SUBISTE } from "@/lib/dominio/biblioteca/subir"
import { almacenEnMemoria } from "@/lib/proveedores/almacen"
import type { Database } from "@/lib/supabase/database.types"
import { pool } from "./db"
import { clienteDeConi } from "./sesion-coni"
import { borrarSembrado, sembrarAutor } from "./siembra-biblioteca"
import { SIN_ENLACES } from "./sin-enlaces"

type Db = SupabaseClient<Database>

const almacen = almacenEnMemoria()
const creados: string[] = []
const solos: string[] = []
const deLote: string[] = []
let coni: Db
let autor = ""

const deps = (): DepsSubir => ({
  enlaces: SIN_ENLACES,
  db: coni,
  almacen,
  disparar: {
    material: async (id) => void solos.push(id),
    materialDeLote: async (id) => void deLote.push(id),
  },
  nuevoId: () => {
    const id = randomUUID()
    creados.push(id)
    return id
  },
})

const huella = () => (randomUUID() + randomUUID()).replaceAll("-", "")
const base = () => ({ autorId: autor, rol: "referente", declaracion: true })
const pdf = (h: string, extra = {}) => ({
  ...base(),
  tipo: "documento",
  titulo: "Lote 8a",
  archivos: [{ nombre: "a.pdf", tamano: 3, huella: h }],
  ...extra,
})
const fotos = (huellas: string[]) => ({
  ...base(),
  tipo: "imagen",
  titulo: "Fotos 8a",
  archivos: huellas.map((h, i) => ({ nombre: `${i}.jpg`, tamano: 3, huella: h })),
})

async function crear(entrada: unknown): Promise<string> {
  const r = await crearMaterial(deps(), entrada)
  if (!r.ok || r.estado !== "creado") throw new Error(`No se creó: ${JSON.stringify(r)}`)
  for (const { url } of r.subidas) almacen.simularSubida(url, new Uint8Array([1, 2, 3]))
  return r.materialId
}

async function subir(entrada: unknown): Promise<string> {
  const id = await crear(entrada)
  expect(await confirmarMaterial(deps(), id)).toEqual({ ok: true })
  return id
}

const existe = async (id: string) =>
  ((await pool.query("select 1 from public.materiales where id = $1", [id])).rowCount ?? 0) > 0

const LOTE = () => ({
  autorId: autor,
  fuenteId: null,
  rol: "referente" as const,
  declaracion: true as const,
  archivos: 2,
  repetidos: 0,
  estimado: {
    min: 0.01,
    max: 0.5,
    desglose: { audio: { min: 0, max: 0 }, documentos: { min: 0.01, max: 0.5 }, imagenes: { min: 0, max: 0 } },
  },
})

beforeAll(async () => {
  vi.stubEnv("SUBIR_CARPETA_ABIERTA", undefined)
  coni = await clienteDeConi()
  autor = await sembrarAutor(`Autora de lote ${randomUUID().slice(0, 8)}`)
})
afterEach(async () => {
  solos.length = 0
  deLote.length = 0
  await pool.query("delete from public.materiales where id = any($1::uuid[])", [creados.splice(0)])
})
afterAll(async () => {
  vi.unstubAllEnvs()
  await pool.query("delete from public.lotes where autor_id = $1", [autor])
  await borrarSembrado([], [], [autor])
  await pool.end()
})

describe("un material de una carpeta", () => {
  it("belongs to its batch and starts in the batch's own task", async () => {
    const lote = await crearLote({ db: coni }, LOTE())
    if (!lote.ok) throw new Error(lote.error)
    const id = await subir(pdf(huella(), { loteId: lote.loteId }))
    expect(deLote).toEqual([id])
    expect(solos).toEqual([])
  })

  it("refuses a batch, and a material in one, while the folder screen is closed; a single upload goes on", async () => {
    const lote = await crearLote({ db: coni }, LOTE())
    if (!lote.ok) throw new Error(lote.error)
    vi.stubEnv("SUBIR_CARPETA_ABIERTA", "0")
    try {
      const cerrada = { ok: false, error: "Subir una carpeta todavía no está disponible." }
      expect(await crearLote({ db: coni }, LOTE())).toEqual(cerrada)
      expect(await crearMaterial(deps(), pdf(huella(), { loteId: lote.loteId }))).toEqual(cerrada)
      const suelto = await subir(pdf(huella()))
      expect(solos).toEqual([suelto])
    } finally {
      vi.stubEnv("SUBIR_CARPETA_ABIERTA", undefined)
    }
  })

  it("says the folder is the problem when its batch is gone, not the author", async () => {
    expect(await crearMaterial(deps(), pdf(huella(), { loteId: randomUUID() }))).toEqual({
      ok: false,
      error: "No encontré el registro de esta carpeta. Elígela de nuevo.",
    })
    expect(await crearMaterial(deps(), pdf(huella(), { autorId: randomUUID() }))).toEqual({
      ok: false,
      error: "Ese autor ya no existe. Elígelo de nuevo.",
    })
  })

  it("logs a refused row by its code, never with what the row says", async () => {
    const consola = vi.spyOn(console, "error").mockImplementation(() => {})
    try {
      const lote = LOTE()
      const alReves = { ...lote, estimado: { ...lote.estimado, min: 2, max: 1 } }
      // The database really answers with the row: it is the log that must not carry it.
      const { error } = await coni.rpc("crear_lote", {
        p_autor: autor,
        p_rol: lote.rol,
        p_declaracion: true,
        p_archivos: 2,
        p_repetidos: 0,
        p_min: 2,
        p_max: 1,
        p_desglose: lote.estimado.desglose,
      })
      expect(error?.details).toContain("Failing row contains")
      expect(await crearLote({ db: coni }, alReves)).toEqual({ ok: false, error: ERROR_GENERICO })
      const registrado = inspect(consola.mock.calls, { depth: null })
      expect(registrado).toContain("23514")
      expect(registrado).not.toContain("Failing row")
    } finally {
      consola.mockRestore()
    }
  })
})

describe("repetidos", () => {
  it("answers the one already there, and lets it in with Subir igual", async () => {
    const h = huella()
    const primero = await subir(pdf(h))
    const otra = await crearMaterial(deps(), pdf(h))
    expect(otra).toMatchObject({ ok: true, estado: "repetido", repetidos: [{ material_id: primero, huella: h }] })
    await subir(pdf(h, { subirIgual: true }))
    expect(await buscarRepetidos({ db: coni }, { huellas: [h, huella()] })).toMatchObject({
      ok: true,
      repetidos: [{ huella: h }, { huella: h }],
    })
  })

  it("does not count an upload that was never confirmed", async () => {
    const h = huella()
    await crear(pdf(h))
    await subir(pdf(h))
  })

  it("says it is already there on Reintentar, and keeps the copy", async () => {
    const h = huella()
    const sinConfirmar = await crear(pdf(h))
    expect((await coni.rpc("marcar_disparo_fallido", { p_id: sinConfirmar })).error).toBeNull()
    await subir(pdf(h))
    const respuesta = await reintentarMaterial(
      { db: coni, almacen, disparar: deps().disparar, nuevoId: randomUUID },
      sinConfirmar,
    )
    expect(respuesta).toEqual({ ok: false, error: YA_LO_SUBISTE })
    expect(await existe(sinConfirmar)).toBe(true)
  })

  it("finds the same YouTube video written in another way", async () => {
    const video = randomUUID().replaceAll("-", "").slice(0, 11)
    const link = (url: string) => ({
      ...base(),
      tipo: "link",
      url,
      textoPegado: "0:000 segundosHola a todos.\n0:055 segundosHoy hablamos de deseo.",
      archivos: [],
    })
    await subir(link(`https://youtu.be/${video}`))
    expect(await crearMaterial(deps(), link(`https://www.youtube.com/watch?v=${video}&t=30s`))).toMatchObject({
      estado: "repetido",
    })
  })

  it("compares images one by one", async () => {
    const [a, b, c] = [huella(), huella(), huella()]
    await subir(fotos([a, b]))
    expect(await crearMaterial(deps(), fotos([b, c]))).toMatchObject({ estado: "repetido", repetidos: [{ huella: b }] })
    await subir(fotos([c]))
  })

  it("keeps one of two confirmed at the same time and deletes the other with its files", async () => {
    const h = huella()
    const [uno, dos] = [await crear(pdf(h)), await crear(pdf(h))]
    const respuestas = await Promise.all([confirmarMaterial(deps(), uno), confirmarMaterial(deps(), dos)])
    expect(respuestas.filter((r) => r.ok)).toHaveLength(1)
    expect(respuestas.find((r) => !r.ok)).toEqual({ ok: false, error: YA_LO_SUBISTE })
    const [vive, muere] = respuestas[0]?.ok ? [uno, dos] : [dos, uno]
    expect([await existe(vive), await existe(muere)]).toEqual([true, false])
    expect(await almacen.listar(`materiales/${muere}/`)).toEqual([])
    expect(solos).toEqual([vive])
  })

  it("restores a deleted material whose file was uploaded again", async () => {
    const h = huella()
    const primero = await subir(pdf(h))
    const marcar = (borrar: boolean) => coni.rpc("marcar_material_para_borrar", { p_id: primero, p_borrar: borrar })
    expect((await marcar(true)).error).toBeNull()
    await subir(pdf(h))
    expect((await marcar(false)).error).toBeNull()
  })

  it("takes 200 images", async () => {
    const id = await subir(fotos(Array.from({ length: 200 }, huella)))
    const { rows } = await pool.query(
      "select max(orden)::int as n from public.materiales_archivos where material_id = $1",
      [id],
    )
    expect(rows).toEqual([{ n: 200 }])
  })
})

describe("pedir_lectura_de_pantalla", () => {
  it("sends a finished video back once, and never a document", async () => {
    const id = await subir({
      ...base(),
      tipo: "video",
      titulo: "Charla",
      archivos: [{ nombre: "a.mp4", tamano: 3, huella: huella() }],
    })
    await pool.query("update public.materiales set estado = 'listo' where id = $1", [id])
    const pedir = () => coni.rpc("pedir_lectura_de_pantalla", { p_id: id })
    expect((await pedir()).error).toBeNull()
    const { rows } = await pool.query("select estado, leer_pantalla from public.materiales where id = $1", [id])
    expect(rows).toEqual([{ estado: "procesando", leer_pantalla: true }])
    expect((await pedir()).error?.message).toBe("no_reprocesable")
  })
})
