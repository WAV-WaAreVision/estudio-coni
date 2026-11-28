import type { SupabaseClient } from "@supabase/supabase-js"
import { describe, expect, it } from "vitest"
import { leerGancho } from "@/lib/datos/ganchos"
import type { Database } from "@/lib/supabase/database.types"

const ID = "33333333-3333-4333-8333-333333333333"

const filaDeVista = (pilares: unknown[]) => ({
  afirmacion_id: ID,
  frase_exacta: "Nadie te lo dijo.",
  frase_sin_gancho: "Hay algo que no se dice.",
  tipo: "escena",
  certeza: "media",
  clasificado: true,
  creado_en: "2026-11-28T12:00:00Z",
  material_id: "44444444-4444-4444-8444-444444444444",
  material_titulo: "Burnout y teletrabajo",
  ubicacion: { pagina: 3 },
  autor_id: null,
  autor_nombre: null,
  tema_id: null,
  tema_nombre: null,
  pilares,
  favorito: false,
})

/** A database whose `biblioteca_de_ganchos` answers one row: the boundary, not our code. */
function dbQueResponde(fila: unknown): SupabaseClient<Database> {
  const cadena = {
    select: () => cadena,
    eq: () => cadena,
    maybeSingle: async () => ({ data: fila, error: null }),
  }
  return { from: () => cadena } as unknown as SupabaseClient<Database>
}

describe("leerGancho", () => {
  it("reads a row of the 6b view, whose pillars have no `provisorio` key, as real pillars", async () => {
    const fila = filaDeVista([{ red: "linkedin", pilar_id: "p-li", nombre: "Mujeres líderes" }])
    const gancho = await leerGancho(dbQueResponde(fila), ID)
    expect(gancho?.pilares).toEqual([{ red: "linkedin", pilarId: "p-li", nombre: "Mujeres líderes" }])
  })

  it("keeps the provisional flag of a row of the 6c-4 view", async () => {
    const fila = filaDeVista([
      { red: "linkedin", pilar_id: "p-li", nombre: "Mujeres líderes", provisorio: true },
      { red: "instagram", pilar_id: "p-ig", nombre: "Mi nueva partida", provisorio: false },
    ])
    const gancho = await leerGancho(dbQueResponde(fila), ID)
    expect(gancho?.pilares).toEqual([
      { red: "linkedin", pilarId: "p-li", nombre: "Mujeres líderes", provisorio: true },
      { red: "instagram", pilarId: "p-ig", nombre: "Mi nueva partida" },
    ])
  })
})
