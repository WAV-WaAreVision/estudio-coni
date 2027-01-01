import { randomUUID } from "node:crypto"
import type { SupabaseClient } from "@supabase/supabase-js"
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest"
import { confirmarMaterial, crearMaterial, type DepsSubir } from "@/lib/acciones/biblioteca"
import {
  cancelarLote,
  cerrarSubida,
  type DepsLotes,
  deshacerCancelacion,
  NO_PUDE_SEGUIR,
  pausarLote,
  reintentarLote,
  seguirLote,
} from "@/lib/acciones/lotes"
import { registrarAviso } from "@/lib/avisos/registro"
import type { DatosDeAviso } from "@/lib/avisos/tipos"
import { CARPETA_CANCELADA } from "@/lib/dominio/biblioteca/subir"
import { atenderLotes } from "@/lib/mantenimiento/lotes"
import { almacenEnMemoria } from "@/lib/proveedores/almacen"
import { notificadorEnMemoria } from "@/lib/proveedores/avisos"
import type { Database } from "@/lib/supabase/database.types"
import { CONI, pool } from "./db"
import { clienteDeServicio } from "./servicio"
import { clienteDeConi } from "./sesion-coni"
import { SIN_ENLACES } from "./sin-enlaces"

const lotes: string[] = []
const enviados: { ids: readonly string[]; intento: string }[] = []
let coni: SupabaseClient<Database>
let autor = ""

const deps = (extra: Partial<DepsLotes["disparar"]> = {}): DepsLotes => ({
  db: coni,
  nuevoId: () => "intento-1",
  disparar: { materialesDeLote: async (ids, intento) => void enviados.push({ ids, intento }), ...extra },
})
const almacen = almacenEnMemoria()
const depsSubir = (): DepsSubir => ({
  enlaces: SIN_ENLACES,
  db: coni,
  almacen,
  disparar: { material: async () => {}, materialDeLote: async () => {} },
  nuevoId: randomUUID,
})

beforeAll(async () => {
  coni = await clienteDeConi()
  autor = (await pool.query("select id from public.autores where tipo = 'coni'")).rows[0].id
})
afterEach(async () => {
  enviados.length = 0
  await pool.query("delete from public.avisos where clave like 'lote-desvio:%'")
  await pool.query("delete from public.materiales where lote_id = any($1)", [lotes])
  await pool.query("delete from public.lotes where id = any($1)", [lotes.splice(0)])
})
afterAll(() => pool.end())

async function nuevoLote(): Promise<string> {
  const { rows } = await pool.query(
    `insert into public.lotes (autor_id, rol, archivos, repetidos, estimado_min_usd, estimado_max_usd, desglose,
       declaracion_sin_pacientes_en, creado_por)
     values ($1, 'referente', 1, 0, 0, 1, '{}', now(), $2) returning id`,
    [autor, CONI],
  )
  lotes.push(rows[0].id)
  return rows[0].id
}
async function nuevoMaterial(lote: string, estado = "procesando", motivo: string | null = null): Promise<string> {
  const { rows } = await pool.query(
    `insert into public.materiales (tipo, autor_id, texto_pegado, declaracion_sin_pacientes_en, subido_por, lote_id,
       confirmado_en, estado, motivo_fallo)
     values ('documento', $1, 'x', now(), $2, $3, now(), $4, $5) returning id`,
    [autor, CONI, lote, estado, motivo],
  )
  return rows[0].id
}
const lote = async (id: string) => (await pool.query("select * from public.lotes where id = $1", [id])).rows[0]
const entrada = (loteId: string) => ({
  autorId: autor,
  rol: "referente",
  declaracion: true,
  tipo: "documento",
  titulo: "Lote 8a-2",
  archivos: [{ nombre: "a.pdf", tamano: 3, huella: (randomUUID() + randomUUID()).replaceAll("-", "") }],
  loteId,
})

