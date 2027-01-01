import { randomUUID } from "node:crypto"
import type { SupabaseClient } from "@supabase/supabase-js"
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest"
import { confirmarMaterial, crearMaterial, type DepsSubir, descartarMaterial } from "@/lib/acciones/biblioteca"
import { ERROR_GENERICO } from "@/lib/acciones/resultado"
import { TAMANO_MAXIMO_BYTES } from "@/lib/dominio/biblioteca/subir"
import { almacenEnMemoria, VIGENCIA_DE_SUBIDA_S } from "@/lib/proveedores/almacen"
import type { Database } from "@/lib/supabase/database.types"
import { CONI, MANTENEDOR, pool } from "./db"
import { clienteDeConi, clienteDelMantenedor } from "./sesion-coni"
import { borrarSembrado, sembrarAutor } from "./siembra-biblioteca"
import { SIN_ENLACES } from "./sin-enlaces"

type Db = SupabaseClient<Database>
type Fila = Record<string, unknown>

const SUFIJO = randomUUID().slice(0, 8)
const SOLO_CONI = "Esta app es solo para Coni."
const GUARDADO_SIN_INICIAR =
  "El material quedó guardado, pero no pude iniciar su procesamiento. Toca Reintentar en un rato."
const FALTA_EL_ARCHIVO = "No encontré el archivo que subiste. Inténtalo de nuevo."

let coni: Db
let wav: Db
let autor = ""
const creados: string[] = []
const disparos: { materialId: string; intento: string | undefined }[] = []
const almacen = almacenEnMemoria()

function deps(db: Db, extra: Partial<DepsSubir> = {}): DepsSubir {
  return {
    enlaces: SIN_ENLACES,
    db,
    almacen,
    disparar: {
      async material(materialId, intento) {
        disparos.push({ materialId, intento })
      },
      materialDeLote: async () => {},
    },
    // Every id handed out is cleaned up, also one a refused call should never have used.
    nuevoId: () => {
      const id = randomUUID()
      creados.push(id)
      return id
    },
    ...extra,
  }
}

const base = () => ({ autorId: autor, rol: "referente", declaracion: true })

async function crearOk(db: Db, entrada: Record<string, unknown>) {
  const resultado = await crearMaterial(deps(db), { ...base(), ...entrada })
  if (!resultado.ok) throw new Error(`crearMaterial falló: ${resultado.error}`)
  if (resultado.estado !== "creado") throw new Error("crearMaterial encontró un repetido")
  return resultado
}

async function fila(id: string): Promise<Fila | null> {
  const { rows } = await pool.query<Fila>("select * from public.materiales where id = $1", [id])
  return rows[0] ?? null
}

async function cuantosCon(titulo: string): Promise<number> {
  const { rows } = await pool.query<{ n: number }>(
    "select count(*)::int as n from public.materiales where titulo = $1",
    [titulo],
  )
  return rows[0]?.n ?? 0
}

const enLaCarpeta = (materialId: string) => almacen.claves().filter((c) => c.startsWith(`materiales/${materialId}/`))
const NO_BORRA = async (): Promise<number> => {
  throw new Error("R2 caído")
}

beforeAll(async () => {
  ;[coni, wav] = await Promise.all([clienteDeConi(), clienteDelMantenedor()])
  autor = await sembrarAutor(`Autora de subir ${SUFIJO}`)
})

afterEach(async () => {
  disparos.length = 0
  vi.restoreAllMocks()
  await pool.query("delete from public.materiales where id = any($1::uuid[])", [creados.splice(0)])
})

afterAll(async () => {
  await borrarSembrado([], [], [autor])
  await pool.query("delete from public.fuentes where nombre like $1", [`%${SUFIJO}%`])
  await pool.end()
})

