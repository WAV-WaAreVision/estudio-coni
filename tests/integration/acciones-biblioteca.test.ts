import { randomUUID } from "node:crypto"
import type { SupabaseClient } from "@supabase/supabase-js"
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import * as accionesDeBiblioteca from "@/lib/acciones/biblioteca"
import {
  asignarFuente,
  confirmarVoz,
  crearAutor,
  crearFuente,
  type DepsBiblioteca,
  editarFicha,
  editarFuente,
  editarMaterial,
  pedirTextoOriginal,
  reintentarMaterial,
  reprocesarMaterial,
  urlDelFragmento,
} from "@/lib/acciones/biblioteca"
import { claveProcesarMaterial } from "@/lib/acciones/disparos"
import { almacenEnMemoria } from "@/lib/proveedores/almacen"
import type { Database } from "@/lib/supabase/database.types"
import { pool } from "./db"
import { clienteDeConi, clienteDelMantenedor } from "./sesion-coni"
import {
  borrarSembrado,
  type MaterialDePrueba,
  sembrarAutor,
  sembrarFicha,
  sembrarMaterial,
  sembrarVoz,
} from "./siembra-biblioteca"

type Db = SupabaseClient<Database>

const SUFIJO = randomUUID().slice(0, 8)
const SOLO_CONI = "Esta app es solo para Coni."
const IDEAS = ["Una", "Dos", "Tres", "Cuatro", "Cinco"]

let coni: Db
let wav: Db
let autor = ""
let otroAutor = ""
const materiales: string[] = []
const autores: string[] = []
const disparos: { materialId: string; intento: string | undefined }[] = []
const almacen = almacenEnMemoria()
let siguiente = 0

function deps(db: Db, fallo?: Error): DepsBiblioteca {
  return {
    db,
    disparar: {
      async material(materialId, intento) {
        if (fallo) throw fallo
        disparos.push({ materialId, intento })
      },
    },
    nuevoId: () => `intento-${++siguiente}`,
    almacen,
  }
}

async function material(extra: Partial<MaterialDePrueba> = {}): Promise<string> {
  const id = await sembrarMaterial({ titulo: `Acción ${SUFIJO}`, autorId: autor, ...extra })
  materiales.push(id)
  return id
}

async function fila(id: string) {
  const { rows } = await pool.query("select estado, motivo_fallo, rol, autor_id from public.materiales where id = $1", [
    id,
  ])
  return rows[0]
}

beforeAll(async () => {
  coni = await clienteDeConi()
  wav = await clienteDelMantenedor()
  autor = await sembrarAutor(`Autora ${SUFIJO}`)
  otroAutor = await sembrarAutor(`Otra autora ${SUFIJO}`)
  autores.push(autor, otroAutor)
})

beforeEach(() => {
  disparos.length = 0
})

afterAll(async () => {
  await pool.query("delete from public.autores where nombre = $1", [`Nueva ${SUFIJO}`])
  await borrarSembrado(materiales, [], autores)
  await pool.query("delete from public.autores where nombre like $1", [`%Voz ${SUFIJO}`])
  await pool.query("delete from public.fuentes where nombre like $1", [`%${SUFIJO}%`])
  await pool.end()
})

describe("reintentarMaterial", () => {
  it("puts a failed material back to processing and starts a run under a new attempt", async () => {
    const id = await material({ estado: "fallido", motivo: "sin_texto" })

    expect(await reintentarMaterial(deps(coni), id)).toEqual({ ok: true })

    expect(await fila(id)).toMatchObject({ estado: "procesando", motivo_fallo: null })
    expect(disparos).toEqual([{ materialId: id, intento: `intento-${siguiente}` }])
  })

  it("starts two runs with two keys when she retries twice", async () => {
    const id = await material({ estado: "fallido", motivo: "sin_texto" })
    await reintentarMaterial(deps(coni), id)
    await pool.query("update public.materiales set estado = 'fallido', motivo_fallo = 'sin_texto' where id = $1", [id])
    await reintentarMaterial(deps(coni), id)

    const claves = disparos.map((d) => claveProcesarMaterial(d.materialId, d.intento))
    expect(claves).toHaveLength(2)
    expect(new Set(claves).size).toBe(2)
  })

  it("says a ready material cannot be retried, and starts nothing", async () => {
    const id = await material({ estado: "listo" })
    expect(await reintentarMaterial(deps(coni), id)).toEqual({
      ok: false,
      error: "Ese material ya no se puede reintentar.",
    })
    expect(disparos).toEqual([])
  })

  it("leaves the material retryable and tells her when the run cannot start", async () => {
    const id = await material({ estado: "fallido", motivo: "sin_texto" })
    expect(await reintentarMaterial(deps(coni, new Error("Trigger caído")), id)).toEqual({
      ok: false,
      error: "No pude iniciar el procesamiento. Toca Reintentar en un rato.",
    })
    expect(await fila(id)).toMatchObject({
      estado: "procesando",
      motivo_fallo: "No pude iniciar el procesamiento. Reintenta.",
    })
  })
})

