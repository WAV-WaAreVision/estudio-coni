import type { SupabaseClient } from "@supabase/supabase-js"
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { leerInteres } from "@/lib/datos/interes"
import { leerAdivinanzas } from "@/lib/datos/interes-adivinado"
import { leerPilares } from "@/lib/datos/pilares"
import {
  guardarSugerencias,
  leerHistorialDelTaller,
  leerIdeasDelMotor,
  leerPares,
  leerSugerenciaNueva,
  leerSugerenciasDeLaSemana,
  leerSugerenciasDescartadas,
  leerTemasParaSugerir,
} from "@/lib/datos/taller"
import { clave } from "@/lib/dominio/taller/perfil"
import type { Database } from "@/lib/supabase/database.types"
import { pool } from "./db"
import { texto, vec } from "./huellas-comun"
import { clienteDeConi } from "./sesion-coni"
import {
  ideaDelMotor,
  limpiarTaller,
  MARCA,
  sembrarCuatroTemas,
  sembrarHistorial,
  sembrarTemasConUnAutor,
  sugerencia,
  uno,
} from "./taller-siembra"

/** A Monday long past: never the current week. */
const OTRA_SEMANA = "2020-01-06"

/** The 3c weights in these tests assume the default rhythm of 3 months in both networks. */
const ritmosEnTres = () =>
  pool.query("update public.ajustes set ritmo_interes_instagram = 3, ritmo_interes_linkedin = 3 where id")

let coni: SupabaseClient<Database>
beforeAll(async () => {
  coni = await clienteDeConi()
})
beforeEach(limpiarTaller)
afterEach(limpiarTaller)

