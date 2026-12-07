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

  it("reads a proposal that no longer holds as no date: it is not named and goes after the dated ones", async () => {
    const firmada = await sembrarCarrusel("armando_carrusel")
    const vencida = await sembrarPieza("guion_por_aprobar")
    const fechada = await sembrarCarrusel("guion_por_aprobar", { titulo: "Con fecha" })
    // A Thursday that already passed: by its raw date it would come first and be named.
    await proponerFecha(vencida, "2020-12-03T22:00:00.000Z")
    await proponerFecha(fechada, "2099-12-10T22:00:00.000Z")

    expect(await leerSiguientePorFirmar(coni, firmada)).toEqual({
      href: `/guion/${fechada}`,
      etiqueta: `Siguiente: carrusel de LinkedIn · ${diaCorto("2099-12-10T22:00:00.000Z", "America/Santiago")}`,
    })

    await pool.query("delete from public.fechas_propuestas where pieza_id = $1", [fechada])
    expect(await leerSiguientePorFirmar(coni, firmada)).toEqual({
      href: `/guion/${vencida}`,
      etiqueta: "Siguiente: guion del reel",
    })
  })

  it("reads a proposal less than the Agenda's margin ahead, or on a signed piece's time, as no date", async () => {
    const firmada = await sembrarCarrusel("armando_carrusel")
    const pronto = await sembrarPieza("guion_por_aprobar")
    const tomada = await sembrarPieza("video_por_aprobar")
    const programada = await sembrarPieza("programado")
    const { rows } = await pool.query<{ puerta2_publicar_en: Date | null }>(
      "select puerta2_publicar_en from public.piezas where id = $1",
      [programada],
    )
    const hora = rows[0]?.puerta2_publicar_en
    if (!hora) throw new Error("La pieza programada no tiene hora")
    await proponerFecha(pronto, new Date(Date.now() + 30 * 60 * 1000).toISOString())
    await proponerFecha(tomada, hora.toISOString())

    // Neither date holds: both count as undated, the older one comes first, and no day is named.
    expect(await leerSiguientePorFirmar(coni, firmada)).toEqual({
      href: `/guion/${pronto}`,
      etiqueta: "Siguiente: guion del reel",
    })
  })
})
