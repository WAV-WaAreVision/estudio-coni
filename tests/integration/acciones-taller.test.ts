import type { SupabaseClient } from "@supabase/supabase-js"
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { claveTaller } from "@/lib/acciones/disparos"
import { combinar, deshacer, pedirMas, reaccionar, reintentar } from "@/lib/acciones/taller"
import { TEXTO_LIMITE } from "@/lib/presupuesto/limite"
import type { Database } from "@/lib/supabase/database.types"
import { pool, sinLimiteFijado } from "./db"
import { clienteDeConi, clienteDelMantenedor } from "./sesion-coni"
import { limpiarTaller, sembrarPar } from "./taller-siembra"

type Db = SupabaseClient<Database>
let coni: Db
let wav: Db

function deps(db: Db, taller = vi.fn(async (_ronda: string, _intento: number): Promise<void> => {})) {
  return { db, disparar: { taller }, ahora: () => new Date(), taller }
}

beforeAll(async () => {
  coni = await clienteDeConi()
  wav = await clienteDelMantenedor()
})
beforeEach(async () => {
  await limpiarTaller()
  await sinLimiteFijado()
})
afterEach(async () => {
  vi.restoreAllMocks()
  await limpiarTaller()
  await pool.query("delete from public.pausas_de_proveedor")
})

describe("combinar", () => {
  it("handles impostor and TDAH when Coni combines: a round starts with its key", async () => {
    const { impostor, tdah } = await sembrarPar()
    const d = deps(coni)
    const r = await combinar(d, { temas: [impostor, tdah], entrada: "temas", ideaOrigen: null })
    expect(r).toMatchObject({ ok: true })
    const { rows } = await pool.query("select id from public.rondas_taller")
    expect(d.taller).toHaveBeenCalledWith(rows[0]?.id, 1)
    expect(claveTaller(rows[0]?.id, 1)).toBe(`taller:${rows[0]?.id}:1`)
  })

  it("records the search as the door when the combination comes from it", async () => {
    const { impostor, tdah } = await sembrarPar()
    const r = await combinar(deps(coni), { temas: [impostor, tdah], entrada: "buscador", ideaOrigen: null })
    expect(r).toMatchObject({ ok: true })
    const { rows } = await pool.query<{ entrada: string }>("select entrada from public.combinaciones")
    expect(rows.map((f) => f.entrada)).toEqual(["buscador"])
  })

  it("refuses one topic with plain words and starts nothing", async () => {
    const { impostor } = await sembrarPar()
    const d = deps(coni)
    expect(await combinar(d, { temas: [impostor], entrada: "taller", ideaOrigen: null })).toEqual({
      ok: false,
      error: "Elige al menos dos temas.",
    })
    expect(d.taller).not.toHaveBeenCalled()
  })

  it("refuses the maintainer", async () => {
    const { impostor, tdah } = await sembrarPar()
    expect(await combinar(deps(wav), { temas: [impostor, tdah], entrada: "temas", ideaOrigen: null })).toEqual({
      ok: false,
      error: "Esta app es solo para Coni.",
    })
  })

  it("refuses with the limit text when the month has no room for a round", async () => {
    const { impostor, tdah } = await sembrarPar()
    const { rows } = await pool.query<{ t: string }>("select tope_mensual_usd::text as t from public.ajustes")
    await pool.query("update public.ajustes set tope_mensual_usd = 0.00001")
    try {
      expect(await combinar(deps(coni), { temas: [impostor, tdah], entrada: "temas", ideaOrigen: null })).toEqual({
        ok: false,
        error: TEXTO_LIMITE,
      })
    } finally {
      await pool.query("update public.ajustes set tope_mensual_usd = $1", [rows[0]?.t ?? "100"])
    }
  })
})

describe("when Trigger does not take the round", () => {
  const sinTrigger = () =>
    vi.fn(async (_ronda: string, _intento: number): Promise<void> => {
      throw new Error("Trigger caído")
    })

  it("handles «Combinar» as done: the combination exists, so the screen opens it instead of inviting a duplicate", async () => {
    const { impostor, tdah } = await sembrarPar()
    vi.spyOn(console, "error").mockImplementation(() => {})
    const r = await combinar(deps(coni, sinTrigger()), { temas: [impostor, tdah], entrada: "temas", ideaOrigen: null })
    const { rows } = await pool.query("select combinacion_id, estado from public.rondas_taller")
    expect(r).toEqual({ ok: true, combinacionId: rows[0]?.combinacion_id })
    expect(rows[0]?.estado).toBe("pedida")
  })

  it("handles «Pedir más opciones» as done, so the screen redraws with the round waiting", async () => {
    const { impostor, tdah } = await sembrarPar()
    await combinar(deps(coni), { temas: [impostor, tdah], entrada: "temas", ideaOrigen: null })
    const { rows } = await pool.query("select id, combinacion_id from public.rondas_taller")
    await pool.query("update public.rondas_taller set estado = 'lista' where id = $1", [rows[0]?.id])
    vi.spyOn(console, "error").mockImplementation(() => {})
    expect(await pedirMas(deps(coni, sinTrigger()), { combinacionId: rows[0]?.combinacion_id })).toEqual({ ok: true })
    const segunda = await pool.query("select estado from public.rondas_taller where numero = 2")
    expect(segunda.rows[0]?.estado).toBe("pedida")
  })
})

