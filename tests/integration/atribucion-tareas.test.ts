import { afterAll, afterEach, describe, expect, it } from "vitest"
import { aplicarAtribucion, probarAtribucion, revertirAtribucion } from "@/lib/atribucion/tareas"
import { turnosDelMaterial } from "@/lib/atribucion/turnos"
import { redondear } from "@/lib/ingesta/gasto-material"
import { estimarVoces } from "@/lib/ingesta/voces"
import type { AlmacenEnMemoria } from "@/lib/proveedores/almacen"
import { estimarGemini } from "@/lib/proveedores/gemini"
import { pool } from "./db"
import { ENLACE, LLAVES, simularGemini, simularYoutube, turnos, type Ventana } from "./gemini-comun"
import { almacenEnMemoria, crearMaterial, deps, limpiar, simularClaude } from "./procesar-comun"

afterEach(async () => {
  await limpiar()
  await pool.query("delete from public.autores where nombre = 'Marlynn Wei'")
})
afterAll(() => pool.end())

/** Every turn says words no other turn says, so a quote has exactly one place. */
const unicas = (inicio: number) =>
  ["alfa", "beta", "gamma", "delta", "epsilon", "zeta", "eta", "theta", "iota", "kappa"]
    .map((w) => `${w}${inicio}`)
    .join(" ")
const conTextoUnico = (v: Ventana) => turnos(v).map((s) => ({ ...s, texto: `${unicas(s.inicio)}.` }))

/** Hablante 2 (on screen as Marlynn Wei) is named and sure; Hablante 1 is the unnamed moderator. */
const VOCES = [
  {
    etiqueta: "Hablante 1",
    rol: "moderador",
    nombre: null,
    frase: null,
    frase_segundo: null,
    certeza: "baja",
    autor_existente: null,
  },
  {
    etiqueta: "Hablante 2",
    rol: "expositor",
    nombre: "Marlynn Wei",
    frase: null,
    frase_segundo: null,
    certeza: "alta",
    autor_existente: null,
  },
]

/**
 * A symposium material as prod has it: a YouTube link with a pasted transcript, already processed, with three claims
 * without minute under the material's author: two said by Hablante 2 (turns at 30 s and 90 s), one by Hablante 1 (60 s).
 */
async function simposio(almacen: AlmacenEnMemoria): Promise<{ id: string; autor: string }> {
  const id = await crearMaterial(almacen, { tipo: "link", origen_url: ENLACE, texto_pegado: "transcripción pegada" })
  const { rows } = await pool.query<{ autor_id: string }>("select autor_id from public.materiales where id = $1", [id])
  const autor = rows[0].autor_id
  for (const segundo of [30, 60, 90])
    await pool.query(
      `insert into public.afirmaciones (material_id, autor_id, tramo, ubicacion, texto, cita, tipo, evidencia, publico, dolor, emocion)
       values ($1, $2, 0, '{"pagina":null}'::jsonb, $3, $4, 'dato', 'estudio', 'líderes', 'sobrecarga', 'alivio')`,
      [id, autor, `Afirmación ${segundo}`, unicas(segundo)],
    )
  return { id, autor }
}

const estado = (id: string) =>
  pool
    .query("select id, autor_id, voz_id, ubicacion from public.afirmaciones where material_id = $1 order by texto", [
      id,
    ])
    .then((r) => r.rows)

function simularVideo() {
  simularYoutube({ segundos: 2340 })
  return { gemini: simularGemini(conTextoUnico), claude: simularClaude({ voces: VOCES }) }
}