describe("reprocesarMaterial, and no cost confirmation (batch 6)", () => {
  it("sends a ready material through the whole process again under a new attempt", async () => {
    const id = await material({ estado: "listo" })
    expect(await reprocesarMaterial(deps(coni), id)).toEqual({ ok: true })
    expect((await fila(id))?.estado).toBe("procesando")
    expect(disparos).toEqual([{ materialId: id, intento: `intento-${siguiente}` }])
  })

  it("says a material still processing cannot be reprocessed now", async () => {
    const id = await material({ estado: "procesando" })
    expect(await reprocesarMaterial(deps(coni), id)).toEqual({
      ok: false,
      error: "Ese material no se puede reprocesar ahora.",
    })
  })

  it("picks up with Reintentar a material the old cost gate left paused, never asking to confirm it (D6)", async () => {
    const id = await material({ estado: "procesando", costo: 1.2, motivo: "Este material es largo." })
    expect(await reintentarMaterial(deps(coni), id)).toEqual({ ok: true })
    expect(await fila(id)).toMatchObject({ estado: "procesando", motivo_fallo: null })
    expect(disparos.map((d) => d.materialId)).toEqual([id])
  })

  it("has no action to confirm a cost any more", () => {
    expect(Object.keys(accionesDeBiblioteca)).not.toContain("confirmarCosto")
  })
})

describe("editarMaterial and editarFicha", () => {
  it("changes who a material is by and who it is for her", async () => {
    const id = await material()
    expect(await editarMaterial(deps(coni), { materialId: id, autorId: otroAutor, rol: "evidencia" })).toEqual({
      ok: true,
    })
    expect(await fila(id)).toMatchObject({ autor_id: otroAutor, rol: "evidencia" })
  })

  it("says so when the author was deleted meanwhile, or the material is not there", async () => {
    const id = await material()
    expect(await editarMaterial(deps(coni), { materialId: id, autorId: randomUUID(), rol: "referente" })).toEqual({
      ok: false,
      error: "Ese autor ya no existe. Elígelo de nuevo.",
    })
    expect(await editarMaterial(deps(coni), { materialId: randomUUID(), autorId: autor, rol: "referente" })).toEqual({
      ok: false,
      error: "No encontré ese material.",
    })
  })

  it("saves the four fields of a card and refuses fewer than five key ideas", async () => {
    const id = await material({ rol: "estrategia" })
    await sembrarFicha(id, IDEAS)
    const edicion = {
      materialId: id,
      resumen: "Otro resumen",
      ideasClave: [...IDEAS, "Seis"],
      citas: [],
      fuente: { autor: "Gottman", anio: 2015, enlace: null },
    }

    expect(await editarFicha(deps(coni), edicion)).toEqual({ ok: true })
    const { rows } = await pool.query("select resumen, ideas_clave from public.fichas where material_id = $1", [id])
    expect(rows[0]).toEqual({ resumen: "Otro resumen", ideas_clave: [...IDEAS, "Seis"] })

    expect(await editarFicha(deps(coni), { ...edicion, ideasClave: ["Una"] })).toEqual({
      ok: false,
      error: "Deja entre 5 y 10 ideas clave.",
    })
  })
})

