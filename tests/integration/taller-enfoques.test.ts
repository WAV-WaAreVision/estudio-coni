import { describe, expect, it } from "vitest"
import { ENFOQUES, NOMBRE_DE_ENFOQUE } from "@/lib/dominio/taller/seleccion"
import { pool } from "./db"

describe("nombre_de_enfoque", () => {
  it("handles every enfoque when the database names it as the app does", async () => {
    for (const enfoque of ENFOQUES) {
      const { rows } = await pool.query("select public.nombre_de_enfoque($1) as n", [enfoque])
      expect(rows[0].n).toBe(NOMBRE_DE_ENFOQUE[enfoque])
    }
  })
})
