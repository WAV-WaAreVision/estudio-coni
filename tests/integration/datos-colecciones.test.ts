import { randomUUID } from "node:crypto"
import type { SupabaseClient } from "@supabase/supabase-js"
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest"
import {
  leerColeccion,
  leerEstadoDeGuardado,
  listarColecciones,
  listarColeccionesBreves,
} from "@/lib/datos/colecciones"
import type { Database } from "@/lib/supabase/database.types"
import { pool } from "./db"
import { afirmacion, reiniciarHuellas, tema, vec } from "./huellas-comun"
import { clienteDeConi, clienteDelMantenedor } from "./sesion-coni"
import { borrarSembrado, sembrarAutor, sembrarIdeas, sembrarMaterial } from "./siembra-biblioteca"

let coni: SupabaseClient<Database>
let wav: SupabaseClient<Database>
const sembrados = { materiales: [] as string[], autores: [] as string[] }

async function limpiar(): Promise<void> {
  await pool.query("delete from public.colecciones")
  await borrarSembrado(sembrados.materiales, [], sembrados.autores)
  sembrados.materiales = []
  sembrados.autores = []
  await reiniciarHuellas()
}

async function coleccion(nombre: string): Promise<string> {
  const { rows } = await pool.query<{ id: string }>(
    "insert into public.colecciones (nombre) values ($1) returning id",
    [nombre],
  )
  return rows[0]?.id ?? ""
}

/** A claim in a material of its own, so marking that material for deletion touches nothing else. */
async function ideaEnOtroMaterial(texto: string): Promise<{ idea: string; material: string }> {
  const autor = await sembrarAutor(`Autor colecciones ${texto}`)
  const material = await sembrarMaterial({ titulo: `Material ${texto}`, autorId: autor })
  sembrados.autores.push(autor)
  sembrados.materiales.push(material)
  await sembrarIdeas(material, autor, null, 1, { texto })
  const { rows } = await pool.query<{ id: string }>("select id from public.afirmaciones where material_id = $1", [
    material,
  ])
  return { idea: rows[0]?.id ?? "", material }
}

async function guardar(coleccionId: string, afirmacionId: string, puente: string | null, agregada: string) {
  await pool.query(
    `insert into public.coleccion_afirmaciones (coleccion_id, afirmacion_id, tema_puente_id, agregada_en)
     values ($1, $2, $3, $4)`,
    [coleccionId, afirmacionId, puente, agregada],
  )
}

/** Inserts move the date (trigger): set it last. */
async function fechar(coleccionId: string, actualizada: string) {
  await pool.query("update public.colecciones set actualizada_en = $2 where id = $1", [coleccionId, actualizada])
}

/** What confirmar_voz with rol 'publico' does to a claim that was already saved. */
async function perderAutor(afirmacionId: string) {
  await pool.query("update public.afirmaciones set autor_id = null where id = $1", [afirmacionId])
}

beforeAll(async () => {
  coni = await clienteDeConi()
  wav = await clienteDelMantenedor()
})
beforeEach(limpiar)
afterAll(async () => {
  await limpiar()
  await pool.end()
})

describe("listarColecciones", () => {
  it("lists newest change first and counts only ideas whose material stays", async () => {
    const a = await afirmacion(null, { texto: "Una" })
    const { idea: b, material } = await ideaEnOtroMaterial("Otra")
    const vieja = await coleccion("Vieja")
    const nueva = await coleccion("Nueva")
    await guardar(nueva, a, null, "2026-12-01T00:00:00Z")
    await guardar(nueva, b, null, "2026-12-02T00:00:00Z")
    await pool.query("update public.materiales set borrar_desde = now() where id = $1", [material])
    await fechar(vieja, "2026-11-01T00:00:00Z")
    await fechar(nueva, "2026-12-03T00:00:00Z")
    const lista = await listarColecciones(coni)
    expect(lista.map((c) => [c.nombre, c.ideas])).toEqual([
      ["Nueva", 1],
      ["Vieja", 0],
    ])
    expect(await listarColecciones(wav)).toEqual([])
  })

  it("breaks ties on the date by id, whatever order the rows were written in", async () => {
    const ids = Array.from({ length: 5 }, () => randomUUID()).sort()
    for (const id of [...ids].reverse()) {
      await pool.query("insert into public.colecciones (id, nombre, actualizada_en) values ($1, $2, $3)", [
        id,
        `Empate ${id}`,
        "2026-12-01T00:00:00Z",
      ])
    }
    expect((await listarColecciones(coni)).map((c) => c.id)).toEqual(ids)
  })

  it("still counts a saved idea that lost its author later", async () => {
    const a = await afirmacion(null, { texto: "Sin autor ahora" })
    const id = await coleccion("Huérfanas")
    await guardar(id, a, null, "2026-12-01T00:00:00Z")
    await perderAutor(a)
    expect((await listarColecciones(coni)).map((c) => [c.nombre, c.ideas])).toEqual([["Huérfanas", 1]])
  })
})

