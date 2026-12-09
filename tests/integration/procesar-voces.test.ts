import { afterAll, afterEach, describe, expect, it } from "vitest"
import { estimarAfirmaciones } from "@/lib/ingesta/afirmar"
import type { Parte } from "@/lib/ingesta/partes"
import { estimarCostoRestante, estimarFicha, procesarMaterial } from "@/lib/ingesta/procesar"
import { estimarVoces } from "@/lib/ingesta/voces"
import type { AlmacenEnMemoria } from "@/lib/proveedores/almacen"
import { MAXIMO_AUTORES_PARA_VOCES } from "@/lib/proveedores/anthropic"
import { pool } from "./db"
import { almacenEnMemoria, crearMaterial, deps, gastos, limpiar, material, simularClaude } from "./procesar-comun"

const SUFIJO = crypto.randomUUID().slice(0, 8)
const LUIS = `Luis Soto ${SUFIJO}`

afterEach(async () => {
  await limpiar()
  await pool.query("delete from public.autores where nombre like $1", [`%${SUFIJO}%`])
})
afterAll(() => pool.end())

/** Each speaker's stretch is long enough to fill its own chunk, so the mock's one claim per chunk is that voice's. */
const relleno = (frase: string) => `${frase} ${"Esto se dice para llenar el tramo con palabras. ".repeat(150)}`

const TRES_VOCES = [
  {
    segundo: 0,
    hasta: 9,
    hablante: "speaker_0",
    texto: relleno(`Bienvenidos, mi nombre es ${LUIS}. Le damos la palabra a Ana.`),
  },
  { segundo: 10, hasta: 59, hablante: "speaker_1", texto: relleno("El deseo cambia con los anos en la pareja.") },
  { segundo: 60, hasta: 70, hablante: "speaker_2", texto: relleno("Una pregunta desde el publico, por favor.") },
]

const respuesta = (etiqueta: string, extra: Record<string, unknown> = {}) => ({
  etiqueta,
  rol: "expositor",
  nombre: null,
  frase: null,
  frase_segundo: null,
  certeza: "baja",
  autor_existente: null,
  ...extra,
})

const RESPUESTA_TRES_VOCES = [
  respuesta("speaker_0", { rol: "moderador", nombre: LUIS, certeza: "alta" }),
  respuesta("speaker_1", {
    nombre: "Ana Perez",
    certeza: "media",
    frase: "Le damos la palabra a Ana.",
    frase_segundo: 0,
  }),
  respuesta("speaker_2", { rol: "publico", certeza: "alta" }),
]

async function transcribir(almacen: AlmacenEnMemoria, id: string, segmentos: typeof TRES_VOCES): Promise<void> {
  await almacen.subir(
    `materiales/${id}/transcripcion.json`,
    new TextEncoder().encode(
      JSON.stringify({ gasto: { clave: `pagado-antes-${id}`, realUsd: 0.0003 }, datos: { idioma: "es", segmentos } }),
    ),
    "application/json",
  )
}

/** An audio whose transcription is already paid for: the run reads it back and never calls Scribe nor ffmpeg. */
async function audioTranscrito(almacen: AlmacenEnMemoria, segmentos: typeof TRES_VOCES): Promise<string> {
  const id = await crearMaterial(almacen, {
    tipo: "audio",
    archivo: { extension: "mp3", tipo: "audio/mpeg", datos: Uint8Array.from([1, 2, 3]) },
  })
  await transcribir(almacen, id, segmentos)
  return id
}

async function marcas(material: string) {
  const { rows } = await pool.query(
    "select etiqueta, nombre_de_claude, ideas_descartadas from public.voces where material_id = $1 order by etiqueta",
    [material],
  )
  return rows
}

interface FilaVoz {
  id: string
  etiqueta: string
  orden: number
  rol: string
  estado: string
  autor: string | null
  nombre_propuesto: string
  afirmaciones: number
}

async function voces(material: string): Promise<FilaVoz[]> {
  const { rows } = await pool.query<FilaVoz>(
    `select v.id, v.etiqueta, v.orden, v.rol, v.estado, a.nombre as autor, v.nombre_propuesto, v.afirmaciones
     from public.voces v left join public.autores a on a.id = v.autor_id
     where v.material_id = $1 order by v.etiqueta`,
    [material],
  )
  return rows
}

