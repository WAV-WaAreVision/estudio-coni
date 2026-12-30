import type { SupabaseClient } from "@supabase/supabase-js"
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest"
import { leerLote, leerLoteEnCurso, listarLotes } from "@/lib/datos/lotes"
import { MOTIVO_LOTE_EN_PAUSA } from "@/lib/dominio/biblioteca/estado"
import type { Database } from "@/lib/supabase/database.types"
import { CONI, pool } from "./db"
import { clienteDeConi } from "./sesion-coni"
import { borrarSembrado, sembrarAutor, sembrarIdeas, sembrarMaterial, sembrarTema } from "./siembra-biblioteca"

let coni: SupabaseClient<Database>
let autor = ""
const lotes: string[] = []
const temas: string[] = []

beforeAll(async () => {
  coni = await clienteDeConi()
  autor = await sembrarAutor("Autora de carpeta 8a-2")
})
afterEach(async () => {
  await pool.query("delete from public.gastos where lote_id = any($1)", [lotes])
  await pool.query("delete from public.materiales where lote_id = any($1)", [lotes])
  await pool.query("delete from public.lotes where id = any($1)", [lotes.splice(0)])
})
afterAll(async () => {
  await borrarSembrado([], temas, [autor])
  await pool.end()
})

async function nuevoLote(terminado = false): Promise<string> {
  const { rows } = await pool.query(
    `insert into public.lotes (autor_id, rol, archivos, repetidos, estimado_min_usd, estimado_max_usd, desglose,
       declaracion_sin_pacientes_en, creado_por, subida_cerrada_en, terminado_en)
     values ($1, 'referente', 3, 2, 0.1, 0.2, '{}', now(), $2, now(), case when $3 then now() end) returning id`,
    [autor, CONI, terminado],
  )
  lotes.push(rows[0].id)
  return rows[0].id
}
async function enLote(lote: string, titulo: string, estado: "listo" | "procesando" | "fallido", motivo?: string) {
  const id = await sembrarMaterial({ titulo, autorId: autor, estado, motivo: motivo ?? null })
  await pool.query("update public.materiales set lote_id = $2, confirmado_en = now() where id = $1", [id, lote])
  return id
}

describe("leerLote", () => {
  it("brings the materials left, the confirmed spend and the visible ideas with their topic", async () => {
    const lote = await nuevoLote()
    const listo = await enLote(lote, "Listo 8a-2", "listo")
    const borrado = await enLote(lote, "Borrado 8a-2", "fallido", "x")
    await pool.query("update public.materiales set borrar_desde = now() where id = $1", [borrado])
    const tema = await sembrarTema("Tema de carpeta 8a-2")
    temas.push(tema)
    await sembrarIdeas(listo, autor, tema, 1)
    await sembrarIdeas(listo, autor, tema, 1, { excluida: true })
    for (const [n, estado, real] of [
      [1, "confirmado", 0.03],
      [2, "liberado", null],
    ])
      await pool.query(
        `insert into public.gastos (proveedor, paso, mes, estimado_usd, real_usd, estado, clave)
         values ('anthropic', 'afirmaciones', '2026-12-01', 0.05, $1, $2, $3)`,
        [real, estado, `material:${listo}:afirmaciones-${n}:${crypto.randomUUID()}`],
      )

    const leido = await leerLote(coni, lote)
    expect(leido?.lote).toMatchObject({ autor: "Autora de carpeta 8a-2", repetidos: 2 })
    expect(leido?.materiales.map(({ titulo }) => titulo)).toEqual(["Listo 8a-2"])
    expect(leido?.gastado).toBeCloseTo(0.03)
    expect(leido?.ideas).toEqual([
      { autor: { id: autor, nombre: "Autora de carpeta 8a-2" }, tema: expect.objectContaining({ id: tema }) },
    ])
  })

  it("answers null for a folder that is not there", async () => {
    expect(await leerLote(coni, crypto.randomUUID())).toBeNull()
  })
})

describe("listarLotes", () => {
  it("lists the folders with something left, newest first, with their counts", async () => {
    const [vacia, llena] = [await nuevoLote(true), await nuevoLote()]
    await enLote(llena, "a", "listo")
    await enLote(llena, "b", "procesando", MOTIVO_LOTE_EN_PAUSA)
    const lista = await listarLotes(coni)
    expect(lista.find(({ id }) => id === vacia)).toBeUndefined()
    expect(lista.find(({ id }) => id === llena)?.avance).toEqual({
      listos: 1,
      enProceso: 0,
      enEspera: 1,
      conProblemas: 0,
      total: 2,
    })
  })
})

describe("leerLoteEnCurso", () => {
  it("finds the newest folder still open and none once it ended", async () => {
    const abierta = await nuevoLote()
    await enLote(abierta, "a", "procesando")
    expect((await leerLoteEnCurso(coni))?.id).toBe(abierta)
    await pool.query("update public.lotes set terminado_en = now() where id = $1", [abierta])
    expect((await leerLoteEnCurso(coni))?.id).not.toBe(abierta)
  })

  it("is not hidden by a newer open folder that has nothing in it", async () => {
    const abierta = await nuevoLote()
    await enLote(abierta, "a", "procesando")
    await nuevoLote()
    expect((await leerLoteEnCurso(coni))?.id).toBe(abierta)
  })
})

describe("the reason of a paused folder", () => {
  it("is the same text in the database and in the app", async () => {
    const { rows } = await pool.query("select public.motivo_lote_en_pausa() as m")
    expect(rows[0]?.m).toBe(MOTIVO_LOTE_EN_PAUSA)
  })
})
