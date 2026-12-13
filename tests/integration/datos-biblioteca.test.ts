import { randomUUID } from "node:crypto"
import type { SupabaseClient } from "@supabase/supabase-js"
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import {
  contarPorEstado,
  leerMapaDelMaterial,
  leerMaterialConFicha,
  leerPanelDelMaterial,
  listarAutores,
  listarFuentes,
  listarMateriales,
} from "@/lib/datos/biblioteca"
import { ocurrenciaDeFicha } from "@/lib/dominio/avisar-a-federico"
import type { Database } from "@/lib/supabase/database.types"
import { pool } from "./db"
import { clienteDeConi } from "./sesion-coni"
import {
  borrarSembrado,
  sembrarAutor,
  sembrarFicha,
  sembrarIdeaConId,
  sembrarIdeas,
  sembrarMaterial,
  sembrarTema,
  sembrarVoz,
} from "./siembra-biblioteca"

const SUFIJO = randomUUID().slice(0, 8)
const AUTORA = `Daniela Ruiz ${SUFIJO}`
const ULTIMA_IDEA = "ffffffff-ffff-4fff-bfff-ffffffffffff"

let coni: SupabaseClient<Database>
const materiales: string[] = []
const temas: string[] = []
const autores: string[] = []
let autor = ""
let empate = ""
let largo = ""
let vacio = ""
let estrategia = ""

beforeAll(async () => {
  coni = await clienteDeConi()
  autor = await sembrarAutor(AUTORA, "investigadora de confianza")
  autores.push(autor)
  const [carga, pausas, sueno, animo] = await Promise.all(
    ["Carga mental", "Pausas", "Sueño", "Ánimo"].map((nombre) => sembrarTema(`${nombre} ${SUFIJO}`)),
  )
  if (!carga || !pausas || !sueno || !animo) throw new Error("Faltan temas")
  temas.push(carga, pausas, sueno, animo)

  empate = await sembrarMaterial({ titulo: `Empate ${SUFIJO}`, autorId: autor })
  await sembrarIdeas(empate, autor, pausas, 2, { texto: "Primera" })
  await sembrarIdeas(empate, autor, carga, 2, { evidencia: "opinion" })
  await sembrarIdeas(empate, autor, sueno, 3, { excluida: true })
  await sembrarIdeas(empate, autor, null, 4)

  largo = await sembrarMaterial({ titulo: `Largo ${SUFIJO}`, autorId: autor })
  await sembrarIdeas(largo, autor, animo, 1000)
  await sembrarIdeaConId(ULTIMA_IDEA, largo, autor, carga)

  vacio = await sembrarMaterial({ titulo: `Vacío ${SUFIJO}`, autorId: autor, estado: "procesando" })
  estrategia = await sembrarMaterial({ titulo: `Plan ${SUFIJO}`, autorId: autor, rol: "estrategia" })
  await sembrarFicha(estrategia, ["Una", "Dos", "Tres", "Cuatro", "Cinco"])
  materiales.push(empate, largo, vacio, estrategia)
})

afterAll(async () => {
  await borrarSembrado(materiales, temas, autores)
  await pool.query("delete from public.fuentes where nombre like $1", [`%${SUFIJO}%`])
  await pool.end()
})

describe("listarMateriales", () => {
  it("gives each material its main topic: most ideas, ties by name, excluded and topicless ideas left out", async () => {
    const lista = await listarMateriales(coni, { autor })
    expect(lista.find((m) => m.id === empate)?.tema).toEqual({
      id: temas[0],
      nombre: `Carga mental ${SUFIJO}`,
      otros: 1,
    })
    expect(lista.find((m) => m.id === vacio)?.tema).toBeNull()
  })

  it("reads every idea of the listed materials past the 1000 rows PostgREST answers at once", async () => {
    // The idea of the other topic sorts last by id: without paging it is never read and "+1" would be missing.
    const lista = await listarMateriales(coni, { autor })
    expect(lista.find((m) => m.id === largo)?.tema).toEqual({ id: temas[3], nombre: `Ánimo ${SUFIJO}`, otros: 1 })
  })

  it("brings the author's name and the upload date, newest first", async () => {
    const lista = await listarMateriales(coni, { autor })
    expect(lista.map((m) => m.id)).toEqual([estrategia, vacio, largo, empate])
    expect(lista[0]).toMatchObject({ autor: AUTORA, autor_id: autor, rol: "estrategia", tipo: "documento" })
    expect(Number.isNaN(Date.parse(lista[0]?.creado_en ?? ""))).toBe(false)
  })

  it("filters by state, role and type", async () => {
    expect((await listarMateriales(coni, { autor, estado: "procesando" })).map((m) => m.id)).toEqual([vacio])
    expect((await listarMateriales(coni, { autor, rol: "estrategia" })).map((m) => m.id)).toEqual([estrategia])
    expect(await listarMateriales(coni, { autor, tipo: "video" })).toEqual([])
  })
})

