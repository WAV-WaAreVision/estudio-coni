import type { SupabaseClient } from "@supabase/supabase-js"
import { describe, expect, it } from "vitest"
import { leerInteresDelMotor } from "@/lib/motor/datos"
import type { Database } from "@/lib/supabase/database.types"

/** A database whose `interes_con_peso` answers one row: the boundary, not our code. */
function dbQueResponde(fila: unknown): SupabaseClient<Database> {
  const cadena = {
    order: () => cadena,
    range: async () => ({ data: [fila], error: null }),
  }
  return { rpc: () => cadena } as unknown as SupabaseClient<Database>
}

const fila = (valor: unknown) => ({ tema_id: "t", red: "linkedin", nivel: "alto", valor })

describe("leerInteresDelMotor", () => {
  it("reads a numeric value that arrives as a string (3c)", async () => {
    expect((await leerInteresDelMotor(dbQueResponde(fila("0.5000")))).get("t")).toEqual([
      { red: "linkedin", nivel: "alto", valor: 0.5 },
    ])
  })

  it.each(["no es número", "Infinity", null])(
    "throws on a value that is not a finite number (%s), so the run falls back instead of sorting NaN (3c)",
    async (valor) => {
      await expect(leerInteresDelMotor(dbQueResponde(fila(valor)))).rejects.toThrow()
    },
  )
})