describe("combinar while Claude is paused", () => {
  it("refuses with the pause text and starts nothing", async () => {
    const { impostor, tdah } = await sembrarPar()
    await pool.query(
      "insert into public.pausas_de_proveedor (proveedor, motivo, detalle) values ('claude', 'pago', 'x')",
    )
    const d = deps(coni)
    const r = await combinar(d, { temas: [impostor, tdah], entrada: "temas", ideaOrigen: null })
    expect(r).toMatchObject({ ok: false })
    expect(d.taller).not.toHaveBeenCalled()
    expect((await pool.query("select count(*)::int as n from public.combinaciones")).rows[0].n).toBe(0)
  })
})

describe("pedirMas and reintentar", () => {
  it("handles «Pedir más opciones» when the last round is ready, and a retry when it failed", async () => {
    const { impostor, tdah } = await sembrarPar()
    const d = deps(coni)
    await combinar(d, { temas: [impostor, tdah], entrada: "temas", ideaOrigen: null })
    const { rows } = await pool.query("select id, combinacion_id from public.rondas_taller")
    await pool.query("update public.rondas_taller set estado = 'lista' where id = $1", [rows[0]?.id])
    expect(await pedirMas(d, { combinacionId: rows[0]?.combinacion_id })).toMatchObject({ ok: true })
    const segunda = (await pool.query("select id from public.rondas_taller where numero = 2")).rows[0]?.id
    await pool.query("update public.rondas_taller set estado = 'fallida', motivo_fallo = 'x' where id = $1", [segunda])
    expect(await reintentar(d, { rondaId: segunda })).toMatchObject({ ok: true })
    expect(d.taller).toHaveBeenLastCalledWith(segunda, 2)
  })

  it("refuses «Pedir más opciones» while a round is still writing", async () => {
    const { impostor, tdah } = await sembrarPar()
    const d = deps(coni)
    await combinar(d, { temas: [impostor, tdah], entrada: "temas", ideaOrigen: null })
    const { rows } = await pool.query("select combinacion_id from public.rondas_taller")
    expect(await pedirMas(d, { combinacionId: rows[0]?.combinacion_id })).toEqual({
      ok: false,
      error: "Todavía estoy escribiendo las opciones anteriores.",
    })
  })
})

describe("reaccionar and deshacer", () => {
  it("handles «Guardar» and «Deshacer» on an option", async () => {
    const { impostor, tdah, afirmaciones } = await sembrarPar()
    const d = deps(coni)
    await combinar(d, { temas: [impostor, tdah], entrada: "temas", ideaOrigen: null })
    const ronda = (await pool.query("select id from public.rondas_taller")).rows[0]?.id
    await pool.query("update public.rondas_taller set estado = 'lista' where id = $1", [ronda])
    const { rows } = await pool.query(
      `insert into public.opciones_taller (ronda_id, orden, enfoque, red, formato, pilar, nivel_evidencia, gancho, desarrollo, visible)
       values ($1, 1, 'contraste', 'instagram', 'reel', 'game-over-impostora', 'medio', 'Gancho', 'Desarrollo', true) returning id`,
      [ronda],
    )
    const opcionId = rows[0]?.id
    await pool.query("insert into public.opcion_afirmaciones values ($1, $2, 'aporta')", [opcionId, afirmaciones[0]])
    const guardada = await reaccionar(d, { opcionId, reaccion: "guardada", motivo: null, gancho: null })
    expect(guardada).toMatchObject({ ok: true })
    expect(await deshacer(d, { opcionId })).toEqual({ ok: true })
    expect((await pool.query("select count(*)::int as n from public.ideas where origen = 'taller'")).rows[0].n).toBe(0)
  })

  it("handles «Descartar» with a reason, and refuses it without one in plain words", async () => {
    const { impostor, tdah } = await sembrarPar()
    const d = deps(coni)
    await combinar(d, { temas: [impostor, tdah], entrada: "temas", ideaOrigen: null })
    const ronda = (await pool.query("select id from public.rondas_taller")).rows[0]?.id
    await pool.query("update public.rondas_taller set estado = 'lista' where id = $1", [ronda])
    const { rows } = await pool.query(
      `insert into public.opciones_taller (ronda_id, orden, enfoque, red, formato, pilar, nivel_evidencia, gancho, desarrollo, visible)
       values ($1, 1, 'contraste', 'instagram', 'reel', 'game-over-impostora', 'medio', 'Gancho', 'Desarrollo', true) returning id`,
      [ronda],
    )
    const opcionId = rows[0]?.id
    expect(await reaccionar(d, { opcionId, reaccion: "descartada", motivo: null, gancho: null })).toEqual({
      ok: false,
      error: "Elige un motivo para descartarla.",
    })
    expect(await reaccionar(d, { opcionId, reaccion: "descartada", motivo: "muy_obvia", gancho: null })).toEqual({
      ok: true,
      ideaId: null,
    })
  })
})