describe("crearAutor", () => {
  it("adds an author, and answers the existing one for the same name", async () => {
    const primero = await crearAutor(deps(coni), { nombre: `Nueva ${SUFIJO}`, credencial: "Sexóloga", tipo: "persona" })
    const segundo = await crearAutor(deps(coni), { nombre: ` nueva ${SUFIJO} `, credencial: "", tipo: "persona" })
    expect(primero).toMatchObject({ ok: true, autor: { nombre: `Nueva ${SUFIJO}`, credencial: "Sexóloga" } })
    expect(segundo.ok && primero.ok && segundo.autor.id === primero.autor.id).toBe(true)
  })

  it("asks for a name", async () => {
    expect(await crearAutor(deps(coni), { nombre: "  ", credencial: "", tipo: "persona" })).toEqual({
      ok: false,
      error: "Escribe el nombre del autor.",
    })
  })
})

const sinDatos = { anio: null, organizador: "", enlace: "" }

async function fuente(nombre: string, anio: number | null = null): Promise<string> {
  const creada = await crearFuente(deps(coni), { ...sinDatos, nombre: `${nombre} ${SUFIJO}`, anio })
  if (!creada.ok) throw new Error(`crearFuente falló: ${creada.error}`)
  return creada.fuente.id
}

async function eventoDe(id: string) {
  const { rows } = await pool.query("select fuente_id, anio from public.materiales where id = $1", [id])
  return rows[0]
}

describe("crearFuente, editarFuente and asignarFuente", () => {
  it("creates an event with its data and answers the same one for a repeated name", async () => {
    const nombre = `Simposio de Salud Digital ${SUFIJO}`
    const primero = await crearFuente(deps(coni), {
      nombre: ` ${nombre} `,
      anio: 2025,
      organizador: " UC ",
      enlace: "https://uc.cl",
    })
    expect(primero).toMatchObject({
      ok: true,
      fuente: { nombre, anio: 2025, organizador: "UC", enlace: "https://uc.cl" },
    })
    const segundo = await crearFuente(deps(coni), { ...sinDatos, nombre: nombre.toUpperCase() })
    expect(segundo.ok && primero.ok && segundo.fuente).toEqual(primero.ok && primero.fuente)
  })

  it.each([
    ["an empty name", { nombre: "  " }, "Escribe el nombre del evento."],
    [
      "a link without http",
      { nombre: `Mal enlace ${SUFIJO}`, enlace: "uc.cl" },
      "El enlace tiene que empezar con http:// o https://.",
    ],
    ["a year out of range", { nombre: `Mal año ${SUFIJO}`, anio: 1800 }, "El año tiene que estar entre 1900 y 2100."],
  ])("refuses %s in her words and creates nothing", async (_, cambio, error) => {
    expect(await crearFuente(deps(coni), { ...sinDatos, ...cambio })).toEqual({ ok: false, error })
  })

  it("edits an event and refuses another event's name", async () => {
    const a = await fuente("Evento A")
    await fuente("Evento B")
    const edicion = {
      fuenteId: a,
      nombre: `Evento A2 ${SUFIJO}`,
      anio: 2021,
      organizador: "Org",
      enlace: "http://a.cl",
    }
    expect(await editarFuente(deps(coni), edicion)).toEqual({ ok: true })
    const { rows } = await pool.query("select nombre, anio, organizador, enlace from public.fuentes where id = $1", [a])
    expect(rows[0]).toEqual({ nombre: `Evento A2 ${SUFIJO}`, anio: 2021, organizador: "Org", enlace: "http://a.cl" })
    expect(await editarFuente(deps(coni), { ...edicion, nombre: `evento b ${SUFIJO}` })).toEqual({
      ok: false,
      error: "Ya existe otro evento con ese nombre.",
    })
    expect(await editarFuente(deps(coni), { ...edicion, nombre: " " })).toEqual({
      ok: false,
      error: "Escribe el nombre del evento.",
    })
    expect(await editarFuente(deps(coni), { ...edicion, fuenteId: randomUUID() })).toEqual({
      ok: false,
      error: "Ese evento ya no existe. Elígelo de nuevo.",
    })
  })

  it("puts a material in an event, which gives it its year, and removes it keeping the year", async () => {
    const evento = await fuente("Congreso", 2024)
    const id = await material()
    expect(await asignarFuente(deps(coni), { materialId: id, fuenteId: evento })).toEqual({ ok: true })
    expect(await eventoDe(id)).toEqual({ fuente_id: evento, anio: 2024 })
    expect(await asignarFuente(deps(coni), { materialId: id, fuenteId: null })).toEqual({ ok: true })
    expect(await eventoDe(id)).toEqual({ fuente_id: null, anio: 2024 })
  })

  it("says so when the event or the material is gone", async () => {
    const evento = await fuente("Existe")
    const id = await material()
    expect(await asignarFuente(deps(coni), { materialId: id, fuenteId: randomUUID() })).toEqual({
      ok: false,
      error: "Ese evento ya no existe. Elígelo de nuevo.",
    })
    expect(await asignarFuente(deps(coni), { materialId: randomUUID(), fuenteId: evento })).toEqual({
      ok: false,
      error: "Ese material ya no está.",
    })
  })

  it("refuses WAV on the three actions and changes nothing", async () => {
    const evento = await fuente("Intocable")
    const id = await material()
    const resultados = [
      await crearFuente(deps(wav), { ...sinDatos, nombre: `De WAV ${SUFIJO}` }),
      await editarFuente(deps(wav), { ...sinDatos, fuenteId: evento, nombre: `Cambiado ${SUFIJO}` }),
      await asignarFuente(deps(wav), { materialId: id, fuenteId: evento }),
    ]
    expect(resultados).toEqual(Array.from({ length: 3 }, () => ({ ok: false, error: SOLO_CONI })))
    expect(await eventoDe(id)).toMatchObject({ fuente_id: null })
    const { rows } = await pool.query("select nombre from public.fuentes where id = $1", [evento])
    expect(rows[0]?.nombre).toBe(`Intocable ${SUFIJO}`)
  })
})

