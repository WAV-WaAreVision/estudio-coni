import type { SupabaseClient } from "@supabase/supabase-js"
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { combinar, descartarSugerencia } from "@/lib/acciones/taller"
import type { Database } from "@/lib/supabase/database.types"
import { pool, sinLimiteFijado } from "./db"
import { clienteDeConi, clienteDelMantenedor } from "./sesion-coni"
import { limpiarTaller, sembrarCuatroTemas, sugerencia } from "./taller-siembra"

type Db = SupabaseClient<Database>
let coni: Db
let wav: Db

const deps = (db: Db) => ({
  db,
  disparar: { taller: vi.fn(async (_ronda: string, _intento: number): Promise<void> => {}) },
  ahora: () => new Date(),
})

beforeAll(async () => {
  coni = await clienteDeConi()
  wav = await clienteDelMantenedor()
})
beforeEach(async () => {
  await limpiarTaller()
  await sinLimiteFijado()
})
afterEach(limpiarTaller)

describe("combinar from a suggestion", () => {
  it("records the suggestion and marks it combinada when Coni combines its pair", async () => {
    const { impostor, liderazgo } = await sembrarCuatroTemas()
    const id = await sugerencia([impostor, liderazgo])
    const r = await combinar(deps(coni), {
      temas: [impostor, liderazgo],
      entrada: "taller",
      ideaOrigen: null,
      sugerenciaId: id,
    })
    expect(r).toMatchObject({ ok: true })
    const { rows } = await pool.query(
      `select c.entrada, c.propuesta_por, s.estado
         from public.combinaciones c join public.taller_sugerencias s on s.id = c.sugerencia_id`,
    )
    expect(rows).toEqual([{ entrada: "sugerencia", propuesta_por: "sugerencia", estado: "combinada" }])
  })

  it("refuses a suggestion already combined with plain words", async () => {
    const { impostor, liderazgo } = await sembrarCuatroTemas()
    const id = await sugerencia([impostor, liderazgo], "combinada")
    expect(
      await combinar(deps(coni), {
        temas: [impostor, liderazgo],
        entrada: "taller",
        ideaOrigen: null,
        sugerenciaId: id,
      }),
    ).toEqual({ ok: false, error: "Esa sugerencia ya no está disponible." })
  })
})

describe("descartarSugerencia", () => {
  it("marks a suggestion descartada when Coni says «No me interesa»", async () => {
    const { impostor, liderazgo } = await sembrarCuatroTemas()
    const id = await sugerencia([impostor, liderazgo])
    expect(await descartarSugerencia({ db: coni }, { sugerenciaId: id })).toEqual({ ok: true })
    const { rows } = await pool.query("select estado from public.taller_sugerencias where id = $1", [id])
    expect(rows[0]?.estado).toBe("descartada")
  })

  it("refuses the maintainer", async () => {
    const { impostor, liderazgo } = await sembrarCuatroTemas()
    const id = await sugerencia([impostor, liderazgo])
    expect(await descartarSugerencia({ db: wav }, { sugerenciaId: id })).toEqual({
      ok: false,
      error: "Esta app es solo para Coni.",
    })
  })

  it("answers with plain words when the suggestion is no longer new", async () => {
    const { impostor, liderazgo } = await sembrarCuatroTemas()
    const id = await sugerencia([impostor, liderazgo], "descartada")
    expect(await descartarSugerencia({ db: coni }, { sugerenciaId: id })).toEqual({
      ok: false,
      error: "Esa sugerencia ya no está disponible.",
    })
  })
})