describe("acciones de una carpeta", () => {
  it("pauses, goes on with a new attempt, and says it in her words when it does not apply", async () => {
    const id = await nuevoLote()
    const m = await nuevoMaterial(id)
    expect(await pausarLote(deps(), id)).toEqual({ ok: true })
    expect(await pausarLote(deps(), id)).toEqual({ ok: false, error: "Esta carpeta ya no se puede pausar." })
    expect(await reintentarLote(deps(), id)).toEqual({
      ok: false,
      error: "Esta carpeta está en pausa o cancelada. Recarga la página.",
    })
    expect(await seguirLote(deps(), id)).toEqual({ ok: true })
    expect(enviados).toEqual([{ ids: [m], intento: "intento-1" }])
    expect(await seguirLote(deps(), id)).toEqual({ ok: false, error: "Esta carpeta no está en pausa." })
  })

  it("retries what failed, and says so when nothing was left to retry", async () => {
    const id = await nuevoLote()
    await nuevoMaterial(id, "listo")
    expect(await reintentarLote(deps(), id)).toEqual({ ok: false, error: "No queda nada por reintentar." })
    const m = await nuevoMaterial(id, "fallido", "x")
    expect(await reintentarLote(deps(), id)).toEqual({ ok: true })
    expect(enviados).toEqual([{ ids: [m], intento: "intento-1" }])
  })

  it("leaves the folder paused when the runs could not start, so Seguir tries again", async () => {
    const consola = vi.spyOn(console, "error").mockImplementation(() => {})
    const id = await nuevoLote()
    const m = await nuevoMaterial(id, "fallido", "x")
    const roto = deps({
      materialesDeLote: async () => {
        throw new Error("Trigger no responde")
      },
    })
    expect(await reintentarLote(roto, id)).toEqual({ ok: false, error: NO_PUDE_SEGUIR })
    expect((await lote(id)).motivo_pausa).toBe("coni")
    expect(await seguirLote(deps(), id)).toEqual({ ok: true })
    expect(enviados).toEqual([{ ids: [m], intento: "intento-1" }])
    consola.mockRestore()
  })

  it("cancels, undoes it, and refuses the undo once the materials are gone", async () => {
    const id = await nuevoLote()
    const m = await nuevoMaterial(id)
    expect(await cancelarLote(deps(), id)).toEqual({ ok: true, borrados: 1 })
    expect(await deshacerCancelacion(deps(), id)).toEqual({ ok: true })
    expect((await lote(id)).motivo_pausa).toBe("coni")
    await cancelarLote(deps(), id)
    await pool.query("delete from public.materiales where id = $1", [m])
    expect(await deshacerCancelacion(deps(), id)).toEqual({
      ok: false,
      error: "Ya borré esos materiales. Puedes subir la carpeta de nuevo.",
    })
  })

  it("closes the upload with what could not go up", async () => {
    const id = await nuevoLote()
    await nuevoMaterial(id, "listo")
    expect(await cerrarSubida(deps(), { loteId: id, sinSubir: 2 })).toEqual({ ok: true })
    expect(await lote(id)).toMatchObject({ sin_subir: 2, terminado_en: expect.any(Date) })
  })

  it("stops an upload whose folder was cancelled in another tab", async () => {
    const id = await nuevoLote()
    const creado = await crearMaterial(depsSubir(), entrada(id))
    if (!creado.ok || creado.estado !== "creado") throw new Error("No se creó")
    for (const { url } of creado.subidas) almacen.simularSubida(url, new Uint8Array([1, 2, 3]))
    await pool.query("update public.lotes set cancelado_en = now() where id = $1", [id])
    expect(await confirmarMaterial(depsSubir(), creado.materialId)).toEqual({ ok: false, error: CARPETA_CANCELADA })
    expect(await crearMaterial(depsSubir(), entrada(id))).toEqual({ ok: false, error: CARPETA_CANCELADA })
  })
})

describe("mantenimiento de carpetas", () => {
  it("tells Coni once per brake and never about her own pause", async () => {
    const [frenada, suya] = [await nuevoLote(), await nuevoLote()]
    await pool.query("update public.lotes set pausado_en = now(), motivo_pausa = 'desvio' where id = $1", [frenada])
    await pool.query("update public.lotes set pausado_en = now(), motivo_pausa = 'coni' where id = $1", [suya])
    const avisos = notificadorEnMemoria()
    await atenderLotes({ db: clienteDeServicio(), avisos })
    const claves = avisos.avisosEnviados.map(({ clave }) => clave)
    expect(claves).toHaveLength(1)
    expect(claves[0]).toContain(`lote-desvio:${frenada}:`)
  })

  it("fails the run only the first time a notice cannot go out, and still tells about the other folders", async () => {
    const [una, otra] = [await nuevoLote(), await nuevoLote()]
    await pool.query("update public.lotes set pausado_en = now(), motivo_pausa = 'desvio' where id = any($1)", [
      [una, otra],
    ])
    const avisos = notificadorEnMemoria()
    const db = clienteDeServicio()
    const intentos: string[] = []
    const roto = {
      ...avisos,
      aConi: async (mensaje: string, _urgente?: boolean, datos?: DatosDeAviso) => {
        if (!datos) throw new Error("Sin datos")
        intentos.push(datos.clave)
        await registrarAviso(db, datos, mensaje)
        throw new Error("Resend no responde")
      },
    }
    await expect(atenderLotes({ db, avisos: roto })).rejects.toThrow("Resend no responde")
    expect(intentos).toHaveLength(2)
    expect(await atenderLotes({ db, avisos: roto })).toMatchObject({ frenados: 2, avisosPendientes: 2 })
  })
})