async function afirmaciones(material: string): Promise<{ autor: string | null; etiqueta: string | null }[]> {
  const { rows } = await pool.query<{ autor: string | null; etiqueta: string | null }>(
    `select a.nombre as autor, v.etiqueta
     from public.afirmaciones f
     left join public.autores a on a.id = f.autor_id
     left join public.voces v on v.id = f.voz_id
     where f.material_id = $1 order by f.tramo`,
    [material],
  )
  return rows
}

describe("voces al procesar", () => {
  it("names the voices once, gives each claim its voice's author and drops the audience's claims", async () => {
    const almacen = almacenEnMemoria()
    const claude = simularClaude({ voces: RESPUESTA_TRES_VOCES })
    const id = await audioTranscrito(almacen, TRES_VOCES)

    expect(await procesarMaterial(await deps(almacen), id)).toEqual({ resultado: "listo" })

    expect(claude.voces).toHaveLength(1)
    expect(claude.voces[0]).toContain("Le damos la palabra a Ana.")
    expect((await gastos(id)).filter((g) => g.paso === "voces")).toEqual([
      expect.objectContaining({ proveedor: "anthropic", estado: "confirmado" }),
    ])
    expect(almacen.obtener(`materiales/${id}/voces.json`)).toBeDefined()
    expect(await voces(id)).toEqual([
      expect.objectContaining({
        etiqueta: "speaker_0",
        orden: 1,
        rol: "moderador",
        estado: "confirmada",
        autor: LUIS,
        afirmaciones: 1,
      }),
      expect.objectContaining({
        etiqueta: "speaker_1",
        orden: 2,
        rol: "expositor",
        estado: "propuesta",
        autor: null,
        nombre_propuesto: "Ana Perez",
        afirmaciones: 1,
      }),
      expect.objectContaining({
        etiqueta: "speaker_2",
        orden: 3,
        rol: "publico",
        estado: "confirmada",
        autor: null,
        afirmaciones: 0,
      }),
    ])
    expect(await afirmaciones(id)).toEqual([
      { autor: LUIS, etiqueta: "speaker_0" },
      { autor: null, etiqueta: "speaker_1" },
    ])
    const creado = await pool.query("select tipo from public.autores where nombre = $1", [LUIS])
    expect(creado.rows).toEqual([{ tipo: "persona" }])
  })

  it("reuses an author whose name or alias matches instead of creating one", async () => {
    const almacen = almacenEnMemoria()
    const { rows } = await pool.query<{ id: string }>(
      "insert into public.autores (nombre, tipo, alias) values ($1, 'persona', $2) returning id",
      [`Luis Alberto Soto ${SUFIJO}`, [LUIS.toUpperCase()]],
    )
    simularClaude({ voces: RESPUESTA_TRES_VOCES })
    const id = await audioTranscrito(almacen, TRES_VOCES)

    await procesarMaterial(await deps(almacen), id)

    expect((await voces(id))[0]).toMatchObject({ autor: `Luis Alberto Soto ${SUFIJO}` })
    const nuevos = await pool.query("select 1 from public.autores where nombre = $1", [LUIS])
    expect(nuevos.rowCount).toBe(0)
    expect(rows[0]?.id).toBeTruthy()
  })

  it("keeps today's path for a single speaker: no voice step, the material's author on every claim", async () => {
    const almacen = almacenEnMemoria()
    const claude = simularClaude()
    const id = await audioTranscrito(
      almacen,
      TRES_VOCES.map((s) => ({ ...s, hablante: "speaker_0" })),
    )

    expect(await procesarMaterial(await deps(almacen), id)).toEqual({ resultado: "listo" })

    expect(claude.voces).toEqual([])
    expect((await gastos(id)).filter((g) => g.paso === "voces")).toEqual([])
    expect(await voces(id)).toEqual([])
    const filas = await afirmaciones(id)
    expect(filas.length).toBeGreaterThan(0)
    expect(filas.every((f) => f.autor === "Constanza del Rosario" && f.etiqueta === null)).toBe(true)
  })

  it("marks which names Claude heard and which voice's claims were not kept", async () => {
    const almacen = almacenEnMemoria()
    simularClaude({ voces: RESPUESTA_TRES_VOCES })
    const id = await audioTranscrito(almacen, TRES_VOCES)
    await procesarMaterial(await deps(almacen), id)
    expect(await marcas(id)).toEqual([
      { etiqueta: "speaker_0", nombre_de_claude: true, ideas_descartadas: false },
      { etiqueta: "speaker_1", nombre_de_claude: true, ideas_descartadas: false },
      { etiqueta: "speaker_2", nombre_de_claude: false, ideas_descartadas: true },
    ])
  })

  it("drops the old voices when the material is processed again with a single speaker", async () => {
    const almacen = almacenEnMemoria()
    simularClaude({ voces: RESPUESTA_TRES_VOCES })
    const id = await audioTranscrito(almacen, TRES_VOCES)
    await procesarMaterial(await deps(almacen), id)
    await transcribir(
      almacen,
      id,
      TRES_VOCES.map((s) => ({ ...s, hablante: "speaker_0" })),
    )
    // The extraction is read again from the new transcription, as a reprocess with another transcription would.
    await almacen.borrar(`materiales/${id}/partes-original.json`)
    await pool.query("update public.materiales set estado = 'procesando' where id = $1", [id])

    expect(await procesarMaterial(await deps(almacen), id)).toEqual({ resultado: "listo" })

    expect(await voces(id)).toEqual([])
    const filas = await afirmaciones(id)
    expect(filas.length).toBeGreaterThan(0)
    expect(filas.every((f) => f.autor === "Constanza del Rosario" && f.etiqueta === null)).toBe(true)
  })

  it("reserves the voice step for its speakers and the authors it sends, never above the estimate shown", async () => {
    const almacen = almacenEnMemoria()
    simularClaude({ voces: RESPUESTA_TRES_VOCES })
    const id = await audioTranscrito(almacen, TRES_VOCES)
    // Counted before the run: the voice step itself creates the moderator's author after paying.
    const antes = await pool.query<{ n: number }>(
      "select count(*)::int as n from public.autores where borrar_desde is null",
    )
    await procesarMaterial(await deps(almacen), id)
    const { rows } = await pool.query<{ estimado: number }>(
      "select estimado_usd::float8 as estimado from public.gastos where clave like $1 and paso = 'voces'",
      [`material:${id}:%`],
    )
    const autores = Math.min(antes.rows[0]?.n ?? 0, MAXIMO_AUTORES_PARA_VOCES)
    expect(rows[0]?.estimado).toBeCloseTo(estimarVoces(3, autores), 6)
    expect(rows[0]?.estimado).toBeLessThanOrEqual(estimarVoces(3, MAXIMO_AUTORES_PARA_VOCES))
  })

  it("does not pay the voices again when a retry follows a later failure", async () => {
    const almacen = almacenEnMemoria()
    const primera = simularClaude({ voces: RESPUESTA_TRES_VOCES, afirmacionesFallanDesde: 1 })
    const id = await audioTranscrito(almacen, TRES_VOCES)
    // The same run retries, as Trigger.dev does: it still holds the material.
    const dependencias = await deps(almacen)
    await expect(procesarMaterial(dependencias, id)).rejects.toThrow()
    expect(primera.voces).toHaveLength(1)

    const segunda = simularClaude({ voces: RESPUESTA_TRES_VOCES })
    expect(await procesarMaterial(dependencias, id)).toEqual({ resultado: "listo" })

    expect(segunda.voces).toEqual([])
    expect((await gastos(id)).filter((g) => g.paso === "voces")).toHaveLength(1)
    expect(await voces(id)).toHaveLength(3)
  })

  it("keeps the author and role Coni confirmed when the material is processed again", async () => {
    const almacen = almacenEnMemoria()
    simularClaude({ voces: RESPUESTA_TRES_VOCES })
    const id = await audioTranscrito(almacen, TRES_VOCES)
    await procesarMaterial(await deps(almacen), id)
    const { rows } = await pool.query<{ id: string }>(
      "insert into public.autores (nombre, tipo) values ($1, 'persona') returning id",
      [`Ana Confirmada ${SUFIJO}`],
    )
    await pool.query(
      `update public.voces set autor_id = $2, rol = 'expositor', estado = 'confirmada', confirmada_en = now()
       where material_id = $1 and etiqueta = 'speaker_1'`,
      [id, rows[0]?.id],
    )
    await pool.query("update public.materiales set estado = 'procesando' where id = $1", [id])

    expect(await procesarMaterial(await deps(almacen), id)).toEqual({ resultado: "listo" })

    expect((await voces(id))[1]).toMatchObject({ estado: "confirmada", autor: `Ana Confirmada ${SUFIJO}` })
    expect(await afirmaciones(id)).toEqual([
      { autor: LUIS, etiqueta: "speaker_0" },
      { autor: `Ana Confirmada ${SUFIJO}`, etiqueta: "speaker_1" },
    ])
    expect((await material(id)).estado).toBe("listo")
  })

  it("gives the claims the author Coni confirmed while the material was processing", async () => {
    const almacen = almacenEnMemoria()
    let id = ""
    simularClaude({
      voces: RESPUESTA_TRES_VOCES,
      antesDeExtraer: async () => {
        const { rows } = await pool.query<{ id: string }>(
          "insert into public.autores (nombre, tipo) values ($1, 'persona') returning id",
          [`Ana Durante ${SUFIJO}`],
        )
        await pool.query(
          `update public.voces set autor_id = $2, estado = 'confirmada', confirmada_en = now()
           where material_id = $1 and etiqueta = 'speaker_1'`,
          [id, rows[0]?.id],
        )
      },
    })
    id = await audioTranscrito(almacen, TRES_VOCES)

    expect(await procesarMaterial(await deps(almacen), id)).toEqual({ resultado: "listo" })

    expect(await afirmaciones(id)).toEqual([
      { autor: LUIS, etiqueta: "speaker_0" },
      { autor: `Ana Durante ${SUFIJO}`, etiqueta: "speaker_1" },
    ])
  })

  it("keeps, without author, the claims of a voice Coni marked as the audience when processing again", async () => {
    const almacen = almacenEnMemoria()
    simularClaude({ voces: RESPUESTA_TRES_VOCES })
    const id = await audioTranscrito(almacen, TRES_VOCES)
    await procesarMaterial(await deps(almacen), id)
    await pool.query(
      `update public.voces set autor_id = null, rol = 'publico', estado = 'confirmada', confirmada_en = now()
       where material_id = $1 and etiqueta = 'speaker_1'`,
      [id],
    )
    await pool.query("update public.materiales set estado = 'procesando' where id = $1", [id])

    expect(await procesarMaterial(await deps(almacen), id)).toEqual({ resultado: "listo" })

    expect(await afirmaciones(id)).toEqual([
      { autor: LUIS, etiqueta: "speaker_0" },
      { autor: null, etiqueta: "speaker_1" },
    ])
  })
})