describe("listarColeccionesBreves", () => {
  it("lists id and name only, newest change first with ties by id, and nothing for WAV", async () => {
    const vieja = await coleccion("Vieja")
    const nueva = await coleccion("Nueva")
    const ids = Array.from({ length: 2 }, () => randomUUID()).sort()
    for (const id of [...ids].reverse()) {
      await pool.query("insert into public.colecciones (id, nombre, actualizada_en) values ($1, $2, $3)", [
        id,
        `Empate ${id}`,
        "2026-12-02T00:00:00Z",
      ])
    }
    await fechar(vieja, "2026-11-01T00:00:00Z")
    await fechar(nueva, "2026-12-03T00:00:00Z")
    expect(await listarColeccionesBreves(coni)).toEqual([
      { id: nueva, nombre: "Nueva" },
      ...ids.map((id) => ({ id, nombre: `Empate ${id}` })),
      { id: vieja, nombre: "Vieja" },
    ])
    expect(await listarColeccionesBreves(wav)).toEqual([])
  })
})

describe("leerColeccion", () => {
  it("gives the ideas newest first with their bridge topic, author and topic, and null for an unknown id", async () => {
    const puente = await tema("Puente", vec({ 5: 1 }))
    const propio = await tema("Propio", vec({ 6: 1 }))
    const a = await afirmacion(null, { texto: "Primera", tema: propio })
    const b = await afirmacion(null, { texto: "Segunda", excluida: true })
    const id = await coleccion("Para el lunes")
    await guardar(id, a, puente, "2026-12-01T00:00:00Z")
    await guardar(id, b, null, "2026-12-02T00:00:00Z")
    const detalle = await leerColeccion(coni, id)
    expect(detalle).toMatchObject({ id, nombre: "Para el lunes" })
    expect(detalle?.ideas.map((i) => i.texto)).toEqual(["Segunda", "Primera"])
    expect(detalle?.ideas[0]).toMatchObject({ oculta: true, temaPuente: null })
    expect(detalle?.ideas[1]).toMatchObject({
      afirmacionId: a,
      temaId: propio,
      temaNombre: "Propio",
      temaPuente: { id: puente, nombre: "Puente" },
      autorNombre: "Autor huellas",
    })
    expect(await leerColeccion(coni, "00000000-0000-4000-8000-000000000000")).toBeNull()
    expect(await leerColeccion(wav, id)).toBeNull()
  })

  it("breaks ties on the date by claim id, whatever order they were saved in", async () => {
    const ideas: string[] = []
    for (let i = 0; i < 5; i++) ideas.push(await afirmacion(null, { texto: `Empate ${i}` }))
    const id = await coleccion("Empates")
    const enOrden = [...ideas].sort()
    for (const idea of [...enOrden].reverse()) await guardar(id, idea, null, "2026-12-01T00:00:00Z")
    expect((await leerColeccion(coni, id))?.ideas.map((i) => i.afirmacionId)).toEqual(enOrden)
  })

  it("leaves out the ideas whose material is on its way out", async () => {
    const a = await afirmacion(null, { texto: "Se queda" })
    const { idea: b, material } = await ideaEnOtroMaterial("Se va")
    const id = await coleccion("Con una de salida")
    await guardar(id, a, null, "2026-12-01T00:00:00Z")
    await guardar(id, b, null, "2026-12-02T00:00:00Z")
    await pool.query("update public.materiales set borrar_desde = now() where id = $1", [material])
    expect((await leerColeccion(coni, id))?.ideas.map((i) => i.texto)).toEqual(["Se queda"])
  })

  it("resolves a bridge topic merged into another to the winner", async () => {
    const ganador = await tema("Ganador", vec({ 7: 1 }))
    const perdedor = await tema("Perdedor", vec({ 8: 1 }))
    const a = await afirmacion(null, { texto: "Por el puente" })
    const id = await coleccion("Con puente fusionado")
    await guardar(id, a, perdedor, "2026-12-01T00:00:00Z")
    await pool.query("select public.fusionar_par_de_temas($1, $2)", [ganador, perdedor])
    const detalle = await leerColeccion(coni, id)
    expect(detalle?.ideas[0]?.temaPuente).toEqual({ id: ganador, nombre: "Ganador" })
  })

  it("keeps a saved idea that lost its author later, with no author name", async () => {
    const a = await afirmacion(null, { texto: "Ahora sin autor" })
    const id = await coleccion("Con una sin autor")
    await guardar(id, a, null, "2026-12-01T00:00:00Z")
    await perderAutor(a)
    const detalle = await leerColeccion(coni, id)
    expect(detalle?.ideas).toHaveLength(1)
    expect(detalle?.ideas[0]).toMatchObject({ afirmacionId: a, texto: "Ahora sin autor", autorNombre: null })
  })
})

describe("leerEstadoDeGuardado", () => {
  it("says, per claim, whether its author is confirmed and which collections hold it", async () => {
    const [a, b] = [await afirmacion(null), await afirmacion(null)]
    await perderAutor(b)
    const id = await coleccion("Una")
    await guardar(id, a, null, "2026-12-01T00:00:00Z")
    const estado = await leerEstadoDeGuardado(coni, [a, b])
    expect(estado.get(a)).toEqual({ autorConfirmado: true, guardadaEn: [{ id, nombre: "Una" }] })
    expect(estado.get(b)).toEqual({ autorConfirmado: false, guardadaEn: [] })
    expect((await leerEstadoDeGuardado(coni, [])).size).toBe(0)
  })

  it("lists the collections that hold a claim by name", async () => {
    const a = await afirmacion(null)
    const nombres = ["Zeta", "Alfa", "Media"]
    for (const nombre of nombres) await guardar(await coleccion(nombre), a, null, "2026-12-01T00:00:00Z")
    expect((await leerEstadoDeGuardado(coni, [a])).get(a)?.guardadaEn.map((c) => c.nombre)).toEqual([
      "Alfa",
      "Media",
      "Zeta",
    ])
  })
})