describe("crearMaterial", () => {
  it("as Coni, creates a procesando row owned by her and gives a signed PUT for the file", async () => {
    const titulo = `Apego adulto ${SUFIJO}`
    const resultado = await crearOk(coni, {
      tipo: "documento",
      titulo,
      rol: "evidencia",
      archivos: [{ nombre: "Tesis.PDF", tamano: 5000 }],
    })

    const material = await fila(resultado.materialId)
    expect(material).toMatchObject({
      tipo: "documento",
      titulo,
      autor_id: autor,
      rol: "evidencia",
      estado: "procesando",
      subido_por: CONI,
      archivo_clave: `materiales/${resultado.materialId}/original.pdf`,
      origen_url: null,
      texto_pegado: null,
    })
    expect(Date.now() - new Date(material?.declaracion_sin_pacientes_en as Date).getTime()).toBeLessThan(60_000)
    expect(resultado.subidas).toEqual([
      {
        orden: 1,
        url: expect.stringContaining(`materiales/${resultado.materialId}/original.pdf`),
        tipoContenido: "application/pdf",
      },
    ])
  })

  it("takes the NUL characters out of a pasted text and its title, which the database refuses", async () => {
    const { materialId } = await crearOk(coni, {
      tipo: "post",
      titulo: "Ape\u0000go",
      textoPegado: "Hola\u0000 a todas",
      archivos: [],
    })
    expect(await fila(materialId)).toMatchObject({ titulo: "Apego", texto_pegado: "Hola a todas" })
  })

  it("stores a link as its address and needs no upload", async () => {
    const resultado = await crearOk(coni, { tipo: "link", url: "https://example.com/nota", archivos: [] })
    expect(resultado.subidas).toEqual([])
    expect(await fila(resultado.materialId)).toMatchObject({
      origen_url: "https://example.com/nota",
      archivo_clave: null,
    })
  })

  it("stores a YouTube link with its pasted transcript, and refuses one without it (#166)", async () => {
    const youtube = "https://www.youtube.com/watch?v=z2TSHNK8fY8"
    const transcripcion = "0:00\nHola\n0:05\na todos"
    const creado = await crearOk(coni, { tipo: "link", url: youtube, textoPegado: transcripcion, archivos: [] })
    expect(await fila(creado.materialId)).toMatchObject({ origen_url: youtube, texto_pegado: transcripcion })
    expect(await crearMaterial(deps(coni), { ...base(), tipo: "link", url: youtube, archivos: [] })).toEqual({
      ok: false,
      error: "Falta la transcripción del video.",
    })
  })

  it("stores a post as its pasted text, with an optional video", async () => {
    const solo = await crearOk(coni, { tipo: "post", textoPegado: "Un texto largo", archivos: [] })
    const conVideo = await crearOk(coni, {
      tipo: "post",
      textoPegado: "Con video",
      archivos: [{ nombre: "v.mov", tamano: 10 }],
    })
    expect(await fila(solo.materialId)).toMatchObject({ texto_pegado: "Un texto largo", archivo_clave: null })
    expect((await fila(conVideo.materialId))?.archivo_clave).toBe(`materiales/${conVideo.materialId}/original.mov`)
    expect(conVideo.subidas[0]?.tipoContenido).toBe("video/quicktime")
  })

  it("keeps the reference link of a video, which is never fetched", async () => {
    const resultado = await crearOk(coni, {
      tipo: "video",
      referencia: "https://instagram.com/reel/x",
      archivos: [{ nombre: "v.mp4", tamano: 10 }],
    })
    expect(await fila(resultado.materialId)).toMatchObject({ origen_url: "https://instagram.com/reel/x" })
  })

  it("saves each image in order and points archivo_clave at the first", async () => {
    const resultado = await crearOk(coni, {
      tipo: "imagen",
      archivos: [
        { nombre: "a.jpg", tamano: 10 },
        { nombre: "b.PNG", tamano: 10 },
        { nombre: "c.heic", tamano: 10 },
      ],
    })
    const { rows } = await pool.query<{ orden: number; archivo_clave: string }>(
      "select orden, archivo_clave from public.materiales_archivos where material_id = $1 order by orden",
      [resultado.materialId],
    )
    const carpeta = `materiales/${resultado.materialId}/`
    expect(rows).toEqual([
      { orden: 1, archivo_clave: `${carpeta}original-01.jpg` },
      { orden: 2, archivo_clave: `${carpeta}original-02.png` },
      { orden: 3, archivo_clave: `${carpeta}original-03.heic` },
    ])
    expect((await fila(resultado.materialId))?.archivo_clave).toBe(`${carpeta}original-01.jpg`)
    expect(resultado.subidas.map((s) => [s.orden, s.tipoContenido])).toEqual([
      [1, "image/jpeg"],
      [2, "image/png"],
      [3, "image/heic"],
    ])
  })

  it("refuses an entry that breaks a rule before touching the database", async () => {
    expect(await crearMaterial(deps(coni), { ...base(), tipo: "documento", archivos: [] })).toEqual({
      ok: false,
      error: "Falta el archivo.",
    })
    expect(
      await crearMaterial(deps(coni), {
        ...base(),
        tipo: "video",
        archivos: [{ nombre: "clase.mp4", tamano: TAMANO_MAXIMO_BYTES + 1 }],
      }),
    ).toEqual({ ok: false, error: "Ese archivo pesa más de 2 GB." })
  })

  it("says the author is gone when it does not exist anymore", async () => {
    expect(
      await crearMaterial(deps(coni), {
        ...base(),
        autorId: randomUUID(),
        tipo: "link",
        url: "https://example.com/otra",
        archivos: [],
      }),
    ).toEqual({ ok: false, error: "Ese autor ya no existe. Elígelo de nuevo." })
  })

  it("puts the new material in the event she chose, which gives it its year", async () => {
    const { rows } = await pool.query<{ id: string }>(
      "insert into public.fuentes (nombre, anio) values ($1, 2025) returning id",
      [`Simposio ${SUFIJO}`],
    )
    const fuenteId = rows[0]?.id
    const { materialId } = await crearOk(coni, {
      tipo: "link",
      url: "https://example.com/evento",
      archivos: [],
      fuenteId,
    })
    expect(await fila(materialId)).toMatchObject({ fuente_id: fuenteId, anio: 2025 })
  })

  it("creates a material without event when she chose none", async () => {
    const { materialId } = await crearOk(coni, { tipo: "link", url: "https://example.com/sin-evento", archivos: [] })
    expect(await fila(materialId)).toMatchObject({ fuente_id: null, anio: null })
  })

  it("deletes the row and says so when the event she chose is gone", async () => {
    const titulo = `Evento perdido ${SUFIJO}`
    const resultado = await crearMaterial(deps(coni), {
      ...base(),
      titulo,
      tipo: "link",
      url: "https://example.com/perdido",
      archivos: [],
      fuenteId: randomUUID(),
    })
    expect(resultado).toEqual({ ok: false, error: "Ese evento ya no existe. Elígelo de nuevo." })
    expect(await cuantosCon(titulo)).toBe(0)
  })

  it("deletes the row when the upload cannot be signed, and answers the generic notice", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined)
    const titulo = `Sin firma ${SUFIJO}`
    const sinFirma = deps(coni, {
      almacen: {
        ...almacen,
        urlDeSubida: async () => {
          throw new Error("R2 caído")
        },
      },
    })
    const resultado = await crearMaterial(sinFirma, {
      ...base(),
      titulo,
      tipo: "documento",
      archivos: [{ nombre: "a.pdf", tamano: 4 }],
    })
    expect(resultado).toEqual({ ok: false, error: ERROR_GENERICO })
    expect(await cuantosCon(titulo)).toBe(0)
  })

  it("leaves no row when one of its images cannot be saved", async () => {
    const id = randomUUID()
    creados.push(id)
    const { error } = await coni.rpc("registrar_material", {
      p_id: id,
      p_datos: {
        tipo: "imagen",
        autor_id: autor,
        rol: "referente",
        declaracion: true,
        archivo_clave: `materiales/${id}/original-01.jpg`,
      },
      p_archivos: [
        { orden: 1, archivo_clave: `materiales/${id}/original-01.jpg` },
        { orden: 2, archivo_clave: "materiales/otra-carpeta/original-02.jpg" },
      ],
    })
    expect(error?.code).toBe("23514")
    expect(await fila(id)).toBeNull()
  })
})

