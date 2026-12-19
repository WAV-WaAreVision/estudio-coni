import type { SupabaseClient } from "@supabase/supabase-js"
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest"
import { contarPreguntasEnInicio, leerPreguntasDeLaSemana } from "@/lib/datos/preguntas-de-interes"
import type { Database } from "@/lib/supabase/database.types"
import { pool } from "./db"
import { limpiarFusiones, tema, vec } from "./fusiones-comun"
import { clienteDeConi, clienteDelMantenedor } from "./sesion-coni"

let coni: SupabaseClient<Database>
beforeAll(async () => {
  coni = await clienteDeConi()
})
afterAll(() => pool.end())
const limpiar = async () => {
  await pool.query("delete from public.lotes_de_preguntas")
  await limpiarFusiones()
}
beforeEach(limpiar)
afterEach(limpiar)

// Committed rows: the Supabase client reads through its own connection.
const calificada = (temaId: string, red: string, nivel: string, origen = "temas") =>
  pool.query("insert into public.tema_calificaciones (tema_id, red, nivel, origen) values ($1, $2, $3, $4)", [
    temaId,
    red,
    nivel,
    origen,
  ])

/** Ten topics rated «alto» in LinkedIn around axis 0, one unrated near them and one far away. */
async function escena() {
  for (let i = 0; i < 10; i++) {
    await calificada(await tema(`Base ${i}`, vec({ 0: 1, [10 + i]: 0.05 * (i + 1) })), "linkedin", "alto")
  }
  const cerca = await tema("Cerca", vec({ 0: 1, 1: 0.1 }))
  const lejos = await tema("Lejos", vec({ 500: 1 }))
  return { cerca, lejos }
}

describe("leerPreguntasDeLaSemana", () => {
  it("reads the batch in order with names and the pending items' guesses", async () => {
    const { cerca, lejos } = await escena()
    const items = await leerPreguntasDeLaSemana(coni)
    expect(items).toHaveLength(2)
    expect(items[0]).toMatchObject({
      posicion: 1,
      temaId: cerca,
      nombre: "Cerca",
      red: "linkedin",
      estado: "pendiente",
    })
    expect(items[0]?.adivinanza).toMatchObject({ nivel: "alto", motivo: "adivinado" })
    expect(items[1]).toMatchObject({ temaId: lejos, nombre: "Lejos", estado: "pendiente" })
    expect(items[1]?.adivinanza).toMatchObject({ motivo: "territorio_nuevo", territorioNuevo: true })
  })

  it("reads a done item without a guess", async () => {
    const { cerca } = await escena()
    await leerPreguntasDeLaSemana(coni)
    await calificada(cerca, "linkedin", "medio", "preguntas")
    const [primera] = await leerPreguntasDeLaSemana(coni)
    expect(primera).toMatchObject({ temaId: cerca, estado: "respondida", adivinanza: null })
  })

  it("throws for the maintainer's session, which never builds the batch", async () => {
    await escena()
    const wav = await clienteDelMantenedor()
    await expect(leerPreguntasDeLaSemana(wav)).rejects.toThrow(/solo_coni/)
    expect((await pool.query("select 1 from public.lotes_de_preguntas")).rowCount).toBe(0)
  })
})

describe("a fading «alto» in the batch (3c)", () => {
  it("reads it with its kind and renewal, and Inicio counts it", async () => {
    const viejo = await tema("Viejo", vec({ 0: 1 }))
    await pool.query(
      `insert into public.tema_calificaciones (tema_id, red, nivel, origen, creada_en)
       values ($1, 'linkedin', 'alto', 'temas', now() - interval '100 days')`,
      [viejo],
    )
    const [item] = await leerPreguntasDeLaSemana(coni)
    expect(item).toMatchObject({
      temaId: viejo,
      tipo: "se_apaga",
      estado: "pendiente",
      nombre: "Viejo",
      adivinanza: null,
    })
    expect(Number.isNaN(Date.parse(item?.renovadoEn ?? ""))).toBe(false)
    expect(await contarPreguntasEnInicio(coni)).toBe(1)
  })

  it("reads an anchored one as «anclada», done for Inicio", async () => {
    const viejo = await tema("Viejo", vec({ 0: 1 }))
    await pool.query(
      `insert into public.tema_calificaciones (tema_id, red, nivel, origen, creada_en)
       values ($1, 'linkedin', 'alto', 'temas', now() - interval '100 days')`,
      [viejo],
    )
    await leerPreguntasDeLaSemana(coni)
    await pool.query("insert into public.tema_anclas (tema_id, red) values ($1, 'linkedin')", [viejo])
    const [item] = await leerPreguntasDeLaSemana(coni)
    expect(item).toMatchObject({ temaId: viejo, tipo: "se_apaga", estado: "anclada" })
    expect(await contarPreguntasEnInicio(coni)).toBe(0)
  })

  it("reads a guess with no renewal", async () => {
    await escena()
    const [item] = await leerPreguntasDeLaSemana(coni)
    expect(item).toMatchObject({ tipo: "adivinanza", renovadoEn: null })
  })
})

describe("contarPreguntasEnInicio", () => {
  it("counts the pending items", async () => {
    const { cerca } = await escena()
    expect(await contarPreguntasEnInicio(coni)).toBe(2)
    await calificada(cerca, "linkedin", "bajo")
    expect(await contarPreguntasEnInicio(coni)).toBe(1)
  })
})