describe("probarAtribucion", () => {
  it("pays Gemini and Claude, records one row per claim and writes no claim, voice nor author", async () => {
    const almacen = almacenEnMemoria()
    const { id } = await simposio(almacen)
    simularVideo()
    const antes = await estado(id)
    const informe = await probarAtribucion(await deps(almacen, LLAVES), { materiales: [id], topeUsd: 5 })
    expect(informe.materiales[0]).toMatchObject({ materialId: id, afirmaciones: 3, noSeguras: [] })
    const filas = await pool.query("select clase from public.atribuciones where material_id = $1", [id])
    expect(filas.rows.map((r) => r.clase)).toEqual(["seguro", "seguro", "seguro"])
    expect(await estado(id)).toEqual(antes)
    const voces = await pool.query("select count(*)::int as n from public.voces where material_id = $1", [id])
    expect(voces.rows[0].n).toBe(0)
  })

  it("refuses before paying when the estimate is above the cap", async () => {
    const almacen = almacenEnMemoria()
    const { id } = await simposio(almacen)
    simularYoutube({ segundos: 3 * 3600 })
    const gemini = simularGemini(conTextoUnico)
    await expect(probarAtribucion(await deps(almacen, LLAVES), { materiales: [id], topeUsd: 0.01 })).rejects.toThrow(
      /tope/,
    )
    expect(gemini.ventanas).toHaveLength(0)
  })

  it("estimates only the Gemini transcription and the voices, not the claim extraction it never pays", async () => {
    const almacen = almacenEnMemoria()
    const { id } = await simposio(almacen)
    simularYoutube({ segundos: 3600 })
    const gemini = simularGemini(conTextoUnico)
    const esperado = redondear(estimarGemini(3600, new Date()) + estimarVoces(2))
    await expect(probarAtribucion(await deps(almacen, LLAVES), { materiales: [id], topeUsd: 0.01 })).rejects.toThrow(
      `El estimado (US$ ${esperado}) supera el tope de US$ 0.01. No se pagó nada.`,
    )
    expect(gemini.ventanas).toHaveLength(0)
  })
})

describe("turnosDelMaterial", () => {
  it("pays Claude once for the speakers' turns and reuses them on a second call with the same lines", async () => {
    const almacen = almacenEnMemoria()
    const { id } = await simposio(almacen)
    const claude = simularClaude({
      turnos: [
        { linea: 0, etiqueta: "Hablante 1" },
        { linea: 1, etiqueta: "Hablante 2" },
      ],
    })
    const d = await deps(almacen)
    const {
      rows: [material],
    } = await pool.query("select * from public.materiales where id = $1", [id])
    const lineas: [number, number, string][] = [
      [0, 5, "Welcome."],
      [5, 9, "Thank you."],
    ]
    const primera = await turnosDelMaterial({ deps: d, material }, lineas)
    const segunda = await turnosDelMaterial({ deps: d, material }, lineas)
    expect(claude.turnos).toHaveLength(1)
    expect(primera).toEqual(segunda)
    expect(primera).toEqual({
      limite: false,
      partes: [
        { texto: "Welcome.", ubicacion: { segundo: 0, hasta: 5, hablante: "Hablante 1", pista: "voz" } },
        { texto: "Thank you.", ubicacion: { segundo: 5, hasta: 9, hablante: "Hablante 2", pista: "voz" } },
      ],
    })
    expect(almacen.claves()).toContain(`materiales/${id}/atribucion/turnos.json`)
    const gastos = await pool.query("select paso, proveedor, estado from public.gastos where clave like $1", [
      `material:${id}:%`,
    ])
    expect(gastos.rows).toEqual([{ paso: "turnos", proveedor: "anthropic", estado: "confirmado" }])
  })
})