async function vozPropuesta(): Promise<{ id: string; voz: string }> {
  const id = await material()
  const voz = await sembrarVoz(id, { etiqueta: "speaker_1", orden: 1, rol: "expositor", nombre: `Ana Voz ${SUFIJO}` })
  await pool.query(
    `insert into public.afirmaciones (material_id, autor_id, voz_id, tramo, ubicacion, texto, cita, tipo, evidencia)
     values ($1, null, $2, 0, '{"hablante":"speaker_1"}'::jsonb, 'Dicho por Ana', 'cita', 'dato', 'estudio')`,
    [id, voz],
  )
  return { id, voz }
}

async function laVoz(voz: string) {
  const { rows } = await pool.query(
    `select v.rol, v.estado, a.nombre as autor,
            (select array_agg(f.autor_id) from public.afirmaciones f where f.voz_id = v.id) as autores
     from public.voces v left join public.autores a on a.id = v.autor_id where v.id = $1`,
    [voz],
  )
  return rows[0]
}

describe("confirmarVoz", () => {
  it("confirms the proposed name in one tap, creating the author and giving it the voice's claims", async () => {
    const { voz } = await vozPropuesta()
    expect(
      await confirmarVoz(deps(coni), { vozId: voz, autor: { nombre: ` Ana Voz ${SUFIJO} ` }, rol: "expositor" }),
    ).toEqual({ ok: true })
    const leida = await laVoz(voz)
    expect(leida).toMatchObject({ rol: "expositor", estado: "confirmada", autor: `Ana Voz ${SUFIJO}` })
    const { rows } = await pool.query("select id from public.autores where nombre = $1", [`Ana Voz ${SUFIJO}`])
    expect(leida.autores).toEqual([rows[0]?.id])
  })

  it("reuses an author whose name she typed again, and changes author and role by id", async () => {
    const { voz } = await vozPropuesta()
    expect(
      await confirmarVoz(deps(coni), { vozId: voz, autor: { nombre: `autora ${SUFIJO}` }, rol: "moderador" }),
    ).toEqual({ ok: true })
    expect(await laVoz(voz)).toMatchObject({ rol: "moderador", autor: `Autora ${SUFIJO}`, autores: [autor] })
    expect(await confirmarVoz(deps(coni), { vozId: voz, autor: { id: otroAutor }, rol: "expositor" })).toEqual({
      ok: true,
    })
    expect(await laVoz(voz)).toMatchObject({ rol: "expositor", autor: `Otra autora ${SUFIJO}`, autores: [otroAutor] })
  })

  it("marks a voice as the audience, keeping its claims without author", async () => {
    const { voz } = await vozPropuesta()
    expect(await confirmarVoz(deps(coni), { vozId: voz, autor: null, rol: "publico" })).toEqual({ ok: true })
    expect(await laVoz(voz)).toMatchObject({ rol: "publico", estado: "confirmada", autor: null, autores: [null] })
  })

  it.each([
    ["no author for a person", { autor: null, rol: "expositor" as const }, "Elige quién habla en esta voz."],
    ["an empty name", { autor: { nombre: "  " }, rol: "expositor" as const }, "Elige quién habla en esta voz."],
    [
      "an author that is gone",
      { autor: { id: randomUUID() }, rol: "expositor" as const },
      "Ese autor ya no existe. Elígelo de nuevo.",
    ],
  ])("refuses %s in her words and changes nothing", async (_, cambio, error) => {
    const { voz } = await vozPropuesta()
    expect(await confirmarVoz(deps(coni), { vozId: voz, ...cambio })).toEqual({ ok: false, error })
    expect(await laVoz(voz)).toMatchObject({ estado: "propuesta", autor: null })
  })

  it("never makes an author of a placeholder name: that voice needs her to choose", async () => {
    const id = await material()
    const nombre = `Expositor 1 de este material Voz ${SUFIJO}`
    const voz = await sembrarVoz(id, {
      etiqueta: "speaker_1",
      orden: 1,
      rol: "expositor",
      nombre,
      nombreDeClaude: false,
    })
    expect(await confirmarVoz(deps(coni), { vozId: voz, autor: { nombre }, rol: "expositor" })).toEqual({
      ok: false,
      error: "Elige quién habla en esta voz.",
    })
    expect(await laVoz(voz)).toMatchObject({ estado: "propuesta", autor: null })
    const { rows } = await pool.query("select 1 from public.autores where nombre = $1", [nombre])
    expect(rows).toEqual([])
  })

  it("says so when the voice is gone, and refuses WAV", async () => {
    const { voz } = await vozPropuesta()
    expect(await confirmarVoz(deps(coni), { vozId: randomUUID(), autor: { id: autor }, rol: "expositor" })).toEqual({
      ok: false,
      error: "Esa voz ya no está. Recarga la página.",
    })
    expect(await confirmarVoz(deps(wav), { vozId: voz, autor: { id: autor }, rol: "expositor" })).toEqual({
      ok: false,
      error: SOLO_CONI,
    })
    expect(await laVoz(voz)).toMatchObject({ estado: "propuesta" })
  })
})

