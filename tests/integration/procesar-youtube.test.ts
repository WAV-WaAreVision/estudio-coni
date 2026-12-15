import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest"
import { estimarTurnos } from "@/lib/atribucion/turnos"
import { lineasDeTranscripcionDeYoutube } from "@/lib/ingesta/limpiar-transcripcion-youtube"
import type { Parte } from "@/lib/ingesta/partes"
import { procesarMaterial } from "@/lib/ingesta/procesar"
import { TEXTO_LIMITE } from "@/lib/presupuesto/limite"
import type { AlmacenEnMemoria } from "@/lib/proveedores/almacen"
import { pool, sinLimiteFijado } from "./db"
import { almacenEnMemoria, crearMaterial, deps, gastos, limpiar, material, simularClaude } from "./procesar-comun"
import { ENLACE, LLAVE_YOUTUBE, simularDescripcion, TRANSCRIPCION } from "./youtube-comun"

beforeEach(sinLimiteFijado)
afterEach(limpiar)
afterAll(() => pool.end())

const TURNOS = [
  { linea: 0, etiqueta: "Hablante 1" },
  { linea: 2, etiqueta: "Hablante 2" },
]
const VOCES = [
  {
    etiqueta: "Hablante 1",
    rol: "moderador",
    nombre: "Ana Pérez",
    frase: null,
    frase_segundo: null,
    certeza: "alta",
    autor_existente: null,
  },
  {
    etiqueta: "Hablante 2",
    rol: "expositor",
    nombre: "Marlynn Wei, MD",
    frase: null,
    frase_segundo: null,
    certeza: "alta",
    autor_existente: null,
  },
]

function extraccion(almacen: AlmacenEnMemoria, id: string): { partes: Parte[]; descripcion?: string } {
  const objeto = almacen.obtener(`materiales/${id}/partes-original.json`)
  if (!objeto) throw new Error(`Falta la extracción del material ${id}`)
  return JSON.parse(new TextDecoder().decode(objeto.datos))
}

async function voces(id: string) {
  const { rows } = await pool.query<{
    etiqueta: string
    nombre: string | null
    estado: string
    origen_del_nombre: string | null
  }>(
    `select v.etiqueta, a.nombre, v.estado, v.origen_del_nombre
       from public.voces v left join public.autores a on a.id = v.autor_id
      where v.material_id = $1 order by v.etiqueta`,
    [id],
  )
  return rows
}