describe("aplicarAtribucion and revertirAtribucion", () => {
  it("gives the named voice's claims their author, keeps the moderator's, and the round trip restores everything", async () => {
    const almacen = almacenEnMemoria()
    const { id, autor } = await simposio(almacen)
    simularVideo()
    const d = await deps(almacen, LLAVES)
    const antes = await estado(id)
    await probarAtribucion(d, { materiales: [id], topeUsd: 5 })
    expect(await aplicarAtribucion(d, { materiales: [id] })).toMatchObject({ conAutor: 2, soloMinuto: 1 })
    const tras = await pool.query<{ nombre: string; segundo: number }>(
      `select a.nombre, (f.ubicacion ->> 'segundo')::int as segundo
       from public.afirmaciones f join public.autores a on a.id = f.autor_id where f.material_id = $1 order by f.texto`,
      [id],
    )
    const {
      rows: [delMaterial],
    } = await pool.query("select nombre from public.autores where id = $1", [autor])
    expect(tras.rows).toEqual([
      { nombre: "Marlynn Wei", segundo: 30 },
      { nombre: delMaterial.nombre, segundo: 60 },
      { nombre: "Marlynn Wei", segundo: 90 },
    ])
    expect(await aplicarAtribucion(d, { materiales: [id] })).toMatchObject({ conAutor: 0, soloMinuto: 0 })
    await revertirAtribucion(d, { materiales: [id] })
    expect(await estado(id)).toEqual(antes)
  })

  it("refuses a new test run on an applied material before paying, until it is reverted", async () => {
    const almacen = almacenEnMemoria()
    const { id } = await simposio(almacen)
    const { gemini } = simularVideo()
    const d = await deps(almacen, LLAVES)
    await probarAtribucion(d, { materiales: [id], topeUsd: 5 })
    await aplicarAtribucion(d, { materiales: [id] })
    const pagadas = gemini.ventanas.length
    await expect(probarAtribucion(d, { materiales: [id], topeUsd: 5 })).rejects.toThrow(/revertir/)
    expect(gemini.ventanas).toHaveLength(pagadas)
    await revertirAtribucion(d, { materiales: [id] })
    await expect(revertirAtribucion(d, { materiales: [id] })).resolves.toEqual({ revertidas: 0, voces: 0, autores: 0 })
  })

  it("skips a reverted material on a later apply: no voices, no new authors, claims as before the test run", async () => {
    const almacen = almacenEnMemoria()
    const { id } = await simposio(almacen)
    simularVideo()
    const d = await deps(almacen, LLAVES)
    const antes = await estado(id)
    const autores = async () => (await pool.query("select count(*)::int as n from public.autores")).rows[0].n
    const autoresAntes = await autores()
    await probarAtribucion(d, { materiales: [id], topeUsd: 5 })
    await aplicarAtribucion(d, { materiales: [id] })
    await revertirAtribucion(d, { materiales: [id] })
    const r = await aplicarAtribucion(d, { materiales: [id] })
    expect(r).toMatchObject({ conAutor: 0, soloMinuto: 0 })
    expect(r.omitidos).toEqual([{ materialId: id, motivo: expect.stringMatching(/probar-atribucion/) }])
    const voces = await pool.query("select count(*)::int as n from public.voces where material_id = $1", [id])
    expect(voces.rows[0].n).toBe(0)
    expect(await autores()).toBe(autoresAntes)
    expect(await estado(id)).toEqual(antes)
  })

  it("keeps no transcription for aplicar when recording the matches fails", async () => {
    const almacen = almacenEnMemoria()
    const { id } = await simposio(almacen)
    simularVideo()
    const d = await deps(almacen, LLAVES)
    const db = new Proxy(d.db, {
      get(blanco, propiedad, receptor) {
        if (propiedad !== "rpc") return Reflect.get(blanco, propiedad, receptor)
        return (funcion: string, argumentos: unknown) =>
          funcion === "registrar_atribucion"
            ? Promise.resolve({ data: null, error: { message: "caída simulada" } })
            : Reflect.apply(blanco.rpc, blanco, [funcion, argumentos])
      },
    })
    await expect(probarAtribucion({ ...d, db }, { materiales: [id], topeUsd: 5 })).rejects.toThrow(/registrar/)
    expect(almacen.claves().filter((c) => c.endsWith("/atribucion/transcripcion.json"))).toEqual([])
  })

  it("leaves a signed piece's backing snapshot untouched", async () => {
    const almacen = almacenEnMemoria()
    const { id } = await simposio(almacen)
    simularVideo()
    const d = await deps(almacen, LLAVES)
    const [primera] = await estado(id)
    const respaldo = {
      teoria: { id: crypto.randomUUID(), titulo: "T", tesis: "T", porQue: "T" },
      afirmaciones: [
        {
          id: primera.id,
          texto: "Afirmación 30",
          cita: unicas(30),
          aporte: "a",
          autor: "Cuenta",
          deConi: false,
          esPersona: false,
        },
      ],
    }
    const {
      rows: [pieza],
    } = await pool.query<{ id: string }>(
      "insert into public.piezas (titulo, respaldo) values ('Firmada 5e', $1::jsonb) returning id",
      [JSON.stringify(respaldo)],
    )
    await probarAtribucion(d, { materiales: [id], topeUsd: 5 })
    await aplicarAtribucion(d, { materiales: [id] })
    const { rows } = await pool.query("select respaldo from public.piezas where id = $1", [pieza.id])
    expect(rows[0].respaldo).toEqual(respaldo)
    await pool.query("delete from public.piezas where id = $1", [pieza.id])
  })
})
