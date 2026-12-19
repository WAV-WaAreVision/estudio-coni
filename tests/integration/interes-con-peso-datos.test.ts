import type { SupabaseClient } from "@supabase/supabase-js"
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest"
import { leerPesos } from "@/lib/datos/interes-con-peso"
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
const calificadoHace = (temaId: string, red: string, nivel: string, dias: number) =>
  pool.query(
    `insert into public.tema_calificaciones (tema_id, red, nivel, origen, creada_en)
     values ($1, $2, $3, 'temas', now() - make_interval(days => $4::int))`,
    [temaId, red, nivel, dias],
  )

describe("leerPesos", () => {
  it("maps each live rated topic's weight per network, as numbers", async () => {
    const viejo = await tema("Viejo", vec({ 0: 1 }))
    const anclado = await tema("Anclado", vec({ 1: 1 }))
    await calificadoHace(viejo, "linkedin", "alto", 100)
    await calificadoHace(viejo, "instagram", "bajo", 0)
    await calificadoHace(anclado, "linkedin", "medio", 300)
    await pool.query("insert into public.tema_anclas (tema_id, red) values ($1, 'linkedin')", [anclado])

    const pesos = await leerPesos(coni)
    expect(pesos.get(viejo)?.linkedin).toMatchObject({ nivel: "alto", anclado: false, seApaga: true })
    expect(typeof pesos.get(viejo)?.linkedin?.peso).toBe("number")
    expect(pesos.get(viejo)?.instagram).toMatchObject({ nivel: "bajo", peso: 1, valor: -1 })
    expect(pesos.get(anclado)?.linkedin).toMatchObject({ peso: 1, valor: 0, anclado: true, seApaga: false })
    expect(typeof pesos.get(anclado)?.linkedin?.renovadoEn).toBe("string")
  })

  it("narrows to one network or one topic", async () => {
    const a = await tema("A", vec({ 0: 1 }))
    const b = await tema("B", vec({ 1: 1 }))
    await calificadoHace(a, "linkedin", "alto", 0)
    await calificadoHace(a, "instagram", "alto", 0)
    await calificadoHace(b, "linkedin", "alto", 0)
    const linkedin = await leerPesos(coni, { red: "linkedin" })
    expect(linkedin.get(a)?.linkedin).toBeDefined()
    expect(linkedin.get(b)?.linkedin).toBeDefined()
    expect(linkedin.get(a)?.instagram).toBeUndefined()
    expect([...(await leerPesos(coni, { tema: a })).keys()]).toEqual([a])
  })
})