describe("contarPorEstado", () => {
  it("counts the materials processing and with an error, as the quick filters say them", async () => {
    const { rows } = await pool.query<{ estado: string; n: number }>(
      "select estado, count(*)::int as n from public.materiales group by estado",
    )
    const cuenta = (estado: string) => rows.find((fila) => fila.estado === estado)?.n ?? 0
    const conteos = await contarPorEstado(coni)
    expect(conteos).toMatchObject({ procesando: cuenta("procesando"), fallido: cuenta("fallido") })
  })

  it("counts as working every processing material without a reason, with or without an estimate (D2)", async () => {
    const otra = await sembrarAutor(`Otra autora ${SUFIJO}`)
    autores.push(otra)
    const pausado = await sembrarMaterial({
      titulo: `Pausa ${SUFIJO}`,
      autorId: otra,
      estado: "procesando",
      motivo: "tope_mensual",
    })
    const conEstimado = await sembrarMaterial({
      titulo: `Con estimado ${SUFIJO}`,
      autorId: otra,
      estado: "procesando",
      costo: 1.2,
    })
    const sinEstimado = await sembrarMaterial({ titulo: `Sin estimado ${SUFIJO}`, autorId: otra, estado: "procesando" })
    materiales.push(pausado, conEstimado, sinEstimado)

    const { rows } = await pool.query<{ n: number }>(
      `select count(*)::int as n from public.materiales
        where estado = 'procesando' and motivo_fallo is null and borrar_desde is null`,
    )
    const conteos = await contarPorEstado(coni)
    expect(conteos.trabajando).toBe(rows[0]?.n)
    // conEstimado and sinEstimado work; pausado is counted under Procesando but does not work.
    expect(conteos.trabajando).toBeGreaterThanOrEqual(2)
    expect(conteos.procesando - conteos.trabajando).toBeGreaterThanOrEqual(1)
  })
})

describe("leerMaterialConFicha", () => {
  it("reads one material with its author's credential and its card", async () => {
    const leido = await leerMaterialConFicha(coni, estrategia)
    expect(leido?.material).toMatchObject({ id: estrategia, autor: AUTORA, credencial: "investigadora de confianza" })
    expect(leido?.ficha?.ideasClave).toEqual(["Una", "Dos", "Tres", "Cuatro", "Cinco"])
  })

  it("answers null for a material that does not exist", async () => {
    expect(await leerMaterialConFicha(coni, randomUUID())).toBeNull()
  })

  it("reads the minutes Gemini did not transcribe, and none when the column is empty (5c)", async () => {
    expect((await leerMaterialConFicha(coni, estrategia))?.material.minutos_faltantes).toBeNull()
    await pool.query(
      `update public.materiales set minutos_faltantes = '[{"desde": 2490, "hasta": 2690}]'::jsonb where id = $1`,
      [estrategia],
    )
    const leido = await leerMaterialConFicha(coni, estrategia)
    await pool.query("update public.materiales set minutos_faltantes = null where id = $1", [estrategia])
    expect(leido?.material.minutos_faltantes).toEqual([{ desde: 2490, hasta: 2690 }])
  })

  it("tells a card that cannot be read apart from no card at all", async () => {
    expect((await leerMaterialConFicha(coni, estrategia))?.fichaIlegible).toBe(false)
    expect((await leerMaterialConFicha(coni, estrategia))?.ocurrenciaDeFicha).toBeNull()
    expect((await leerMaterialConFicha(coni, empate))?.fichaIlegible).toBe(false)

    const ilegible = await sembrarMaterial({ titulo: `Ilegible ${SUFIJO}`, autorId: autor, rol: "estrategia" })
    materiales.push(ilegible)
    await sembrarFicha(ilegible, ["Una"])
    await pool.query("update public.fichas set citas = '\"rota\"'::jsonb where material_id = $1", [ilegible])
    const error = vi.spyOn(console, "error").mockImplementation(() => {})
    const leido = await leerMaterialConFicha(coni, ilegible)
    error.mockRestore()
    expect(leido?.ficha).toBeNull()
    expect(leido?.fichaIlegible).toBe(true)
    // The same fingerprint «Avisar a Federico» keys its email with, read from the stored row.
    const { rows } = await pool.query(
      "select resumen, ideas_clave, citas, fuente from public.fichas where material_id = $1",
      [ilegible],
    )
    expect(leido?.ocurrenciaDeFicha).toBe(await ocurrenciaDeFicha(rows[0]))
  })
})