describe("pedirTextoOriginal", () => {
  it("signs the original text for five minutes, or says it is not there yet", async () => {
    const id = await material()
    expect(await pedirTextoOriginal(deps(coni), id)).toEqual({
      ok: false,
      error: "Ese texto todavía no está disponible.",
    })
    await almacen.subir(`materiales/${id}/texto-original.txt`, new TextEncoder().encode("hola"), "text/plain")
    expect(await pedirTextoOriginal(deps(coni), id)).toEqual({
      ok: true,
      url: `https://almacen.test/materiales/${id}/texto-original.txt?expira=300&descarga=texto-original.txt`,
    })
  })

  it("refuses an object left in R2 when its material row no longer exists", async () => {
    const huerfano = randomUUID()
    await almacen.subir(`materiales/${huerfano}/texto-original.txt`, new TextEncoder().encode("hola"), "text/plain")
    expect(await pedirTextoOriginal(deps(coni), huerfano)).toEqual({ ok: false, error: "No encontré ese material." })
  })
})

describe("urlDelFragmento", () => {
  const NO_DISPONIBLE = { ok: false, error: "Este fragmento ya no está disponible" }

  async function conArchivo(tipo: "audio" | "video", extension: string): Promise<{ id: string; clave: string }> {
    const id = await material({ tipo })
    const clave = `materiales/${id}/original.${extension}`
    await pool.query("update public.materiales set archivo_clave = $2 where id = $1", [id, clave])
    return { id, clave }
  }

  it("signs the file of an audio or a video for ten minutes", async () => {
    for (const [tipo, extension, mime] of [
      ["audio", "mp3", "audio/mpeg"],
      ["video", "mp4", "video/mp4"],
    ] as const) {
      const { id, clave } = await conArchivo(tipo, extension)
      await almacen.subir(clave, new Uint8Array([1]), mime)
      expect(await urlDelFragmento({ db: coni, almacen }, id)).toEqual({
        ok: true,
        url: `https://almacen.test/${clave}?expira=600`,
      })
    }
  })

  it("says the fragment is gone: missing object, deleted material, material without a file, no material", async () => {
    const sinObjeto = await conArchivo("audio", "mp3")
    const borrado = await conArchivo("audio", "mp3")
    await almacen.subir(borrado.clave, new Uint8Array([1]), "audio/mpeg")
    await pool.query("update public.materiales set borrar_desde = now() where id = $1", [borrado.id])
    const documento = await material()
    const registro = vi.spyOn(console, "error").mockImplementation(() => {})

    for (const id of [sinObjeto.id, borrado.id, documento, randomUUID()]) {
      expect(await urlDelFragmento({ db: coni, almacen }, id)).toEqual(NO_DISPONIBLE)
    }
    expect(registro).toHaveBeenCalledWith(`No pude firmar el fragmento del material ${sinObjeto.id}`, expect.any(Error))
    registro.mockRestore()
  })

  it("signs nothing for WAV", async () => {
    const { id, clave } = await conArchivo("audio", "mp3")
    await almacen.subir(clave, new Uint8Array([1]), "audio/mpeg")
    expect(await urlDelFragmento({ db: wav, almacen }, id)).toEqual({ ok: false, error: SOLO_CONI })
  })
})