describe("YouTube link from its pasted transcript (#166)", () => {
  it("splits turns, names the voices from the description and keeps the title", async () => {
    const almacen = almacenEnMemoria()
    const youtube = simularDescripcion()
    const claude = simularClaude({ turnos: TURNOS, voces: VOCES })
    const id = await crearMaterial(almacen, { tipo: "link", origen_url: ENLACE, texto_pegado: TRANSCRIPCION })

    expect(await procesarMaterial(await deps(almacen, LLAVE_YOUTUBE), id)).toEqual({ resultado: "listo" })

    expect(youtube.n).toBe(1)
    expect(claude.turnos).toHaveLength(1)
    expect(claude.voces[0]).toContain("Marlynn Wei, MD (psiquiatra)")
    expect(await voces(id)).toEqual([
      { etiqueta: "Hablante 1", nombre: "Ana Pérez", estado: "confirmada", origen_del_nombre: "descripcion" },
      { etiqueta: "Hablante 2", nombre: "Marlynn Wei", estado: "confirmada", origen_del_nombre: "descripcion" },
    ])
    expect((await material(id)).titulo).toBe("Deseo en la pareja")
    expect((await gastos(id)).map((g) => g.paso)).toEqual(expect.arrayContaining(["turnos", "voces"]))
  })

  it("goes on without the description when the key is refused, naming only from speech", async () => {
    const almacen = almacenEnMemoria()
    const youtube = simularDescripcion({ estado: 400, cuerpo: { error: { errors: [{ reason: "keyInvalid" }] } } })
    const claude = simularClaude({ turnos: TURNOS })
    const id = await crearMaterial(almacen, { tipo: "link", origen_url: ENLACE, texto_pegado: TRANSCRIPCION })

    expect(await procesarMaterial(await deps(almacen, LLAVE_YOUTUBE), id)).toEqual({ resultado: "listo" })
    expect(youtube.n).toBe(1)
    expect(claude.voces).toHaveLength(1)
    expect(claude.voces[0]).not.toContain("descripcionDelVideo")
  })

  it("goes on without the description when there is no key", async () => {
    const almacen = almacenEnMemoria()
    const youtube = simularDescripcion()
    const claude = simularClaude({ turnos: TURNOS })
    const id = await crearMaterial(almacen, { tipo: "link", origen_url: ENLACE, texto_pegado: TRANSCRIPCION })

    expect(await procesarMaterial(await deps(almacen), id)).toEqual({ resultado: "listo" })
    expect(youtube.n).toBe(0)
    expect(claude.turnos).toHaveLength(1)
  })

  it("goes on without the description when YouTube's daily quota is spent", async () => {
    const almacen = almacenEnMemoria()
    const youtube = simularDescripcion({ estado: 403, cuerpo: { error: { errors: [{ reason: "quotaExceeded" }] } } })
    const claude = simularClaude({ turnos: TURNOS })
    const id = await crearMaterial(almacen, { tipo: "link", origen_url: ENLACE, texto_pegado: TRANSCRIPCION })

    expect(await procesarMaterial(await deps(almacen, LLAVE_YOUTUBE), id)).toEqual({ resultado: "listo" })
    expect(youtube.n).toBe(1)
    expect(claude.voces).toHaveLength(1)
    expect(claude.voces[0]).not.toContain("descripcionDelVideo")
    expect(extraccion(almacen, id)).not.toHaveProperty("descripcion")
    expect((await material(id)).titulo).toBeNull()
  })

  it("goes on without the description when the API does not return the video", async () => {
    const almacen = almacenEnMemoria()
    const youtube = simularDescripcion({ cuerpo: { items: [] } })
    const claude = simularClaude({ turnos: TURNOS })
    const id = await crearMaterial(almacen, { tipo: "link", origen_url: ENLACE, texto_pegado: TRANSCRIPCION })

    expect(await procesarMaterial(await deps(almacen, LLAVE_YOUTUBE), id)).toEqual({ resultado: "listo" })
    expect(youtube.n).toBe(1)
    expect(claude.voces[0]).not.toContain("descripcionDelVideo")
    expect(extraccion(almacen, id)).not.toHaveProperty("descripcion")
  })

  it("does not ask YouTube for a link whose video id is not one, and still processes the transcript", async () => {
    const almacen = almacenEnMemoria()
    const youtube = simularDescripcion()
    const claude = simularClaude({ turnos: TURNOS })
    const id = await crearMaterial(almacen, {
      tipo: "link",
      origen_url: "https://youtu.be/abc123",
      texto_pegado: TRANSCRIPCION,
    })

    expect(await procesarMaterial(await deps(almacen, LLAVE_YOUTUBE), id)).toEqual({ resultado: "listo" })
    expect(youtube.n).toBe(0)
    expect(claude.turnos).toHaveLength(1)
  })

  it("keeps the minutes, the title and the description, without voices, when the turns answer is cut", async () => {
    const almacen = almacenEnMemoria()
    simularDescripcion()
    const claude = simularClaude({ turnos: TURNOS, turnosCortadosEn: 1 })
    const id = await crearMaterial(almacen, { tipo: "link", origen_url: ENLACE, texto_pegado: TRANSCRIPCION })

    expect(await procesarMaterial(await deps(almacen, LLAVE_YOUTUBE), id)).toEqual({ resultado: "listo" })
    expect(claude.turnos).toHaveLength(1)
    expect(claude.voces).toHaveLength(0)
    expect(await voces(id)).toEqual([])
    const guardada = extraccion(almacen, id)
    expect(guardada.descripcion).toContain("Marlynn Wei, MD (psiquiatra)")
    expect(guardada.partes.length).toBeGreaterThan(0)
    for (const parte of guardada.partes) {
      expect(parte.ubicacion).toHaveProperty("segundo")
      expect(parte.ubicacion).not.toHaveProperty("hablante")
    }
    expect((await material(id)).titulo).toBe("Deseo en la pareja")
    expect((await gastos(id)).map((g) => g.paso)).toContain("turnos")
  })

  it("writes the turns estimate before paying, pauses at the month's limit there and finishes once reactivated", async () => {
    const almacen = almacenEnMemoria()
    const youtube = simularDescripcion()
    const claude = simularClaude({ turnos: TURNOS, voces: VOCES })
    const id = await crearMaterial(almacen, { tipo: "link", origen_url: ENLACE, texto_pegado: TRANSCRIPCION })
    const anterior = await pool.query<{ tope: string }>("select tope_mensual_usd::text as tope from public.ajustes")
    await pool.query("update public.ajustes set tope_mensual_usd = 0.0001")
    try {
      expect(await procesarMaterial(await deps(almacen, LLAVE_YOUTUBE), id)).toEqual({ resultado: "limite" })
      expect(claude.total).toBe(0)
      expect(almacen.obtener(`materiales/${id}/partes-original.json`)).toBeUndefined()
      const fila = await pool.query<{ estado: string; motivo_fallo: string | null; costo: number | null }>(
        "select estado, motivo_fallo, costo_estimado_usd::float8 as costo from public.materiales where id = $1",
        [id],
      )
      expect(fila.rows[0]).toEqual({
        estado: "procesando",
        motivo_fallo: TEXTO_LIMITE,
        costo: estimarTurnos(lineasDeTranscripcionDeYoutube(TRANSCRIPCION).lineas),
      })
    } finally {
      await pool.query("update public.ajustes set tope_mensual_usd = $1", [anterior.rows[0]?.tope])
    }

    expect(await procesarMaterial(await deps(almacen, LLAVE_YOUTUBE), id)).toEqual({ resultado: "listo" })
    expect(claude.turnos).toHaveLength(1)
    expect(youtube.n).toBe(2)
  })

  it("stops a YouTube link without a transcript before paying anything", async () => {
    const almacen = almacenEnMemoria()
    const youtube = simularDescripcion()
    const claude = simularClaude()
    const id = await crearMaterial(almacen, { tipo: "link", origen_url: ENLACE })
    const motivo = "Este video llegó sin transcripción. Bórralo y súbelo de nuevo pegando la transcripción."

    expect(await procesarMaterial(await deps(almacen, LLAVE_YOUTUBE), id)).toEqual({ resultado: "fallido", motivo })
    expect(await material(id)).toMatchObject({ estado: "fallido", motivo_fallo: motivo })
    expect(youtube.n).toBe(0)
    expect(claude.total).toBe(0)
    expect(await gastos(id)).toEqual([])
  })

  it("does not ask YouTube again on a retry: the description is kept with the extraction", async () => {
    const almacen = almacenEnMemoria()
    const youtube = simularDescripcion()
    simularClaude({ turnos: TURNOS, voces: VOCES, afirmacionesFallanDesde: 1 })
    const id = await crearMaterial(almacen, { tipo: "link", origen_url: ENLACE, texto_pegado: TRANSCRIPCION })
    await expect(procesarMaterial(await deps(almacen, LLAVE_YOUTUBE), id)).rejects.toThrow()

    const claude = simularClaude({ turnos: TURNOS, voces: VOCES })
    await pool.query("update public.materiales set corrida_id = null where id = $1", [id])
    expect(await procesarMaterial(await deps(almacen, LLAVE_YOUTUBE), id)).toEqual({ resultado: "listo" })
    expect(youtube.n).toBe(1)
    expect(claude.turnos).toHaveLength(0)
    expect(claude.voces).toHaveLength(0)
    expect((await voces(id)).map((v) => v.origen_del_nombre)).toEqual(["descripcion", "descripcion"])
  })
})