async function sembrarFuente(nombre: string, extra: { anio?: number; organizador?: string } = {}): Promise<string> {
  const { rows } = await pool.query<{ id: string }>(
    "insert into public.fuentes (nombre, anio, organizador) values ($1, $2, $3) returning id",
    [nombre, extra.anio ?? null, extra.organizador ?? null],
  )
  const id = rows[0]?.id
  if (!id) throw new Error("No se creó la fuente")
  return id
}

describe("the event of a material", () => {
  it("reads the material's event and how many visible materials share it", async () => {
    const fuente = await sembrarFuente(`Simposio ${SUFIJO}`, { anio: 2025, organizador: "UC" })
    const [uno, dos, borrado] = await Promise.all(
      ["Uno", "Dos", "Borrado"].map((t) => sembrarMaterial({ titulo: `${t} ${SUFIJO}`, autorId: autor })),
    )
    if (!uno || !dos || !borrado) throw new Error("Faltan materiales")
    materiales.push(uno, dos, borrado)
    await pool.query("update public.materiales set fuente_id = $1 where id = any($2::uuid[])", [
      fuente,
      [uno, dos, borrado],
    ])
    await pool.query("update public.materiales set borrar_desde = now() where id = $1", [borrado])

    expect((await leerMaterialConFicha(coni, uno))?.fuente).toEqual({
      id: fuente,
      nombre: `Simposio ${SUFIJO}`,
      anio: 2025,
      organizador: "UC",
      enlace: null,
      materiales: 2,
    })
    expect((await leerMaterialConFicha(coni, estrategia))?.fuente).toBeNull()
    expect((await leerPanelDelMaterial(coni, uno))?.fuente).toMatchObject({ id: fuente, materiales: 2 })
    expect((await leerPanelDelMaterial(coni, estrategia))?.fuente).toBeNull()
  })
})

describe("listarFuentes", () => {
  it("lists the events alphabetically with their data", async () => {
    const id = await sembrarFuente(`Árbol ${SUFIJO}`, { anio: 2020 })
    await sembrarFuente(`Zeta ${SUFIJO}`)
    const lista = await listarFuentes(coni)
    expect(lista.find((f) => f.id === id)).toEqual({
      id,
      nombre: `Árbol ${SUFIJO}`,
      anio: 2020,
      organizador: null,
      enlace: null,
    })
    const nombres = lista.map((f) => f.nombre)
    expect(nombres).toEqual([...nombres].sort((a, b) => a.localeCompare(b, "es")))
  })
})

describe("leerMapaDelMaterial", () => {
  it("counts only the ideas that were not excluded", async () => {
    const mapa = await leerMapaDelMaterial(coni, empate)
    expect(mapa.total).toBe(8)
    expect(mapa.sinTema).toBe(4)
    expect(mapa.temas.map((tema) => tema.afirmaciones)).toEqual([2, 2])
    expect(mapa.evidencia).toEqual({ estudio: 6, opinion: 2 })
  })
})

describe("leerPanelDelMaterial", () => {
  it("brings the count and the first two ideas in the order they were taken", async () => {
    const panel = await leerPanelDelMaterial(coni, empate)
    expect(panel?.ideas).toEqual({ total: 8, primeras: ["Primera 1", "Primera 2"] })
    expect(panel?.evidencia).toEqual({ estudio: 6, opinion: 2 })
  })

  it("uses the card's key ideas for a strategy material (D9)", async () => {
    const panel = await leerPanelDelMaterial(coni, estrategia)
    expect(panel?.ideas).toEqual({ total: 5, primeras: ["Una", "Dos"] })
    expect(panel?.fichaIlegible).toBe(false)
  })

  it("says when a strategy material's card cannot be read", async () => {
    const ilegible = await sembrarMaterial({ titulo: `Panel ilegible ${SUFIJO}`, autorId: autor, rol: "estrategia" })
    materiales.push(ilegible)
    await sembrarFicha(ilegible, ["Una"])
    await pool.query("update public.fichas set citas = '\"rota\"'::jsonb where material_id = $1", [ilegible])
    const error = vi.spyOn(console, "error").mockImplementation(() => {})
    const panel = await leerPanelDelMaterial(coni, ilegible)
    error.mockRestore()
    expect(panel?.fichaIlegible).toBe(true)
    expect(panel?.ocurrenciaDeFicha).toMatch(/^f[0-9a-f]{16}$/)
    expect(panel?.ideas.total).toBe(0)
  })

  it("answers null for a material that does not exist", async () => {
    expect(await leerPanelDelMaterial(coni, randomUUID())).toBeNull()
  })
})

