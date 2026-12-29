import type { SupabaseClient } from "@supabase/supabase-js"
import { afterEach, expect, it, vi } from "vitest"
import { buscarRepetidos } from "@/lib/acciones/biblioteca"
import type { Database } from "@/lib/supabase/database.types"

afterEach(() => vi.unstubAllEnvs())

it.each([
  ["0", { ok: false, error: "Subir una carpeta todavía no está disponible." }, ["es_coni"]],
  [undefined, { ok: true, repetidos: [] }, ["es_coni", "buscar_repetidos"]],
])("searches repeated files only while the folder screen is open (%j)", async (abierta, respuesta, llamadas) => {
  vi.stubEnv("SUBIR_CARPETA_ABIERTA", abierta)
  const rpc = vi.fn(async (nombre: string) => ({ data: nombre === "es_coni" ? true : [], error: null }))
  const db = { rpc } as unknown as SupabaseClient<Database>
  expect(await buscarRepetidos({ db }, { huellas: ["a".repeat(64)] })).toEqual(respuesta)
  expect(rpc.mock.calls.map(([nombre]) => nombre)).toEqual(llamadas)
})