describe("WAV is refused on every action (es_coni), even where row level security would let it", () => {
  it("changes nothing, starts nothing and signs nothing", async () => {
    const fallido = await material({ estado: "fallido", motivo: "sin_texto" })
    const listo = await material({ estado: "listo", rol: "estrategia" })
    await sembrarFicha(listo, IDEAS)
    await almacen.subir(`materiales/${listo}/texto-original.txt`, new TextEncoder().encode("hola"), "text/plain")
    const antes = await Promise.all([fila(fallido), fila(listo)])

    const resultados = [
      await reintentarMaterial(deps(wav), fallido),
      await reprocesarMaterial(deps(wav), listo),
      await editarMaterial(deps(wav), { materialId: listo, autorId: otroAutor, rol: "evidencia" }),
      await editarFicha(deps(wav), {
        materialId: listo,
        resumen: "De WAV",
        ideasClave: IDEAS,
        citas: [],
        fuente: { autor: null, anio: null, enlace: null },
      }),
      await crearAutor(deps(wav), { nombre: `De WAV ${SUFIJO}`, credencial: "", tipo: "persona" }),
      await pedirTextoOriginal(deps(wav), listo),
    ]

    expect(resultados).toEqual(Array.from({ length: 6 }, () => ({ ok: false, error: SOLO_CONI })))
    expect(await Promise.all([fila(fallido), fila(listo)])).toEqual(antes)
    expect(disparos).toEqual([])
    const { rows } = await pool.query("select resumen from public.fichas where material_id = $1", [listo])
    expect(rows[0]?.resumen).toBe("Un resumen")
    const { rowCount } = await pool.query("select 1 from public.autores where nombre = $1", [`De WAV ${SUFIJO}`])
    expect(rowCount).toBe(0)
  })
})

describe("reintentarMaterial con un proveedor en pausa", () => {
  const PAUSA = "La Biblioteca está en pausa. Ya le avisamos a WAV."
  const abrir = (proveedor: string) =>
    pool.query("select public.abrir_pausa_de_proveedor($1, 'pago', 'x')", [proveedor])
  const cerrarTodas = () => pool.query("delete from public.pausas_de_proveedor")

  it("refuses while Claude is paused and starts nothing", async () => {
    const id = await material({ estado: "fallido", motivo: "sin_texto" })
    await abrir("claude")
    try {
      expect(await reintentarMaterial(deps(coni), id)).toEqual({ ok: false, error: PAUSA })
      expect(await fila(id)).toMatchObject({ estado: "fallido" })
      expect(disparos).toEqual([])
    } finally {
      await cerrarTodas()
    }
  })

  it("still works with only a Voyage pause open (A6)", async () => {
    const id = await material({ estado: "fallido", motivo: "sin_texto" })
    await abrir("voyage")
    try {
      expect(await reintentarMaterial(deps(coni), id)).toEqual({ ok: true })
    } finally {
      await cerrarTodas()
    }
  })
})