describe("listarAutores", () => {
  it("lists the authors alphabetically with their credential and aliases", async () => {
    const lista = await listarAutores(coni)
    expect(lista.find((a) => a.id === autor)).toEqual({
      id: autor,
      nombre: AUTORA,
      credencial: "investigadora de confianza",
      tipo: "persona",
      alias: [],
    })
    const nombres = lista.map((a) => a.nombre)
    expect(nombres).toEqual([...nombres].sort((a, b) => a.localeCompare(b, "es")))
  })

  it("lists every author past the 1000 rows PostgREST answers at once", async () => {
    const { rows } = await pool.query<{ id: string }>(
      `insert into public.autores (nombre, tipo)
       select 'Muchos ' || $1 || ' ' || n, 'persona' from generate_series(1, 1001) as n returning id`,
      [SUFIJO],
    )
    autores.push(...rows.map((fila) => fila.id))
    const lista = await listarAutores(coni)
    expect(lista.filter((a) => a.nombre.startsWith(`Muchos ${SUFIJO} `))).toHaveLength(1001)
    expect(new Set(lista.map((a) => a.id)).size).toBe(lista.length)
  })
})

describe("the voices of a material", () => {
  it("reads them by first appearance and counts the ones to confirm, leaving the audience out", async () => {
    const id = await sembrarMaterial({ titulo: `Panel ${SUFIJO}`, autorId: autor })
    materiales.push(id)
    await sembrarVoz(id, {
      etiqueta: "speaker_1",
      orden: 3,
      rol: "publico",
      nombre: "Público",
      estado: "confirmada",
      nombreDeClaude: false,
      ideasDescartadas: true,
    })
    await sembrarVoz(id, {
      etiqueta: "speaker_0",
      orden: 2,
      rol: "expositor",
      nombre: "Ana Pérez",
      frase: "Le damos la palabra a Ana.",
      segundo: 75,
      afirmaciones: 4,
      origenDelNombre: "dicho",
      primerSegundo: 70,
    })
    await sembrarVoz(id, {
      etiqueta: "speaker_2",
      orden: 1,
      rol: "moderador",
      nombre: "Moderador de este material",
      autorId: autor,
      estado: "confirmada",
      afirmaciones: 2,
    })

    const leido = await leerMaterialConFicha(coni, id)
    expect(leido?.voces).toEqual([
      expect.objectContaining({
        etiqueta: "speaker_2",
        rol: "moderador",
        nombre: AUTORA,
        autorId: autor,
        estado: "confirmada",
        afirmaciones: 2,
      }),
      {
        id: expect.any(String),
        etiqueta: "speaker_0",
        rol: "expositor",
        nombre: "Ana Pérez",
        autorId: null,
        frase: "Le damos la palabra a Ana.",
        segundo: 75,
        estado: "propuesta",
        afirmaciones: 4,
        nombreDeClaude: true,
        ideasDescartadas: false,
        origenDelNombre: "dicho",
        primerSegundo: 70,
        nombrePropuesto: "Ana Pérez",
      },
      expect.objectContaining({
        etiqueta: "speaker_1",
        rol: "publico",
        nombre: "Público",
        estado: "confirmada",
        ideasDescartadas: true,
      }),
    ])
    expect(leido?.vocesPorConfirmar).toBe(1)
    expect((await leerMaterialConFicha(coni, estrategia))?.voces).toEqual([])
    expect((await leerPanelDelMaterial(coni, id))?.vocesPorConfirmar).toBe(1)
    expect((await leerPanelDelMaterial(coni, estrategia))?.vocesPorConfirmar).toBe(0)

    const lista = await listarMateriales(coni, { autor })
    expect(lista.find((m) => m.id === id)?.vocesPorConfirmar).toBe(1)
    expect(lista.find((m) => m.id === estrategia)?.vocesPorConfirmar).toBe(0)
  })
})
