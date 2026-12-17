import type { SupabaseClient } from "@supabase/supabase-js"
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { calificarTema } from "@/lib/acciones/interes"
import { ERROR_GENERICO } from "@/lib/acciones/resultado"
import { leerInteres } from "@/lib/datos/interes"
import { TEMA_NO_DISPONIBLE } from "@/lib/dominio/interes"
import type { Database } from "@/lib/supabase/database.types"
import { pool } from "./db"
import { limpiarFusiones, tema, vec } from "./fusiones-comun"
import { clienteDeConi, clienteDelMantenedor } from "./sesion-coni"

let coni: SupabaseClient<Database>
beforeAll(async () => {
  coni = await clienteDeConi()
})
afterAll(() => pool.end())
beforeEach(limpiarFusiones)
afterEach(limpiarFusiones)

const fila = (temaId: string, red: string, nivel: string) =>
  pool.query("insert into public.tema_calificaciones (tema_id, red, nivel, origen) values ($1, $2, $3, 'temas')", [
    temaId,
    red,
    nivel,
  ])

describe("leerInteres", () => {
  it("reads each topic's current level per network with its date, narrowed by network or topic", async () => {
    const a = await tema("Interés A", vec({ 0: 1 }))
    const b = await tema("Interés B", vec({ 1: 1 }))
    await fila(a, "linkedin", "bajo")
    await fila(a, "linkedin", "alto")
    await fila(a, "instagram", "medio")
    await fila(b, "linkedin", "sin")

    const todo = await leerInteres(coni)
    expect(todo.get(a)).toEqual({
      linkedin: { nivel: "alto", creadaEn: expect.any(String) },
      instagram: { nivel: "medio", creadaEn: expect.any(String) },
    })
    expect(todo.has(b)).toBe(false)
    expect([...(await leerInteres(coni, { red: "instagram" })).keys()]).toEqual([a])
    expect((await leerInteres(coni, { tema: b })).size).toBe(0)
  })
})

describe("calificarTema", () => {
  it("stores Coni's level and answers ok", async () => {
    const a = await tema("Interés A", vec({ 0: 1 }))
    expect(await calificarTema({ db: coni }, { temaId: a, red: "linkedin", nivel: "medio", origen: "temas" })).toEqual({
      ok: true,
    })
    expect((await leerInteres(coni, { tema: a })).get(a)?.linkedin?.nivel).toBe("medio")
  })

  it("says the topic is gone when it was merged meanwhile", async () => {
    const vivo = await tema("Vivo", vec({ 0: 1 }))
    const fusionado = await tema("Fusionado", vec({ 0: 1 }), { fusionado: vivo })
    expect(
      await calificarTema({ db: coni }, { temaId: fusionado, red: "linkedin", nivel: "alto", origen: "temas" }),
    ).toEqual({
      ok: false,
      error: TEMA_NO_DISPONIBLE,
    })
  })

  it("refuses WAV's session with the generic error, logged", async () => {
    const a = await tema("Interés A", vec({ 0: 1 }))
    const wav = await clienteDelMantenedor()
    const consola = vi.spyOn(console, "error").mockImplementation(() => {})
    try {
      const resultado = await calificarTema({ db: wav }, { temaId: a, red: "linkedin", nivel: "alto", origen: "temas" })
      expect(resultado).toEqual({ ok: false, error: ERROR_GENERICO })
      expect(consola).toHaveBeenCalledWith("La acción calificarTema falló", expect.any(Error))
    } finally {
      consola.mockRestore()
    }
    expect((await leerInteres(coni, { tema: a })).size).toBe(0)
  })
})
