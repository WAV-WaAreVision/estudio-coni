import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest"
import { procesarMaterial } from "@/lib/ingesta/procesar"
import { pool, sinLimiteFijado } from "./db"
import {
  almacenEnMemoria,
  crearMaterial,
  deps,
  fixture,
  gastos,
  limpiar,
  material,
  simularClaude,
  simularVoyage,
  TEXTO_CHILENO,
} from "./procesar-comun"

const lotes: string[] = []

beforeEach(sinLimiteFijado)
afterEach(async () => {
  await limpiar()
  await pool.query("delete from public.lotes where id = any($1)", [lotes.splice(0)])
})
afterAll(() => pool.end())

const EN_PAUSA = "La carpeta está en pausa."
/** Three chunks of claims. */
const LARGO =
  `${"La ansiedad es una alarma que se calibra con el tiempo y con la práctica diaria. ".repeat(40)}\n\n`.repeat(8)

async function nuevoLote(max = 1): Promise<string> {
  const { rows } = await pool.query<{ id: string }>(
    `insert into public.lotes (autor_id, rol, archivos, repetidos, estimado_min_usd, estimado_max_usd, desglose,
       declaracion_sin_pacientes_en, creado_por, subida_cerrada_en)
     select id, 'referente', 1, 0, 0, $1, '{}', now(), 'c0000000-0000-4000-8000-000000000001', now()
       from public.autores where tipo = 'coni' returning id`,
    [max],
  )
  const id = rows[0]?.id ?? ""
  lotes.push(id)
  return id
}

async function enLote(lote: string, texto = TEXTO_CHILENO): Promise<string> {
  const id = await crearMaterial(almacenEnMemoria(), { tipo: "documento", texto_pegado: texto })
  await pool.query("update public.materiales set lote_id = $2, confirmado_en = now() where id = $1", [id, lote])
  return id
}

const pausar = async (lote: string): Promise<void> => {
  await pool.query("update public.lotes set pausado_en = now(), motivo_pausa = 'coni' where id = $1", [lote])
}
const seguir = async (lote: string) => {
  await pool.query("update public.lotes set pausado_en = null, motivo_pausa = null where id = $1", [lote])
  await pool.query("update public.materiales set motivo_fallo = null where lote_id = $1", [lote])
}
const terminado = async (lote: string) =>
  (await pool.query("select terminado_en is not null as t from public.lotes where id = $1", [lote])).rows[0]?.t
const corridaDe = async (id: string) =>
  (await pool.query("select corrida_id from public.materiales where id = $1", [id])).rows[0]?.corrida_id

describe("una carpeta en pausa", () => {
  it("ends a queued run without taking the material, paying or failing", async () => {
    const claude = simularClaude()
    const lote = await nuevoLote()
    const id = await enLote(lote)
    await pausar(lote)

    expect(await procesarMaterial(await deps(almacenEnMemoria()), id)).toEqual({ resultado: "en_pausa" })
    expect(claude.total).toBe(0)
    expect(await gastos(id)).toEqual([])
    expect(await corridaDe(id)).toBeNull()
    expect(await terminado(lote)).toBe(false)
  })

  it("stops before the next paid step and, after Seguir, pays only what was missing", async () => {
    const lote = await nuevoLote()
    const id = await enLote(lote, LARGO)
    const almacen = almacenEnMemoria()
    simularVoyage()
    const claude = simularClaude({ antesDeExtraer: () => pausar(lote) })

    expect(await procesarMaterial(await deps(almacen), id)).toEqual({ resultado: "en_pausa" })
    expect(claude.afirmaciones).toHaveLength(1)
    expect(await material(id)).toMatchObject({ estado: "procesando", motivo_fallo: EN_PAUSA })
    expect(await corridaDe(id)).toBeNull()

    await seguir(lote)
    expect(await procesarMaterial(await deps(almacen), id)).toEqual({ resultado: "listo" })
    expect(claude.afirmaciones).toHaveLength(3)
    expect(await terminado(lote)).toBe(true)
  })

  it("stops before the vectors too, instead of finishing without them", async () => {
    const lote = await nuevoLote()
    const id = await enLote(lote)
    simularClaude({ antesDeExtraer: () => pausar(lote) })
    const voyage = simularVoyage()
    const d = await deps(almacenEnMemoria(), { llaveVoyage: () => "pa-de-prueba" })

    expect(await procesarMaterial(d, id)).toEqual({ resultado: "en_pausa" })
    expect(voyage.n).toBe(0)
    expect((await material(id)).estado).toBe("procesando")
  })

  it("starts another run when she already went on while this one was stopping", async () => {
    const lote = await nuevoLote()
    const id = await enLote(lote, LARGO)
    simularVoyage()
    simularClaude({ antesDeExtraer: () => pausar(lote) })
    const seguidos: string[] = []
    const d = await deps(almacenEnMemoria(), { seguir: async (m) => void seguidos.push(m) })
    const rpc = d.db.rpc.bind(d.db)
    // Seguir lands between the stop and the release.
    d.db.rpc = ((nombre: string, args: unknown) =>
      nombre === "soltar_material_de_lote"
        ? seguir(lote).then(() => Reflect.apply(rpc, d.db, [nombre, args]))
        : Reflect.apply(rpc, d.db, [nombre, args])) as typeof d.db.rpc

    expect(await procesarMaterial(d, id)).toEqual({ resultado: "sigue" })
    expect(seguidos).toEqual([id])
    expect((await material(id)).motivo_fallo).toBeNull()
  })

  it("pauses the folder by itself when the real spend goes over the ceiling", async () => {
    const lote = await nuevoLote(0.001)
    const id = await enLote(lote, LARGO)
    const claude = simularClaude()

    expect(await procesarMaterial(await deps(almacenEnMemoria()), id)).toEqual({ resultado: "en_pausa" })
    expect(claude.afirmaciones).toHaveLength(1)
    const { rows } = await pool.query("select motivo_pausa from public.lotes where id = $1", [lote])
    expect(rows[0]?.motivo_pausa).toBe("desvio")
  })
})

describe("una carpeta que termina", () => {
  it("ends when its last material fails for good", async () => {
    const lote = await nuevoLote()
    const almacen = almacenEnMemoria()
    const id = await crearMaterial(almacen, {
      tipo: "documento",
      archivo: { extension: "pdf", tipo: "application/pdf", datos: await fixture("en-blanco.pdf") },
    })
    await pool.query("update public.materiales set lote_id = $2, confirmado_en = now() where id = $1", [id, lote])

    expect((await procesarMaterial(await deps(almacen), id)).resultado).toBe("fallido")
    expect(await terminado(lote)).toBe(true)
  })

  it("stays open while another material waits", async () => {
    simularClaude()
    simularVoyage()
    const lote = await nuevoLote()
    const id = await enLote(lote)
    await enLote(lote)

    expect(await procesarMaterial(await deps(almacenEnMemoria()), id)).toEqual({ resultado: "listo" })
    expect(await terminado(lote)).toBe(false)
  })
})