describe("confirmarMaterial", () => {
  it("starts the run once the file is in the store, with the material's own key", async () => {
    const creado = await crearOk(coni, { tipo: "documento", archivos: [{ nombre: "a.pdf", tamano: 4 }] })
    almacen.simularSubida(creado.subidas[0]?.url ?? "", new Uint8Array([1, 2, 3, 4]))

    expect(await confirmarMaterial(deps(coni), creado.materialId)).toEqual({ ok: true })
    expect(disparos).toEqual([{ materialId: creado.materialId, intento: undefined }])
  })

  it("starts a link right away: there is no file to wait for", async () => {
    const creado = await crearOk(coni, { tipo: "link", url: "https://example.com/z", archivos: [] })
    expect(await confirmarMaterial(deps(coni), creado.materialId)).toEqual({ ok: true })
    expect(disparos).toEqual([{ materialId: creado.materialId, intento: undefined }])
  })

  it("needs every image of the material, and deletes it when one is missing", async () => {
    const creado = await crearOk(coni, {
      tipo: "imagen",
      archivos: [
        { nombre: "a.jpg", tamano: 1 },
        { nombre: "b.jpg", tamano: 1 },
      ],
    })
    // Both links last for the whole group: the last file starts long after the first.
    for (const { url } of creado.subidas) expect(url).toContain(`subida=${VIGENCIA_DE_SUBIDA_S}&`)
    almacen.simularSubida(creado.subidas[0]?.url ?? "", new Uint8Array([1]))

    expect(await confirmarMaterial(deps(coni), creado.materialId)).toEqual({ ok: false, error: FALTA_EL_ARCHIVO })
    expect(disparos).toEqual([])
    expect(await fila(creado.materialId)).toBeNull()
    expect(enLaCarpeta(creado.materialId)).toEqual([])
  })

  it("deletes the material and starts nothing when the file never arrived", async () => {
    const creado = await crearOk(coni, { tipo: "documento", archivos: [{ nombre: "a.pdf", tamano: 4 }] })
    expect(await confirmarMaterial(deps(coni), creado.materialId)).toEqual({ ok: false, error: FALTA_EL_ARCHIVO })
    expect(disparos).toEqual([])
    expect(await fila(creado.materialId)).toBeNull()
  })

  it("keeps a material already confirmed when a second confirmation does not find its file", async () => {
    const creado = await crearOk(coni, { tipo: "documento", archivos: [{ nombre: "a.pdf", tamano: 4 }] })
    almacen.simularSubida(creado.subidas[0]?.url ?? "", new Uint8Array([1]))
    expect(await confirmarMaterial(deps(coni), creado.materialId)).toEqual({ ok: true })
    await almacen.borrarCarpeta(creado.materialId)
    expect(await confirmarMaterial(deps(coni), creado.materialId)).toEqual({ ok: false, error: FALTA_EL_ARCHIVO })
    expect(await fila(creado.materialId)).toMatchObject({ estado: "procesando" })
    expect(disparos).toHaveLength(1)
  })

  it("deletes the material when the file in the store is empty", async () => {
    const creado = await crearOk(coni, { tipo: "documento", archivos: [{ nombre: "a.pdf", tamano: 4 }] })
    almacen.simularSubida(creado.subidas[0]?.url ?? "", new Uint8Array([]))
    expect(await confirmarMaterial(deps(coni), creado.materialId)).toEqual({ ok: false, error: FALTA_EL_ARCHIVO })
    expect(await fila(creado.materialId)).toBeNull()
    expect(enLaCarpeta(creado.materialId)).toEqual([])
  })

  it("deletes the material when the object in the store is over 2 GB, whatever was declared", async () => {
    const creado = await crearOk(coni, { tipo: "video", archivos: [{ nombre: "a.mp4", tamano: 10 }] })
    almacen.simularSubida(creado.subidas[0]?.url ?? "", new Uint8Array([1]))
    const enorme = deps(coni, { almacen: { ...almacen, tamano: async () => TAMANO_MAXIMO_BYTES + 1 } })

    expect(await confirmarMaterial(enorme, creado.materialId)).toEqual({
      ok: false,
      error: "Ese archivo pesa más de 2 GB.",
    })
    expect(disparos).toEqual([])
    expect(await fila(creado.materialId)).toBeNull()
    expect(enLaCarpeta(creado.materialId)).toEqual([])
  })

  it("answers the same and logs the material when its folder cannot be deleted", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined)
    const creado = await crearOk(coni, { tipo: "documento", archivos: [{ nombre: "a.pdf", tamano: 4 }] })
    const sinBorrar = deps(coni, { almacen: { ...almacen, borrarCarpeta: NO_BORRA } })

    expect(await confirmarMaterial(sinBorrar, creado.materialId)).toEqual({ ok: false, error: FALTA_EL_ARCHIVO })
    expect(await fila(creado.materialId)).toBeNull()
    expect(error).toHaveBeenCalledWith(expect.stringContaining(creado.materialId), expect.any(Error))
  })

  it("stamps when the material entered the queue before starting its run (issue 63)", async () => {
    const creado = await crearOk(coni, { tipo: "documento", archivos: [{ nombre: "a.pdf", tamano: 4 }] })
    await pool.query("update public.materiales set en_cola_desde = now() - interval '2 days' where id = $1", [
      creado.materialId,
    ])
    almacen.simularSubida(creado.subidas[0]?.url ?? "", new Uint8Array([1, 2, 3, 4]))

    expect(await confirmarMaterial(deps(coni), creado.materialId)).toEqual({ ok: true })
    const { rows } = await pool.query<{ reciente: boolean }>(
      "select en_cola_desde > now() - interval '1 minute' as reciente from public.materiales where id = $1",
      [creado.materialId],
    )
    expect(rows[0]?.reciente).toBe(true)
  })

  it("starts nothing when the sweep took the material while its file was being checked (issue 63)", async () => {
    const creado = await crearOk(coni, { tipo: "documento", archivos: [{ nombre: "a.pdf", tamano: 4 }] })
    const barrido = deps(coni, {
      almacen: {
        ...almacen,
        tamano: async () => {
          await pool.query("delete from public.materiales where id = $1", [creado.materialId])
          return 4
        },
      },
    })

    expect(await confirmarMaterial(barrido, creado.materialId)).toEqual({
      ok: false,
      error: "No encontré ese material.",
    })
    expect(disparos).toEqual([])
  })

  it("never deletes a material that moved on while its file was being checked", async () => {
    const creado = await crearOk(coni, { tipo: "documento", archivos: [{ nombre: "a.pdf", tamano: 4 }] })
    const otraCorrida = deps(coni, {
      almacen: {
        ...almacen,
        tamano: async () => {
          await pool.query("update public.materiales set estado = 'listo' where id = $1", [creado.materialId])
          return null
        },
      },
    })

    almacen.simularSubida(creado.subidas[0]?.url ?? "", new Uint8Array([1]))
    await confirmarMaterial(otraCorrida, creado.materialId)
    expect(await fila(creado.materialId)).toMatchObject({ estado: "listo" })
    expect(enLaCarpeta(creado.materialId)).toHaveLength(1)
  })

  it("answers ok and starts nothing for a material that is not procesando anymore (a second tap)", async () => {
    const creado = await crearOk(coni, { tipo: "link", url: "https://example.com/w", archivos: [] })
    await pool.query("update public.materiales set estado = 'listo' where id = $1", [creado.materialId])
    expect(await confirmarMaterial(deps(coni), creado.materialId)).toEqual({ ok: true })
    expect(disparos).toEqual([])
  })

  it("leaves the material retryable and says it was saved when the run cannot start", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined)
    const creado = await crearOk(coni, { tipo: "link", url: "https://example.com/caido", archivos: [] })
    const caido = deps(coni, {
      disparar: {
        material: async () => {
          throw new Error("Trigger caído")
        },
        materialDeLote: async () => {},
      },
    })

    expect(await confirmarMaterial(caido, creado.materialId)).toEqual({ ok: false, error: GUARDADO_SIN_INICIAR })
    expect(await fila(creado.materialId)).toMatchObject({
      estado: "procesando",
      motivo_fallo: "No pude iniciar el procesamiento. Reintenta.",
    })
  })

  it("does the same when the store cannot say whether the file is there (D3)", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined)
    const creado = await crearOk(coni, { tipo: "documento", archivos: [{ nombre: "a.pdf", tamano: 4 }] })
    const mudo = deps(coni, {
      almacen: {
        ...almacen,
        tamano: async () => {
          throw new Error("R2 caído")
        },
      },
    })

    expect(await confirmarMaterial(mudo, creado.materialId)).toEqual({ ok: false, error: GUARDADO_SIN_INICIAR })
    expect(disparos).toEqual([])
    expect(await fila(creado.materialId)).toMatchObject({
      estado: "procesando",
      motivo_fallo: "No pude iniciar el procesamiento. Reintenta.",
    })
  })

  it("says it did not find a material that does not exist", async () => {
    expect(await confirmarMaterial(deps(coni), randomUUID())).toEqual({ ok: false, error: "No encontré ese material." })
  })
})

