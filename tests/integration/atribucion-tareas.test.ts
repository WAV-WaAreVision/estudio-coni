import { afterAll, afterEach, describe, expect, it } from "vitest"
import type { Linea } from "@/lib/atribucion/json3"
import { aplicarAtribucion, probarAtribucion, revertirAtribucion } from "@/lib/atribucion/tareas"
import { estimarTurnos, huellaDeTurnos, turnosDelMaterial } from "@/lib/atribucion/turnos"
import { redondear } from "@/lib/ingesta/gasto-material"
import { estimarVoces } from "@/lib/ingesta/voces"
import type { AlmacenEnMemoria } from "@/lib/proveedores/almacen"
import { GUIA_DE_TURNOS, MODELO_POR_TAREA, pedidoDeTurnos } from "@/lib/proveedores/anthropic"
import { pool } from "./db"
import { almacenEnMemoria, crearMaterial, deps, limpiar, simularClaude } from "./procesar-comun"
import { ENLACE, ID } from "./youtube-comun"

afterEach(async () => {
  await limpiar()
  await pool.query(
    "delete from public.autores where nombre in ('Marlynn Wei', 'Carolyn Test', 'Carolyn Tst', 'Carolyn Pérez', 'Carolyn A Mano', 'Clínica Test', 'Borrada Test')",
  )
})
afterAll(() => pool.end())

/** Every turn says words no other turn says, so a quote has exactly one place. */
const unicas = (inicio: number) =>
  ["alfa", "beta", "gamma", "delta", "epsilon", "zeta", "eta", "theta", "iota", "kappa"]
    .map((w) => `${w}${inicio}`)
    .join(" ")

/**
 * The video's captions: one line every 30 s, each with its own words; the host introduces Marlynn Wei at second 0 and
 * YouTube marked the speaker changes at 30 s and 60 s with «>>».
 */
const LINEAS: Linea[] = [0, 30, 60, 90, 120].map((inicio) => [
  inicio,
  inicio + 30,
  inicio === 0 ? `${unicas(0)}. Please welcome Marlynn Wei.` : `${inicio <= 60 ? ">> " : ""}${unicas(inicio)}.`,
])
const subtitulos = (idVideo: string) => (idVideo === ID ? LINEAS : null)

/** Hablante 1 hosts and opens every other line; Hablante 2 speaks at 30 s and 90 s. */
const TURNOS = [
  { linea: 0, etiqueta: "Hablante 1" },
  { linea: 1, etiqueta: "Hablante 2" },
  { linea: 2, etiqueta: "Hablante 1" },
  { linea: 3, etiqueta: "Hablante 2" },
  { linea: 4, etiqueta: "Hablante 1" },
]

/** Hablante 2 is introduced by name, so it is sure; Hablante 1 is the unnamed moderator. */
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
    frase: "Please welcome Marlynn Wei.",
    frase_segundo: 0,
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

const simularVideo = () => simularClaude({ turnos: TURNOS, voces: VOCES })