describe("reads for the Taller's learning", () => {
  it("reads every combination with who proposed it, its visible options and her reactions", async () => {
    const { impostor, tdah } = await sembrarCuatroTemas()
    await sembrarHistorial([impostor, tdah], 2)
    await sembrarHistorial([impostor, tdah], 1, "sugerencia")
    const historial = await leerHistorialDelTaller(coni)
    expect(historial).toHaveLength(3)
    expect(historial.filter((c) => c.propuestaPor === "coni")).toHaveLength(2)
    expect(historial[0]?.temas).toEqual([impostor, tdah])
    expect(historial[0]?.opciones).toHaveLength(2)
    expect(historial[0]?.opciones).toEqual(
      expect.arrayContaining([
        { enfoque: "contraste", reaccion: "guardada", motivo: null },
        { enfoque: "escena", reaccion: "descartada", motivo: "debil" },
      ]),
    )
  })

  it("reads the engine's ideas with their theory's topics and whether they are pinned", async () => {
    const { impostor, tdah, liderazgo } = await sembrarCuatroTemas()
    await ideaDelMotor([impostor, tdah], "usada")
    await ideaDelMotor([impostor, liderazgo], "idea", true)
    expect(await leerIdeasDelMotor(coni)).toEqual(
      expect.arrayContaining([
        { temas: [impostor, tdah], estado: "usada", fijada: false },
        { temas: [impostor, liderazgo], estado: "idea", fijada: true },
      ]),
    )
  })

  it("reads live topics with their pillars per network, layers left out", async () => {
    const { tdah, liderazgo } = await sembrarCuatroTemas()
    const temas = await leerTemasParaSugerir(coni, await leerPilares(coni))
    expect(temas.get(tdah)?.pilares.map((p) => p.slug)).toEqual(["mi-nueva-partida"])
    expect(
      temas
        .get(liderazgo)
        ?.pilares.map((p) => [p.slug, p.red, p.fuerza])
        .sort(),
    ).toEqual([
      ["bienestar-e-impacto", "linkedin", "media"],
      ["mujeres-lideres", "linkedin", "alta"],
    ])
    expect(temas.get(tdah)).toMatchObject({
      nombre: "TDAH en adultas",
      interes: { instagram: null, linkedin: null },
      territorioNuevo: false,
    })
  })

  it("reads each topic's interest per network as 1, 0 or -1", async () => {
    const { tdah, liderazgo } = await sembrarCuatroTemas()
    await pool.query(
      `insert into public.tema_calificaciones (tema_id, red, nivel, origen)
       values ($1, 'linkedin', 'alto', 'temas'), ($1, 'instagram', 'bajo', 'temas'), ($2, 'instagram', 'medio', 'temas')`,
      [liderazgo, tdah],
    )
    const temas = await leerTemasParaSugerir(coni, await leerPilares(coni))
    expect(temas.get(liderazgo)?.interes).toEqual({ instagram: -1, linkedin: 1 })
    expect(temas.get(tdah)?.interes).toEqual({ instagram: 0, linkedin: null })
  })

  it("logs a failed interest read and suggests without interest instead of failing the Taller", async () => {
    const { tdah } = await sembrarCuatroTemas()
    const registro = vi.spyOn(console, "error").mockImplementation(() => undefined)
    const falla = new Error("sin conexión")
    const temas = await leerTemasParaSugerir(coni, await leerPilares(coni), async () => {
      throw falla
    })
    expect(temas.get(tdah)?.interes).toEqual({ instagram: null, linkedin: null })
    expect(registro).toHaveBeenCalledWith("No pude leer el interés de los temas: sugiero sin él", falla)
    registro.mockRestore()
  })

  it("uses a guess at half the weight of her rating and marks new territory (3b)", async () => {
    // Named like `limpiarTaller`'s «Par % taller-21a» so it removes them.
    const conVector = (nombre: string, v: readonly number[]) =>
      uno(
        "insert into public.temas (nombre, descripcion, centroide) values ($1, 'd', $2::extensions.vector) returning id",
        [`Par ${nombre} ${MARCA}`, texto(v)],
      )
    for (let i = 0; i < 10; i++) {
      const id = await conVector(`Base ${i}`, vec({ 600: 1, [610 + i]: 0.05 * (i + 1) }))
      await pool.query(
        `insert into public.tema_calificaciones (tema_id, red, nivel, origen)
         values ($1, 'linkedin', 'alto', 'temas'), ($1, 'instagram', 'bajo', 'temas')`,
        [id],
      )
    }
    const cerca = await conVector("Cerca", vec({ 600: 1, 601: 0.1 }))
    const lejos = await conVector("Lejos", vec({ 700: 1 }))

    const temas = await leerTemasParaSugerir(coni, await leerPilares(coni))
    expect(temas.get(cerca)?.interes).toEqual({ instagram: -0.5, linkedin: 0.5 })
    expect(temas.get(cerca)?.territorioNuevo).toBe(false)
    expect(temas.get(lejos)?.territorioNuevo).toBe(true)
  })

  it("logs a failed guess read and suggests without guesses (3b)", async () => {
    const { tdah } = await sembrarCuatroTemas()
    const registro = vi.spyOn(console, "error").mockImplementation(() => undefined)
    const falla = new Error("caída")
    const temas = await leerTemasParaSugerir(coni, await leerPilares(coni), undefined, async () => {
      throw falla
    })
    expect(temas.get(tdah)?.territorioNuevo).toBeNull()
    expect([...temas.values()].every((t) => t.territorioNuevo === null)).toBe(true)
    expect(registro).toHaveBeenCalledWith(
      "No pude leer las adivinanzas de interés para el Taller; sigo sin ellas",
      falla,
    )
    registro.mockRestore()
  })

  it("weighs her rating by its current weight (3c)", async () => {
    await ritmosEnTres()
    const { tdah, liderazgo } = await sembrarCuatroTemas()
    await pool.query(
      `insert into public.tema_calificaciones (tema_id, red, nivel, origen, creada_en)
       values ($1, 'linkedin', 'alto', 'temas', now() - interval '90 days'),
              ($2, 'instagram', 'bajo', 'temas', now() - interval '180 days')`,
      [liderazgo, tdah],
    )
    const temas = await leerTemasParaSugerir(coni, await leerPilares(coni))
    expect(temas.get(liderazgo)?.interes.linkedin).toBe(0.5)
    expect(temas.get(tdah)?.interes.instagram).toBe(-0.25)
  })

  it("weighs a guess at half and never fades it, while its base ratings fade (3c)", async () => {
    await ritmosEnTres()
    // Named like `limpiarTaller`'s «Par % taller-21a» so it removes them.
    const conVector = (nombre: string, v: readonly number[]) =>
      uno(
        "insert into public.temas (nombre, descripcion, centroide) values ($1, 'd', $2::extensions.vector) returning id",
        [`Par ${nombre} ${MARCA}`, texto(v)],
      )
    const bases: string[] = []
    for (let i = 0; i < 10; i++) {
      const id = await conVector(`Base ${i}`, vec({ 600: 1, [610 + i]: 0.05 * (i + 1) }))
      bases.push(id)
      await pool.query(
        `insert into public.tema_calificaciones (tema_id, red, nivel, origen, creada_en)
         values ($1, 'linkedin', 'alto', 'temas', now() - interval '180 days'),
                ($1, 'instagram', 'bajo', 'temas', now() - interval '180 days')`,
        [id],
      )
    }
    const cerca = await conVector("Cerca", vec({ 600: 1, 601: 0.1 }))

    const temas = await leerTemasParaSugerir(coni, await leerPilares(coni))
    expect(temas.get(cerca)?.interes).toEqual({ instagram: -0.5, linkedin: 0.5 })
    expect(temas.get(bases[0] ?? "")?.interes).toEqual({ instagram: -0.25, linkedin: 0.25 })
  })

  it("falls back to bare levels and logs it when the weights cannot be read (3c)", async () => {
    const { liderazgo } = await sembrarCuatroTemas()
    await pool.query(
      `insert into public.tema_calificaciones (tema_id, red, nivel, origen, creada_en)
       values ($1, 'linkedin', 'alto', 'temas', now() - interval '90 days')`,
      [liderazgo],
    )
    const registro = vi.spyOn(console, "error").mockImplementation(() => undefined)
    const falla = new Error("caída")
    const temas = await leerTemasParaSugerir(coni, await leerPilares(coni), leerInteres, leerAdivinanzas, async () => {
      throw falla
    })
    expect(temas.get(liderazgo)?.interes.linkedin).toBe(1)
    expect(registro).toHaveBeenCalledWith("No pude leer el peso del interés para el Taller; sigo sin él", falla)
    registro.mockRestore()
  })

  it("reads every pair of topics", async () => {
    const { impostor, tdah } = await sembrarCuatroTemas()
    const pares = await leerPares(coni)
    expect(pares).toHaveLength(6)
    expect(pares.find((p) => clave(p.a, p.b) === clave(impostor, tdah))?.autoresComunes).toBe(2)
  })

  it("reads every pair past PostgREST's 1000 rows, each once", async () => {
    await sembrarTemasConUnAutor(46)
    const pares = await leerPares(coni)
    expect(pares).toHaveLength(1035)
    expect(new Set(pares.map((p) => clave(p.a, p.b))).size).toBe(1035)
    expect(pares.every((p) => p.autoresComunes === 1)).toBe(true)
  })

  it("reads nothing for the current week while only another week has suggestions", async () => {
    const { impostor, liderazgo } = await sembrarCuatroTemas()
    await sugerencia([impostor, liderazgo], "nueva", OTRA_SEMANA)
    expect(await leerSugerenciasDeLaSemana(coni)).toEqual({ hay: false, nuevas: [] })
  })

  it("saves the current week's suggestions and reads the new ones with names, then the discarded pairs", async () => {
    const { impostor, tdah, liderazgo, autocuidado } = await sembrarCuatroTemas()
    await guardarSugerencias(coni, [
      { temas: [impostor, liderazgo], razon: "R1", exploracion: false, origen: "aprendizaje", puntaje: 0.9 },
      { temas: [liderazgo, autocuidado], razon: "R2", exploracion: true, origen: "aprendizaje", puntaje: 0.1 },
    ])
    const semana = await leerSugerenciasDeLaSemana(coni)
    expect(semana.hay).toBe(true)
    expect(semana.nuevas.map((s) => [s.razon, s.exploracion, s.temas.map((t) => t.nombre)])).toEqual([
      ["R1", false, ["Liderazgo femenino", "Síndrome del impostor"]],
      ["R2", true, ["Autocuidado", "Liderazgo femenino"]],
    ])

    const descartada = await sugerencia([tdah, autocuidado], "descartada", OTRA_SEMANA)
    await sugerencia([autocuidado, tdah], "descartada", "2020-01-13")
    expect(await leerSugerenciasDescartadas(coni)).toEqual([[tdah, autocuidado].sort(), [tdah, autocuidado].sort()])
    expect(await leerSugerenciaNueva(coni, descartada)).toBeNull()
    const nueva = semana.nuevas[0]?.id ?? ""
    expect(await leerSugerenciaNueva(coni, nueva)).toEqual({ id: nueva, temas: [impostor, liderazgo].sort() })
  })

  it("drops a suggestion once one of its topics was merged into another", async () => {
    const { impostor, tdah, liderazgo, autocuidado } = await sembrarCuatroTemas()
    await guardarSugerencias(coni, [
      { temas: [impostor, liderazgo], razon: "R1", exploracion: false, origen: "aprendizaje", puntaje: 0.9 },
      { temas: [tdah, autocuidado], razon: "R2", exploracion: false, origen: "aprendizaje", puntaje: 0.5 },
    ])
    await pool.query("update public.temas set fusionado_en = $1 where id = $2", [impostor, liderazgo])
    const semana = await leerSugerenciasDeLaSemana(coni)
    expect(semana.nuevas.map((s) => s.razon)).toEqual(["R2"])
  })

  it("breaks a tie in score by id, whatever order the rows were stored in", async () => {
    const { impostor, tdah, liderazgo } = await sembrarCuatroTemas()
    const ultima = "ffffffff-ffff-4fff-8fff-ffffffffffff"
    const primera = "00000000-0000-4000-8000-000000000000"
    for (const [id, temas] of [
      [ultima, [impostor, liderazgo]],
      [primera, [impostor, tdah]],
    ] as const) {
      await pool.query(
        `insert into public.taller_sugerencias (id, semana, temas, razon, puntaje)
         values ($1, public.semana_del_taller(), array(select x from unnest($2::uuid[]) as x order by x), 'R', 0.5)`,
        [id, temas],
      )
    }
    expect((await leerSugerenciasDeLaSemana(coni)).nuevas.map((s) => s.id)).toEqual([primera, ultima])
  })
})
