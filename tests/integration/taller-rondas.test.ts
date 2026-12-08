import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { asumir, como, comoConi, comoMantenedor, comoServicio, fallaCon, pool, type Sesion } from "./db"
import { limpiarTaller, sembrarPar, tema } from "./taller-siembra"

beforeEach(limpiarTaller)
afterEach(limpiarTaller)

/** Runs one statement as `sesion` and commits, so the other side (pool, service role, Coni) sees the result. */
async function confirmado(sesion: Sesion, sql: string, params: unknown[]): Promise<Record<string, unknown>> {
  const c = await pool.connect()
  try {
    await c.query("begin")
    await asumir(c, sesion)
    const { rows } = await c.query(sql, params)
    await c.query("commit")
    return rows[0]
  } catch (error) {
    await c.query("rollback")
    throw error
  } finally {
    c.release()
  }
}

async function pedir(temas: string[]): Promise<{ combinacion_id: string; ronda_id: string }> {
  const fila = await confirmado(comoConi, "select public.pedir_combinacion($1, 'temas', null) as r", [temas])
  return fila.r as { combinacion_id: string; ronda_id: string }
}

const reintentar = async (ronda: string) =>
  (await confirmado(comoConi, "select public.reintentar_ronda($1) as i", [ronda])).i

const OPCION = (orden: number, afirmacion: string) => ({
  orden,
  enfoque: "contraste",
  red: "instagram",
  formato: "reel",
  pilar: "game-over-impostora",
  nivelEvidencia: "medio",
  advertencias: [],
  gancho: `Gancho ${orden}`,
  desarrollo: "Desarrollo",
  visible: true,
  motivoRechazo: null,
  respaldo: [{ afirmacionId: afirmacion, aporte: "aporta" }],
})

describe("rounds of the Taller", () => {
  it("handles impostor and TDAH when Coni asks: one combination and round 1 pedida", async () => {
    const { impostor, tdah } = await sembrarPar()
    const r = await pedir([impostor, tdah])
    const { rows } = await pool.query("select numero, estado, intento from public.rondas_taller where id = $1", [
      r.ronda_id,
    ])
    expect(rows[0]).toEqual({ numero: 1, estado: "pedida", intento: 1 })
  })

  it("resolves a merged topic and refuses a selection when it collapses to one topic", async () => {
    const { impostor, tdah } = await sembrarPar()
    const viejo = await tema("Tema tres", 2, [{ slug: "mujeres-lideres", fuerza: "baja" }])
    await pool.query("update public.temas set fusionado_en = $1 where id = $2", [tdah, viejo])
    const error = await como(comoConi, (c) =>
      fallaCon(c, "select public.pedir_combinacion($1, 'temas', null)", [[tdah, viejo]]),
    )
    expect(error.message).toBe("temas_invalidos")
    const r = await pedir([impostor, viejo])
    const { rows } = await pool.query("select temas from public.combinaciones where id = $1", [r.combinacion_id])
    expect(rows[0].temas).toEqual([impostor, tdah])
  })

  it("refuses the maintainer when she asks for a combination", async () => {
    const { impostor, tdah } = await sembrarPar()
    const error = await como(comoMantenedor, (c) =>
      fallaCon(c, "select public.pedir_combinacion($1, 'temas', null)", [[impostor, tdah]]),
    )
    expect(error.code).toBe("42501")
  })

  it("handles «pedir más» when the last round is lista and refuses it while one is running", async () => {
    const { impostor, tdah } = await sembrarPar()
    const r = await pedir([impostor, tdah])
    const enCurso = await como(comoConi, (c) => fallaCon(c, "select public.pedir_mas_opciones($1)", [r.combinacion_id]))
    expect(enCurso.message).toBe("ronda_en_curso")
    await pool.query("update public.rondas_taller set estado = 'lista', terminada_en = now() where id = $1", [
      r.ronda_id,
    ])
    const nueva = await como(
      comoConi,
      async (c) => (await c.query("select public.pedir_mas_opciones($1) as id", [r.combinacion_id])).rows[0].id,
    )
    expect(nueva).toBeTruthy()
  })

  it("handles «pedir más» when the combination has no rounds: ronda_en_curso, not a not-null violation", async () => {
    const { impostor, tdah } = await sembrarPar()
    const r = await pedir([impostor, tdah])
    await pool.query("delete from public.rondas_taller where combinacion_id = $1", [r.combinacion_id])
    const error = await como(comoConi, (c) => fallaCon(c, "select public.pedir_mas_opciones($1)", [r.combinacion_id]))
    expect(error.message).toBe("ronda_en_curso")
  })

  it("handles a retry when the round failed, and refuses it when the round is fresh", async () => {
    const { impostor, tdah } = await sembrarPar()
    const r = await pedir([impostor, tdah])
    const fresca = await como(comoConi, (c) => fallaCon(c, "select public.reintentar_ronda($1)", [r.ronda_id]))
    expect(fresca.message).toBe("ronda_no_reintentable")
    await pool.query("update public.rondas_taller set estado = 'fallida', motivo_fallo = 'x' where id = $1", [
      r.ronda_id,
    ])
    expect(await reintentar(r.ronda_id)).toBe(2)
    await pool.query(
      "update public.rondas_taller set estado = 'generando', tomada_en = now() - interval '16 minutes' where id = $1",
      [r.ronda_id],
    )
    expect(await reintentar(r.ronda_id)).toBe(3)
  })

  it("stores options once when the task saves the same attempt twice", async () => {
    const { impostor, tdah, afirmaciones } = await sembrarPar()
    const r = await pedir([impostor, tdah])
    await pool.query("update public.rondas_taller set estado = 'generando', tomada_en = now() where id = $1", [
      r.ronda_id,
    ])
    const opciones = JSON.stringify([OPCION(1, afirmaciones[0] ?? ""), OPCION(2, afirmaciones[1] ?? "")])
    const guardar = "select public.guardar_opciones_taller($1, 1, $2::jsonb, 0.25) as ok"
    expect((await confirmado(comoServicio, guardar, [r.ronda_id, opciones])).ok).toBe(true)
    expect((await confirmado(comoServicio, guardar, [r.ronda_id, opciones])).ok).toBe(false)
    const { rows } = await pool.query(
      "select (select count(*)::int from public.opciones_taller where ronda_id = $1) as n, estado, costo_usd::float as costo from public.rondas_taller where id = $1",
      [r.ronda_id],
    )
    expect(rows[0]).toEqual({ n: 2, estado: "lista", costo: 0.25 })
  })

  it("refuses to store options when the attempt is stale", async () => {
    const { impostor, tdah } = await sembrarPar()
    const r = await pedir([impostor, tdah])
    await pool.query("update public.rondas_taller set estado = 'generando', intento = 2 where id = $1", [r.ronda_id])
    const { rows } = await pool.query("select public.guardar_opciones_taller($1, 1, '[]'::jsonb, 0) as ok", [
      r.ronda_id,
    ])
    expect(rows[0].ok).toBe(false)
  })
})
