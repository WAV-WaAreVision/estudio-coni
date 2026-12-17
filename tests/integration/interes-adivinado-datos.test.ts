import type { SupabaseClient } from "@supabase/supabase-js"
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest"
import { leerAciertos, leerAdivinanzas, leerCalificadosParaAdivinar } from "@/lib/datos/interes-adivinado"
import type { Database } from "@/lib/supabase/database.types"
import { pool } from "./db"
import { limpiarFusiones, tema, vec } from "./fusiones-comun"
import { clienteDeConi } from "./sesion-coni"

let coni: SupabaseClient<Database>
beforeAll(async () => {
  coni = await clienteDeConi()
})
afterAll(() => pool.end())
beforeEach(limpiarFusiones)
afterEach(limpiarFusiones)

// Committed rows: the Supabase client reads through its own connection.
const fila = (temaId: string, red: string, nivel: string, extra: { adivinado?: string; en?: string } = {}) =>
  pool.query(
    `insert into public.tema_calificaciones (tema_id, red, nivel, origen, nivel_adivinado, creada_en)
     values ($1, $2, $3, 'temas', $4, coalesce($5::timestamptz, now()))`,
    [temaId, red, nivel, extra.adivinado ?? null, extra.en ?? null],
  )

/** Ten topics rated «alto» in `red` around axis 0. */
async function diezAltos(red: string) {
  for (let i = 0; i < 10; i++) await fila(await tema(`B${i}`, vec({ 0: 1, [10 + i]: 0.05 * (i + 1) })), red, "alto")
}

describe("leerAdivinanzas", () => {
  it("maps each unrated topic's guess per network", async () => {
    await diezAltos("linkedin")
    const nuevo = await tema("Nuevo", vec({ 0: 1, 1: 0.1 }))
    const lejos = await tema("Lejos", vec({ 500: 1 }))

    const mapa = await leerAdivinanzas(coni, { red: "linkedin" })
    expect(mapa.get(nuevo)?.linkedin).toMatchObject({
      nivel: "alto",
      motivo: "adivinado",
      territorioNuevo: false,
      vecinos: expect.arrayContaining([expect.any(String)]),
    })
    expect(typeof mapa.get(nuevo)?.linkedin?.seguridad).toBe("number")
    expect(mapa.get(lejos)?.linkedin).toMatchObject({ nivel: null, motivo: "territorio_nuevo", territorioNuevo: true })
    expect(mapa.get(nuevo)?.instagram).toBeUndefined()
  })

  it("reads both networks without a filter and one topic with it, leaving rated ones out", async () => {
    await diezAltos("linkedin")
    const nuevo = await tema("Nuevo", vec({ 0: 1, 1: 0.1 }))
    const calificado = await tema("Calificado", vec({ 0: 1, 2: 0.1 }))
    await fila(calificado, "instagram", "bajo")

    const todo = await leerAdivinanzas(coni)
    expect(todo.get(nuevo)).toMatchObject({
      linkedin: { motivo: "adivinado" },
      instagram: { motivo: "pocos_calificados", seguridad: null },
    })
    expect(todo.get(calificado)?.instagram).toBeUndefined()

    const solo = await leerAdivinanzas(coni, { tema: calificado })
    expect([...solo.keys()]).toEqual([calificado])
    expect(solo.get(calificado)?.instagram).toBeUndefined()
    expect(solo.get(calificado)?.linkedin?.motivo).toBe("adivinado")
  })
})

describe("leerAciertos", () => {
  it("reads the Santiago month of `ahora`", async () => {
    const a = await tema("A", vec({ 0: 1 }))
    const b = await tema("B", vec({ 1: 1 }))
    const c = await tema("C", vec({ 2: 1 }))
    await fila(a, "linkedin", "alto", { adivinado: "alto", en: "2026-12-10T12:00:00Z" })
    await fila(b, "linkedin", "bajo", { adivinado: "alto", en: "2026-12-11T12:00:00Z" })
    // 30-11 22:00 in Santiago (UTC-3): November there, December in UTC.
    await fila(c, "linkedin", "alto", { adivinado: "alto", en: "2026-12-01T01:00:00Z" })

    expect(await leerAciertos(coni, "linkedin", Date.parse("2026-12-17T12:00:00Z"))).toEqual({ aciertos: 1, total: 2 })
    expect(await leerAciertos(coni, "instagram", Date.parse("2026-12-17T12:00:00Z"))).toEqual({
      aciertos: 0,
      total: 0,
    })
  })
})

describe("leerCalificadosParaAdivinar", () => {
  it("counts her own ratings in the network, not a merge's inherited one (3b)", async () => {
    await diezAltos("linkedin")
    const heredado = await tema("Heredado", vec({ 0: 1, 40: 0.2 }))
    await pool.query(
      "insert into public.tema_calificaciones (tema_id, red, nivel, origen) values ($1, 'linkedin', 'alto', 'fusion')",
      [heredado],
    )
    expect(await leerCalificadosParaAdivinar(coni, "linkedin")).toBe(10)
    expect(await leerCalificadosParaAdivinar(coni, "instagram")).toBe(0)
  })
})
