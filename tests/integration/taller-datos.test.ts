import type { SupabaseClient } from "@supabase/supabase-js"
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest"
import { leerCombinacion, leerComun, listarTemasParaElegir } from "@/lib/datos/taller"
import type { Database } from "@/lib/supabase/database.types"
import { CONI, pool } from "./db"
import { clienteDeConi } from "./sesion-coni"
import { limpiarTaller, sembrarPar } from "./taller-siembra"

let coni: SupabaseClient<Database>
beforeAll(async () => {
  coni = await clienteDeConi()
})
beforeEach(limpiarTaller)
afterEach(limpiarTaller)

describe("Taller reads", () => {
  it("presents what impostor and TDAH share with Instagram suggested", async () => {
    const { impostor, tdah } = await sembrarPar()
    const comun = await leerComun(coni, [impostor, tdah])
    expect(comun?.redSugerida).toBe("instagram")
    expect(comun?.puedeCombinar).toBe(true)
  })

  it("lists topics by name, filtered by a search, without merged ones", async () => {
    await sembrarPar()
    const todos = await listarTemasParaElegir(coni, "")
    expect(todos.map((t) => t.nombre)).toEqual(expect.arrayContaining(["Síndrome del impostor", "TDAH en adultas"]))
    const filtrados = await listarTemasParaElegir(coni, "tdah")
    expect(filtrados.map((t) => t.nombre)).toEqual(["TDAH en adultas"])
  })

  it("reads a combination with its rounds, visible options only and the dropped line", async () => {
    const { impostor, tdah, afirmaciones } = await sembrarPar()
    const { rows } = await pool.query<{ id: string }>(
      "insert into public.combinaciones (temas, entrada, creada_por) values ($1, 'temas', $2) returning id",
      [[impostor, tdah], CONI],
    )
    const id = rows[0]?.id ?? ""
    const r = await pool.query<{ id: string }>(
      "insert into public.rondas_taller (combinacion_id, numero, estado) values ($1, 1, 'lista') returning id",
      [id],
    )
    const ronda = r.rows[0]?.id
    const o = await pool.query<{ id: string }>(
      `insert into public.opciones_taller (ronda_id, orden, enfoque, red, formato, pilar, nivel_evidencia, gancho, desarrollo, visible)
       values ($1, 1, 'escena', 'instagram', 'reel', 'game-over-impostora', 'medio', 'Gancho visible', 'D', true) returning id`,
      [ronda],
    )
    await pool.query("insert into public.opcion_afirmaciones values ($1, $2, 'aporta')", [
      o.rows[0]?.id,
      afirmaciones[0],
    ])
    await pool.query(
      `insert into public.opciones_taller (ronda_id, orden, enfoque, gancho, desarrollo, visible, motivo_rechazo)
       values ($1, 2, 'caso', 'Oculta', 'D', false, 'hablaba de pacientes')`,
      [ronda],
    )
    const c = await leerCombinacion(coni, id, Date.now())
    expect(c?.temas.map((t) => t.nombre)).toEqual(["Síndrome del impostor", "TDAH en adultas"])
    expect(c?.rondas[0]?.opciones.map((x) => x.gancho)).toEqual(["Gancho visible"])
    expect(c?.rondas[0]?.opciones[0]?.respaldo[0]?.autor).toContain("Ana Pérez")
    expect(c?.rondas[0]?.opciones[0]?.respaldo[0]?.afirmacionId).toMatch(/^[0-9a-f-]{36}$/)
    expect(c?.rondas[0]?.lineaDeRechazadas).toBe("Dejé fuera 1 opción porque hablaba de pacientes.")
    expect(c?.enCurso).toBe(false)
    expect(c?.origen).toEqual({ entrada: "temas", ideaOrigen: null })
  })
})