describe("descartarMaterial", () => {
  it("deletes her material that is still procesando, and its folder in the store", async () => {
    const creado = await crearOk(coni, { tipo: "documento", archivos: [{ nombre: "a.pdf", tamano: 4 }] })
    almacen.simularSubida(creado.subidas[0]?.url ?? "", new Uint8Array([1]))
    expect(await descartarMaterial(deps(coni), creado.materialId)).toEqual({ ok: true })
    expect(await fila(creado.materialId)).toBeNull()
    expect(enLaCarpeta(creado.materialId)).toEqual([])
  })

  it("still answers ok and logs the material when its folder cannot be deleted", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined)
    const creado = await crearOk(coni, { tipo: "documento", archivos: [{ nombre: "a.pdf", tamano: 4 }] })
    const sinBorrar = deps(coni, { almacen: { ...almacen, borrarCarpeta: NO_BORRA } })

    expect(await descartarMaterial(sinBorrar, creado.materialId)).toEqual({ ok: true })
    expect(await fila(creado.materialId)).toBeNull()
    expect(error).toHaveBeenCalledWith(expect.stringContaining(creado.materialId), expect.any(Error))
  })

  it("never deletes a confirmed material nor its files, though it is still procesando", async () => {
    const creado = await crearOk(coni, { tipo: "documento", archivos: [{ nombre: "a.pdf", tamano: 4 }] })
    almacen.simularSubida(creado.subidas[0]?.url ?? "", new Uint8Array([1]))
    expect(await confirmarMaterial(deps(coni), creado.materialId)).toEqual({ ok: true })
    expect(await descartarMaterial(deps(coni), creado.materialId)).toEqual({ ok: true })
    expect(await fila(creado.materialId)).toMatchObject({ estado: "procesando" })
    expect(enLaCarpeta(creado.materialId)).toHaveLength(1)
  })

  it("never deletes a material that is ready", async () => {
    const creado = await crearOk(coni, { tipo: "link", url: "https://example.com/v", archivos: [] })
    await pool.query("update public.materiales set estado = 'listo' where id = $1", [creado.materialId])
    await almacen.subir(`materiales/${creado.materialId}/texto-original.txt`, new Uint8Array([1]), "text/plain")
    expect(await descartarMaterial(deps(coni), creado.materialId)).toEqual({ ok: true })
    expect(await fila(creado.materialId)).not.toBeNull()
    expect(enLaCarpeta(creado.materialId)).toHaveLength(1)
  })
})