describe("el estimado con voces", () => {
  const voz = (hablante: string): Parte => ({
    texto: "Hola a todas.",
    ubicacion: { segundo: 0, hablante, pista: "voz" },
  })

  it("grows with the speakers and with the authors sent", () => {
    expect(estimarVoces(2, 0)).toBeGreaterThan(0)
    expect(estimarVoces(6, 0)).toBeGreaterThan(estimarVoces(2, 0))
    expect(estimarVoces(2, 300)).toBeGreaterThan(estimarVoces(2, 0))
    expect(estimarVoces(2, 5000)).toBe(estimarVoces(2, MAXIMO_AUTORES_PARA_VOCES))
  })

  it("adds the voice step only when claims come from two or more speakers, at its worst case", () => {
    const dos = [voz("speaker_0"), voz("speaker_1")]
    const una = [voz("speaker_0"), voz("speaker_0")]
    const seis = ["0", "1", "2", "3", "4", "5"].map((n) => voz(`speaker_${n}`))
    expect(estimarCostoRestante(dos, "referente")).toBeCloseTo(
      estimarAfirmaciones(dos) + estimarVoces(2, MAXIMO_AUTORES_PARA_VOCES),
      6,
    )
    expect(estimarCostoRestante(seis, "referente")).toBeCloseTo(
      estimarAfirmaciones(seis) + estimarVoces(6, MAXIMO_AUTORES_PARA_VOCES),
      6,
    )
    expect(estimarCostoRestante(una, "referente")).toBeCloseTo(estimarAfirmaciones(una), 6)
    expect(estimarCostoRestante(dos, "estrategia")).toBeCloseTo(estimarFicha(dos), 6)
  })
})
