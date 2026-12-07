import type { SupabaseClient } from "@supabase/supabase-js"
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest"
import { leerSiguientePorFirmar } from "@/lib/datos/inicio"
import { diaCorto } from "@/lib/dominio/fechas"
import type { Database } from "@/lib/supabase/database.types"
import { pool } from "./db"
import { clienteDeConi } from "./sesion-coni"
import { proponerFecha, sembrarCarrusel, sembrarPieza, vaciarPiezasEIdeas } from "./siembra"

let coni: SupabaseClient<Database>

beforeAll(async () => {
  coni = await clienteDeConi()
})
// Pieces left waiting by another suite would be picked as the next one: start each test from an empty table.
beforeEach(vaciarPiezasEIdeas)
afterAll(async () => {
  await vaciarPiezasEIdeas()
  await pool.end()
})

describe("leerSiguientePorFirmar", () => {
  it("brings the piece that goes out first, with its label and address, leaving out the one signed", async () => {
    const firmada = await sembrarCarrusel("armando_carrusel")
    const tarde = await sembrarCarrusel("guion_por_aprobar", { titulo: "Más tarde" })
    const pronto = await sembrarPieza("video_por_aprobar")
    await proponerFecha(tarde, "2099-12-10T22:00:00.000Z")
    await proponerFecha(pronto, "2099-12-08T22:00:00.000Z")

    const siguiente = await leerSiguientePorFirmar(coni, firmada)

    expect(siguiente).toEqual({
      href: `/video/${pronto}`,
      etiqueta: `Siguiente: video del reel · ${diaCorto("2099-12-08T22:00:00.000Z", "America/Santiago")}`,
    })
  })

  it("answers null when nothing else waits for her signature", async () => {
    const firmada = await sembrarCarrusel("armando_carrusel")
    await sembrarPieza("programado")
    expect(await leerSiguientePorFirmar(coni, firmada)).toBeNull()
  })
})