describe("probarAtribucion", () => {
  it("pays the turns and the voices, records one row per claim and writes no claim, voice nor author", async () => {
    const almacen = almacenEnMemoria()
    const { id } = await simposio(almacen)
    const claude = simularVideo()
    const antes = await estado(id)
    const informe = await probarAtribucion(await deps(almacen), { materiales: [id], topeUsd: 5, subtitulos })
    expect(informe.materiales[0]).toMatchObject({ materialId: id, afirmaciones: 3, noSeguras: [] })
    expect(informe.omitidos).toEqual([])
    expect(informe.materiales[0]?.turnos).toEqual({ cambios: 4, sinMarca: 2, marcasIgnoradas: 0 })
    expect([claude.turnos.length, claude.voces.length]).toEqual([1, 1])
    const filas = await pool.query(
      "select clase, etiqueta, segundo from public.atribuciones where material_id = $1 order by segundo",
      [id],
    )
    expect(filas.rows).toEqual([
      { clase: "seguro", etiqueta: "Hablante 2", segundo: 30 },
      { clase: "seguro", etiqueta: "Hablante 1", segundo: 60 },
      { clase: "seguro", etiqueta: "Hablante 2", segundo: 90 },
    ])
    expect(await estado(id)).toEqual(antes)
    const voces = await pool.query("select count(*)::int as n from public.voces where material_id = $1", [id])
    expect(voces.rows[0].n).toBe(0)
  })

  it("refuses before paying when the turns and up to 8 voices are estimated above the cap", async () => {
    const almacen = almacenEnMemoria()
    const { id } = await simposio(almacen)
    const claude = simularVideo()
    const esperado = redondear(estimarTurnos(LINEAS) + estimarVoces(8))
    await expect(
      probarAtribucion(await deps(almacen), { materiales: [id], topeUsd: 0.0001, subtitulos }),
    ).rejects.toThrow(`El estimado (US$ ${esperado}) supera el tope de US$ 0.0001. No se pagó nada.`)
    expect(claude.total).toBe(0)
  })

  it("skips a video without saved captions and pays nothing for it", async () => {
    const almacen = almacenEnMemoria()
    const { id } = await simposio(almacen)
    const claude = simularVideo()
    const informe = await probarAtribucion(await deps(almacen), {
      materiales: [id],
      topeUsd: 5,
      subtitulos: () => null,
    })
    expect(informe.omitidos).toEqual([{ materialId: id, motivo: "No hay subtítulos guardados para este video." }])
    expect(informe.materiales).toEqual([])
    expect(claude.total).toBe(0)
  })

  it("skips a video whose captions file has no lines, as if it had none", async () => {
    const almacen = almacenEnMemoria()
    const { id } = await simposio(almacen)
    const claude = simularVideo()
    const informe = await probarAtribucion(await deps(almacen), { materiales: [id], topeUsd: 5, subtitulos: () => [] })
    expect(informe.omitidos).toEqual([{ materialId: id, motivo: "No hay subtítulos guardados para este video." }])
    expect(claude.total).toBe(0)
  })

  it("skips a material whose turns ran out of tokens, keeps what it cost, and goes on with the next", async () => {
    const almacen = almacenEnMemoria()
    const cortado = await simposio(almacen)
    const siguiente = await simposio(almacen)
    simularClaude({ turnos: TURNOS, voces: VOCES, turnosCortadosEn: 1 })
    const informe = await probarAtribucion(await deps(almacen), {
      materiales: [cortado.id, siguiente.id],
      topeUsd: 5,
      subtitulos,
    })
    expect(informe.omitidos).toEqual([{ materialId: cortado.id, motivo: expect.stringMatching(/sin espacio/) }])
    expect(informe.materiales.map((m) => m.materialId)).toEqual([siguiente.id])
    const gastos = await pool.query("select estado, real_usd from public.gastos where clave like $1", [
      `material:${cortado.id}:turnos:%`,
    ])
    expect(gastos.rows).toEqual([{ estado: "confirmado", real_usd: expect.anything() }])
    expect(Number(gastos.rows[0].real_usd)).toBeGreaterThan(0)
    const procesado = informe.materiales[0]?.costoUsd ?? 0
    expect(informe.costoUsd).toBeCloseTo(procesado + Number(gastos.rows[0].real_usd), 4)
  })

  it("does not pay the turns nor the voices again on a rerun", async () => {
    const almacen = almacenEnMemoria()
    const { id } = await simposio(almacen)
    const claude = simularVideo()
    const d = await deps(almacen)
    await probarAtribucion(d, { materiales: [id], topeUsd: 5, subtitulos })
    const informe = await probarAtribucion(d, { materiales: [id], topeUsd: 5, subtitulos })
    expect(claude.total).toBe(2)
    expect(informe.materiales[0]).toMatchObject({ afirmaciones: 3, costoUsd: expect.any(Number) })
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
      turnos: { cambios: 1, sinMarca: 1, marcasIgnoradas: 0 },
      partes: [
        { texto: "Welcome.", ubicacion: { segundo: 0, hasta: 5, hablante: "Hablante 1", pista: "voz" } },
        { texto: "Thank you.", ubicacion: { segundo: 5, hasta: 9, hablante: "Hablante 2", pista: "voz" } },
      ],
    })
    const guardado = almacen.obtener(`materiales/${id}/atribucion/turnos.json`)
    expect(JSON.parse(new TextDecoder().decode(guardado?.datos)).datos.huella).toBe(
      huellaDeTurnos({
        modelo: MODELO_POR_TAREA.separarTurnos.modelo,
        guia: GUIA_DE_TURNOS,
        pedido: pedidoDeTurnos(lineas),
      }),
    )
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
    const d = await deps(almacen)
    const antes = await estado(id)
    await probarAtribucion(d, { materiales: [id], topeUsd: 5, subtitulos })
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
    const claude = simularVideo()
    const d = await deps(almacen)
    await probarAtribucion(d, { materiales: [id], topeUsd: 5, subtitulos })
    await aplicarAtribucion(d, { materiales: [id] })
    const pagadas = claude.total
    await expect(probarAtribucion(d, { materiales: [id], topeUsd: 5, subtitulos })).rejects.toThrow(/revertir/)
    expect(claude.total).toBe(pagadas)
    await revertirAtribucion(d, { materiales: [id] })
    await expect(revertirAtribucion(d, { materiales: [id] })).resolves.toEqual({ revertidas: 0, voces: 0, autores: 0 })
  })

  it("skips a reverted material on a later apply: no voices, no new authors, claims as before the test run", async () => {
    const almacen = almacenEnMemoria()
    const { id } = await simposio(almacen)
    simularVideo()
    const d = await deps(almacen)
    const antes = await estado(id)
    const autores = async () => (await pool.query("select count(*)::int as n from public.autores")).rows[0].n
    const autoresAntes = await autores()
    await probarAtribucion(d, { materiales: [id], topeUsd: 5, subtitulos })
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
    const d = await deps(almacen)
    const db = new Proxy(d.db, {
      get(blanco, propiedad, receptor) {
        if (propiedad !== "rpc") return Reflect.get(blanco, propiedad, receptor)
        return (funcion: string, argumentos: unknown) =>
          funcion === "registrar_atribucion"
            ? Promise.resolve({ data: null, error: { message: "caída simulada" } })
            : Reflect.apply(blanco.rpc, blanco, [funcion, argumentos])
      },
    })
    await expect(probarAtribucion({ ...d, db }, { materiales: [id], topeUsd: 5, subtitulos })).rejects.toThrow(
      /registrar/,
    )
    expect(almacen.claves().filter((c) => c.endsWith("/atribucion/transcripcion.json"))).toEqual([])
  })

  it("leaves a signed piece's backing snapshot untouched", async () => {
    const almacen = almacenEnMemoria()
    const { id } = await simposio(almacen)
    simularVideo()
    const d = await deps(almacen)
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
    await probarAtribucion(d, { materiales: [id], topeUsd: 5, subtitulos })
    await aplicarAtribucion(d, { materiales: [id] })
    const { rows } = await pool.query("select respaldo from public.piezas where id = $1", [pieza.id])
    expect(rows[0].respaldo).toEqual(respaldo)
    await pool.query("delete from public.piezas where id = $1", [pieza.id])
  })
})

