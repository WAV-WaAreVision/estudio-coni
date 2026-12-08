import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { como, comoConi, comoOtra, pool } from "./db"
import { limpiarTaller, sembrarPar, tema } from "./taller-siembra"

beforeEach(limpiarTaller)
afterEach(limpiarTaller)

const comun = (temas: string[]) =>
  como(comoConi, async (c) => (await c.query("select public.taller_comun($1) as p", [temas])).rows[0].p)

describe("taller_comun", () => {
  it("handles impostor and TDAH when both have claims by the same two authors", async () => {
    const { impostor, tdah } = await sembrarPar()
    const p = await comun([impostor, tdah])
    expect(p.temas.map((t: { id: string }) => t.id)).toEqual([impostor, tdah])
    expect(p.pilares).toHaveLength(3)
    expect(p.pilares.map((x: { slug: string }) => x.slug)).not.toContain("capa-tdah")
    expect(p.autoresEnComun).toHaveLength(2)
    expect(p.afirmaciones).toEqual({ total: 4, fuertes: 2, autores: 2 })
  })

  it("handles a merged topic when the selection names the topic that was merged away", async () => {
    const { impostor, tdah } = await sembrarPar()
    const viejo = await tema("Tema tres", 2, [{ slug: "mujeres-lideres", fuerza: "baja" }])
    await pool.query("update public.temas set fusionado_en = $1 where id = $2", [tdah, viejo])
    const p = await comun([impostor, viejo])
    expect(p.temas.map((t: { id: string }) => t.id)).toEqual([impostor, tdah])
  })

  it("handles topics without claims when nothing backs them", async () => {
    const a = await tema("Síndrome del impostor", 0, [{ slug: "game-over-impostora", fuerza: "alta" }])
    const b = await tema("TDAH en adultas", 1, [{ slug: "mi-nueva-partida", fuerza: "alta" }])
    const p = await comun([a, b])
    expect(p.afirmaciones).toEqual({ total: 0, fuertes: 0, autores: 0 })
    expect(p.autoresEnComun).toEqual([])
  })

  it("returns nothing when another user asks", async () => {
    const { impostor, tdah } = await sembrarPar()
    const p = await como(
      comoOtra,
      async (c) => (await c.query("select public.taller_comun($1) as p", [[impostor, tdah]])).rows[0].p,
    )
    expect(p.temas).toEqual([])
  })
})