describe("a material uploaded by someone else (D8)", () => {
  // Row level security lets Coni delete any material: the subido_por filter is the only guard here.
  async function deWav(): Promise<string> {
    const id = randomUUID()
    creados.push(id)
    await pool.query(
      `insert into public.materiales (id, tipo, titulo, autor_id, origen_url, declaracion_sin_pacientes_en, subido_por)
       values ($1, 'link', $2, $3, 'https://ejemplo.cl/de-wav', now(), $4)`,
      [id, `De WAV ${SUFIJO}`, autor, MANTENEDOR],
    )
    return id
  }

  it("is not confirmed by Coni: she does not find it and nothing starts", async () => {
    const id = await deWav()
    expect(await confirmarMaterial(deps(coni), id)).toEqual({ ok: false, error: "No encontré ese material." })
    expect(disparos).toEqual([])
  })

  it("is not discarded by Coni", async () => {
    const id = await deWav()
    await almacen.subir(`materiales/${id}/original.pdf`, new Uint8Array([1]), "application/pdf")
    await descartarMaterial(deps(coni), id)
    expect(await fila(id)).toMatchObject({ estado: "procesando", subido_por: MANTENEDOR })
    expect(enLaCarpeta(id)).toHaveLength(1)
  })
})

describe("WAV is refused on every upload action (es_coni), even where row level security would let it", () => {
  it("creates nothing, starts nothing and deletes nothing", async () => {
    const titulo = `De WAV ${SUFIJO}`
    const enProceso = await crearOk(coni, { tipo: "documento", archivos: [{ nombre: "a.pdf", tamano: 4 }] })
    almacen.simularSubida(enProceso.subidas[0]?.url ?? "", new Uint8Array([1]))

    const resultados = [
      await crearMaterial(deps(wav), { ...base(), titulo, tipo: "link", url: "https://ejemplo.cl/wav", archivos: [] }),
      await confirmarMaterial(deps(wav), enProceso.materialId),
      await descartarMaterial(deps(wav), enProceso.materialId),
    ]

    expect(resultados).toEqual(Array.from({ length: 3 }, () => ({ ok: false, error: SOLO_CONI })))
    expect(await cuantosCon(titulo)).toBe(0)
    expect(await fila(enProceso.materialId)).toMatchObject({ estado: "procesando", motivo_fallo: null })
    expect(disparos).toEqual([])
  })
})

