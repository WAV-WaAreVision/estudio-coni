import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest"
import { leerInteresDelMotor } from "@/lib/motor/datos"
import { pool } from "./db"
import { limpiarFusiones, tema, vec } from "./fusiones-comun"
import { clienteDeServicio } from "./servicio"

afterAll(() => pool.end())
beforeEach(limpiarFusiones)
afterEach(limpiarFusiones)

describe("leerInteresDelMotor", () => {
  it("reads every live rated topic's current value per network with service_role", async () => {
    // The default rhythm: three months, so a rating 90 days old weighs half.
    await pool.query("update public.ajustes set ritmo_interes_linkedin = 3, ritmo_interes_instagram = 3")
    const t = await tema("T", vec({ 0: 1 }))
    await pool.query(
      `insert into public.tema_calificaciones (tema_id, red, nivel, origen, creada_en)
       values ($1, 'linkedin', 'alto', 'temas', now() - interval '90 days'), ($1, 'instagram', 'bajo', 'temas', now())`,
      [t],
    )
    const interes = await leerInteresDelMotor(clienteDeServicio())
    expect(interes.get(t)).toEqual([
      { red: "instagram", nivel: "bajo", valor: -1 },
      { red: "linkedin", nivel: "alto", valor: 0.5 },
    ])
  })
})