describe("aplicarAtribucion with names confirmed by list", () => {
  const voz = (id: string, etiqueta: string) =>
    pool
      .query(
        `select v.estado, v.certeza, v.nombre_propuesto, v.nombre_de_claude, v.origen_del_nombre, a.nombre as autor
         from public.voces v left join public.autores a on a.id = v.autor_id
         where v.material_id = $1 and v.etiqueta = $2`,
        [id, etiqueta],
      )
      .then((r) => r.rows[0])
  const autoresLlamados = (nombre: string) =>
    pool.query("select id from public.autores where nombre = $1", [nombre]).then((r) => r.rows.length)

  it("confirms an unnamed voice on a rerun, gives its claims the new author, and revertir undoes it all", async () => {
    const almacen = almacenEnMemoria()
    const { id } = await simposio(almacen)
    simularVideo()
    const d = await deps(almacen)
    const antes = await estado(id)
    await probarAtribucion(d, { materiales: [id], topeUsd: 5, subtitulos })
    expect(await aplicarAtribucion(d, { materiales: [id] })).toMatchObject({ conAutor: 2, soloMinuto: 1 })
    expect(await voz(id, "Hablante 1")).toMatchObject({ estado: "propuesta", autor: null })

    const confirmar = [{ materialId: id, etiqueta: "Hablante 1", nombre: "  Carolyn Test " }]
    expect(await aplicarAtribucion(d, { materiales: [id], confirmar })).toMatchObject({ conAutor: 1, soloMinuto: 0 })
    expect(await voz(id, "Hablante 1")).toEqual({
      estado: "confirmada",
      certeza: "alta",
      nombre_propuesto: "Carolyn Test",
      nombre_de_claude: false,
      origen_del_nombre: null,
      autor: "Carolyn Test",
    })
    const conAutor = await pool.query<{ nombre: string }>(
      `select a.nombre from public.afirmaciones f join public.autores a on a.id = f.autor_id
       where f.material_id = $1 order by f.texto`,
      [id],
    )
    expect(conAutor.rows.map((r) => r.nombre)).toEqual(["Marlynn Wei", "Carolyn Test", "Marlynn Wei"])

    await revertirAtribucion(d, { materiales: [id] })
    expect(await estado(id)).toEqual(antes)
    expect(await autoresLlamados("Carolyn Test")).toBe(0)
  })

  it("keeps a name confirmed by list on a later aplicar without the list", async () => {
    const almacen = almacenEnMemoria()
    const { id } = await simposio(almacen)
    simularVideo()
    const d = await deps(almacen)
    await probarAtribucion(d, { materiales: [id], topeUsd: 5, subtitulos })
    await aplicarAtribucion(d, {
      materiales: [id],
      confirmar: [{ materialId: id, etiqueta: "Hablante 1", nombre: "Carolyn Test" }],
    })
    const tras = await estado(id)
    expect(await aplicarAtribucion(d, { materiales: [id] })).toMatchObject({ conAutor: 0, soloMinuto: 0 })
    expect(await voz(id, "Hablante 1")).toMatchObject({ estado: "confirmada", autor: "Carolyn Test" })
    expect(await estado(id)).toEqual(tras)
    await revertirAtribucion(d, { materiales: [id] })
  })

  it("leaves a voice Coni confirmed in the app as she left it on a later aplicar without the list", async () => {
    const almacen = almacenEnMemoria()
    const { id } = await simposio(almacen)
    simularVideo()
    const d = await deps(almacen)
    await probarAtribucion(d, { materiales: [id], topeUsd: 5, subtitulos })
    await aplicarAtribucion(d, { materiales: [id] })
    const {
      rows: [autor],
    } = await pool.query<{ id: string }>(
      "insert into public.autores (nombre, tipo) values ('Carolyn Test', 'persona') returning id",
    )
    await pool.query(
      `update public.voces set estado = 'confirmada', autor_id = $2, confirmada_en = now()
       where material_id = $1 and etiqueta = 'Hablante 1'`,
      [id, autor.id],
    )
    expect(await aplicarAtribucion(d, { materiales: [id] })).toMatchObject({ conAutor: 1 })
    expect(await voz(id, "Hablante 1")).toMatchObject({ estado: "confirmada", autor: "Carolyn Test" })
    await revertirAtribucion(d, { materiales: [id] })
  })

  it("reports each confirmation: the author it got, its name, whether this run created it and how the voice ended", async () => {
    const almacen = almacenEnMemoria()
    const { id } = await simposio(almacen)
    simularVideo()
    const d = await deps(almacen)
    await pool.query("insert into public.autores (nombre, tipo, alias) values ('Carolyn Pérez', 'persona', $1)", [
      ["Dra. Carolyn"],
    ])
    await probarAtribucion(d, { materiales: [id], topeUsd: 5, subtitulos })
    const confirmar = [
      { materialId: id, etiqueta: "Hablante 1", nombre: "dra. CAROLYN" },
      { materialId: id, etiqueta: "Hablante 2", nombre: "Marlynn Wei" },
    ]
    const idDe = (nombre: string) =>
      pool.query<{ id: string }>("select id from public.autores where nombre = $1", [nombre]).then((r) => r.rows[0]?.id)
    const primera = await aplicarAtribucion(d, { materiales: [id], confirmar })
    expect(primera.confirmadas).toEqual([
      {
        materialId: id,
        etiqueta: "Hablante 1",
        nombre: "dra. CAROLYN",
        autorId: await idDe("Carolyn Pérez"),
        autorNombre: "Carolyn Pérez",
        creado: false,
        estado: "confirmada",
      },
      {
        materialId: id,
        etiqueta: "Hablante 2",
        nombre: "Marlynn Wei",
        autorId: await idDe("Marlynn Wei"),
        autorNombre: "Marlynn Wei",
        creado: true,
        estado: "confirmada",
      },
    ])
    const segunda = await aplicarAtribucion(d, { materiales: [id], confirmar })
    expect(segunda.confirmadas.map((c) => c.creado)).toEqual([false, false])
    expect((await aplicarAtribucion(d, { materiales: [id] })).confirmadas).toEqual([])
    await revertirAtribucion(d, { materiales: [id] })
  })

  it("refuses before writing a voice Coni confirmed in the app, a reverted material, and a name that is no person", async () => {
    const almacen = almacenEnMemoria()
    const { id } = await simposio(almacen)
    simularVideo()
    const d = await deps(almacen)
    await probarAtribucion(d, { materiales: [id], topeUsd: 5, subtitulos })
    await aplicarAtribucion(d, { materiales: [id] })
    await pool.query("insert into public.autores (nombre, tipo) values ('Clínica Test', 'institucion')")
    await pool.query(
      "insert into public.autores (nombre, tipo, borrar_desde) values ('Borrada Test', 'persona', now())",
    )
    const confirmar = (etiqueta: string, nombre: string) => ({
      materiales: [id],
      confirmar: [{ materialId: id, etiqueta, nombre }],
    })
    const antes = await estado(id)
    await expect(aplicarAtribucion(d, confirmar("Hablante 1", "clinica test"))).rejects.toThrow(
      /«Clínica Test», que es institucion y no una persona/,
    )
    await expect(aplicarAtribucion(d, confirmar("Hablante 1", "Borrada Test"))).rejects.toThrow(/marcado para borrar/)
    await expect(aplicarAtribucion(d, confirmar("Hablante 1", "Constanza del Rosario"))).rejects.toThrow(
      /que es coni y no una persona/,
    )
    expect(await estado(id)).toEqual(antes)

    await pool.query(
      "update public.voces set confirmada_en = now() where material_id = $1 and etiqueta = 'Hablante 2'",
      [id],
    )
    await expect(aplicarAtribucion(d, confirmar("Hablante 2", "Marlynn West"))).rejects.toThrow(
      /Coni ya confirmó la voz Hablante 2/,
    )
    await revertirAtribucion(d, { materiales: [id] })
    await expect(aplicarAtribucion(d, confirmar("Hablante 1", "Carolyn Test"))).rejects.toThrow(
      /no tiene atribución registrada/,
    )
    expect(await autoresLlamados("Carolyn Test")).toBe(0)
  })

  it("refuses to name a voice Claude heard as Coni", async () => {
    const almacen = almacenEnMemoria()
    const { id } = await simposio(almacen)
    simularClaude({ turnos: TURNOS, voces: [{ ...VOCES[0], rol: "coni" }, VOCES[1]] })
    const d = await deps(almacen)
    await probarAtribucion(d, { materiales: [id], topeUsd: 5, subtitulos })
    await expect(
      aplicarAtribucion(d, {
        materiales: [id],
        confirmar: [{ materialId: id, etiqueta: "Hablante 1", nombre: "Ana" }],
      }),
    ).rejects.toThrow(/es del público o de Coni/)
  })

  it("never deletes on revertir an author made by hand between probar and aplicar and linked by the list", async () => {
    const almacen = almacenEnMemoria()
    const { id } = await simposio(almacen)
    simularVideo()
    const d = await deps(almacen)
    await probarAtribucion(d, { materiales: [id], topeUsd: 5, subtitulos })
    await pool.query("insert into public.autores (nombre, tipo) values ('Carolyn A Mano', 'persona')")
    await aplicarAtribucion(d, {
      materiales: [id],
      confirmar: [{ materialId: id, etiqueta: "Hablante 1", nombre: "Carolyn A Mano" }],
    })
    expect(await voz(id, "Hablante 1")).toMatchObject({ estado: "confirmada", autor: "Carolyn A Mano" })
    await revertirAtribucion(d, { materiales: [id] })
    expect(await autoresLlamados("Carolyn A Mano")).toBe(1)
    expect(await autoresLlamados("Marlynn Wei")).toBe(0)
  })

  it("deletes right away the author of a name a later list corrected, and revertir the corrected one", async () => {
    const almacen = almacenEnMemoria()
    const { id } = await simposio(almacen)
    simularVideo()
    const d = await deps(almacen)
    await probarAtribucion(d, { materiales: [id], topeUsd: 5, subtitulos })
    const confirmar = (nombre: string) => [{ materialId: id, etiqueta: "Hablante 1", nombre }]
    await aplicarAtribucion(d, { materiales: [id], confirmar: confirmar("Carolyn Tst") })
    expect(await autoresLlamados("Carolyn Tst")).toBe(1)
    await aplicarAtribucion(d, { materiales: [id], confirmar: confirmar("Carolyn Test") })
    expect(await voz(id, "Hablante 1")).toMatchObject({ estado: "confirmada", autor: "Carolyn Test" })
    expect(await autoresLlamados("Carolyn Tst")).toBe(0)
    await revertirAtribucion(d, { materiales: [id] })
    expect(await autoresLlamados("Carolyn Test")).toBe(0)
  })

  it("gives a confirmed name the existing author with that name or alias, whatever its accents and case", async () => {
    const almacen = almacenEnMemoria()
    const { id } = await simposio(almacen)
    simularVideo()
    const d = await deps(almacen)
    await pool.query("insert into public.autores (nombre, tipo, alias) values ('Carolyn Pérez', 'persona', $1)", [
      ["Dra. Carolyn"],
    ])
    await probarAtribucion(d, { materiales: [id], topeUsd: 5, subtitulos })
    await aplicarAtribucion(d, {
      materiales: [id],
      confirmar: [{ materialId: id, etiqueta: "Hablante 1", nombre: "dra. CAROLYN" }],
    })
    expect(await voz(id, "Hablante 1")).toMatchObject({ estado: "confirmada", autor: "Carolyn Pérez" })
    expect(await autoresLlamados("dra. CAROLYN")).toBe(0)
  })

  it("refuses a wrong list before writing anything, for every material", async () => {
    const almacen = almacenEnMemoria()
    const { id } = await simposio(almacen)
    const sinProbar = await simposio(almacen)
    simularClaude({ turnos: TURNOS, voces: [{ ...VOCES[0], rol: "publico" }, VOCES[1]] })
    const d = await deps(almacen)
    await probarAtribucion(d, { materiales: [id], topeUsd: 5, subtitulos })
    const bien = { materialId: id, etiqueta: "Hablante 2", nombre: "Marlynn Wei" }
    const casos: [Record<string, string>, RegExp][] = [
      [{ ...bien, etiqueta: "Hablante 9" }, /no tiene la voz Hablante 9/],
      [{ ...bien, etiqueta: "Hablante 1" }, /público/],
      [{ ...bien, nombre: "   " }, /nombre vacío/],
      [{ ...bien, nombre: "Marlynn \u2014 Wei" }, /raya/],
      [{ ...bien, materialId: sinProbar.id }, /no está en materiales/],
    ]
    for (const [malo, error] of casos)
      await expect(aplicarAtribucion(d, { materiales: [id], confirmar: [bien, malo as typeof bien] })).rejects.toThrow(
        error,
      )
    await expect(
      aplicarAtribucion(d, {
        materiales: [id, sinProbar.id],
        confirmar: [bien, { ...bien, materialId: sinProbar.id }],
      }),
    ).rejects.toThrow(/probar-atribucion/)
    await expect(
      aplicarAtribucion(d, { materiales: [id], confirmar: [bien, { ...bien, nombre: "Otra" }] }),
    ).rejects.toThrow(/dos veces/)
    const voces = await pool.query("select count(*)::int as n from public.voces where material_id = $1", [id])
    expect(voces.rows[0].n).toBe(0)
  })
})