describe("subir con un proveedor en pausa", () => {
  const PAUSA = "La Biblioteca está en pausa. Ya le avisamos a WAV."
  const abrir = (proveedor: string) =>
    pool.query("select public.abrir_pausa_de_proveedor($1, 'pago', 'x')", [proveedor])
  const cerrarTodas = () => pool.query("delete from public.pausas_de_proveedor")

  it("refuses a new material while Claude is paused and inserts no row", async () => {
    await abrir("claude")
    try {
      const titulo = `Pausa ${SUFIJO}`
      const resultado = await crearMaterial(deps(coni), {
        ...base(),
        tipo: "link",
        url: "https://example.com/pausa",
        titulo,
        archivos: [],
      })
      expect(resultado).toEqual({ ok: false, error: PAUSA })
      expect(await cuantosCon(titulo)).toBe(0)
    } finally {
      await cerrarTodas()
    }
  })

  it("refuses to confirm a material while Claude is paused, and starts nothing", async () => {
    const creado = await crearOk(coni, { tipo: "link", url: "https://example.com/pausa-2", archivos: [] })
    await abrir("claude")
    try {
      disparos.length = 0
      expect(await confirmarMaterial(deps(coni), creado.materialId)).toEqual({ ok: false, error: PAUSA })
      expect(disparos).toEqual([])
    } finally {
      await cerrarTodas()
    }
  })

  it("still creates and confirms with only a Voyage pause open (A6)", async () => {
    await abrir("voyage")
    try {
      const creado = await crearOk(coni, { tipo: "link", url: "https://example.com/pausa-3", archivos: [] })
      expect(await confirmarMaterial(deps(coni), creado.materialId)).toEqual({ ok: true })
    } finally {
      await cerrarTodas()
    }
  })
})
