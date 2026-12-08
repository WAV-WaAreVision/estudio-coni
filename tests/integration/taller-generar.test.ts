import Anthropic from "@anthropic-ai/sdk"
import { HttpResponse, http } from "msw"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { TEXTO_LIMITE } from "@/lib/presupuesto/limite"
import { almacenEnMemoria } from "@/lib/proveedores/almacen"
import { type DepsDelTaller, generarRonda, marcarFallida } from "@/lib/taller/generar"
import { servidor } from "../msw"
import { CONI, pool, sinLimiteFijado } from "./db"
import { URL_CLAUDE, USO } from "./procesar-comun"
import { clienteDeServicio } from "./servicio"
import { clienteDeConi } from "./sesion-coni"
import { limpiarTaller, sembrarPar } from "./taller-siembra"

let llamadas = 0

function claudeResponde(opciones: unknown[], estado = 200): void {
  servidor.use(
    http.post(URL_CLAUDE, () => {
      llamadas += 1
      if (estado !== 200)
        return HttpResponse.json({ type: "error", error: { type: "api_error", message: "caído" } }, { status: estado })
      return HttpResponse.json({
        id: "msg_taller",
        type: "message",
        role: "assistant",
        model: "claude-opus-5-5",
        content: [{ type: "text", text: JSON.stringify({ opciones }) }],
        stop_reason: "end_turn",
        stop_sequence: null,
        usage: USO,
      })
    }),
  )
}

/** An answer Claude bills for but the Taller cannot use: a refusal, or a text that breaks the schema. */
function claudeCobraSinServir(respuesta: { stop_reason: string; texto: string }): void {
  servidor.use(
    http.post(URL_CLAUDE, () => {
      llamadas += 1
      return HttpResponse.json({
        id: "msg_taller",
        type: "message",
        role: "assistant",
        model: "claude-opus-5-5",
        content: [{ type: "text", text: respuesta.texto }],
        stop_reason: respuesta.stop_reason,
        stop_sequence: null,
        usage: USO,
      })
    }),
  )
}

async function cobroDeLaFalla(rondaId: string) {
  const { rows } = await pool.query(
    `select g.estado, g.real_usd > 0 as cobrada,
            (select count(*)::int from public.opciones_taller o where o.ronda_id = $1) as opciones
       from public.gastos g where g.paso = 'taller'`,
    [rondaId],
  )
  return rows
}

function deps(almacen = almacenEnMemoria()): DepsDelTaller {
  return {
    db: clienteDeServicio(),
    claude: new Anthropic({ apiKey: "sk-ant-prueba", maxRetries: 0 }),
    almacen,
    ahora: () => new Date().toISOString(),
  }
}

async function ronda(): Promise<{ rondaId: string; afirmaciones: string[] }> {
  const { impostor, tdah, afirmaciones } = await sembrarPar()
  const { rows } = await pool.query<{ id: string }>(
    "insert into public.combinaciones (temas, entrada, creada_por) values ($1, 'temas', $2) returning id",
    [[impostor, tdah], CONI],
  )
  const r = await pool.query<{ id: string }>(
    "insert into public.rondas_taller (combinacion_id, numero) values ($1, 1) returning id",
    [rows[0]?.id],
  )
  return { rondaId: r.rows[0]?.id ?? "", afirmaciones }
}

const opcion = (enfoque: string, a: string, b: string, cambios: Record<string, unknown> = {}) => ({
  enfoque,
  red: "instagram",
  formato: "reel",
  pilar: "game-over-impostora",
  gancho: `Gancho ${enfoque}`,
  desarrollo: "Lo que sientes tiene nombre.",
  respaldo: [
    { afirmacionId: a, aporte: "dato" },
    { afirmacionId: b, aporte: "contexto" },
  ],
  ...cambios,
})

beforeEach(async () => {
  llamadas = 0
  await limpiarTaller()
  await sinLimiteFijado()
})
afterEach(limpiarTaller)

describe("generarRonda", () => {
  it("handles a round when Claude writes five options and one breaks a rule: reserve, store, confirm", async () => {
    const {
      rondaId,
      afirmaciones: [a1 = "", , a3 = ""],
    } = await ronda()
    claudeResponde([
      opcion("contraste", a1, a3),
      opcion("mito_y_evidencia", a1, a3),
      opcion("escena", a1, a3),
      opcion("caso", a1, a3),
      opcion("serie", a1, a3, { desarrollo: "Mi paciente lo vivió." }),
    ])
    const r = await generarRonda(deps(), { rondaId, intento: 1 })
    expect(r).toMatchObject({ resultado: "lista", visibles: 4, rechazadas: 1 })
    const { rows } = await pool.query(
      `select r.estado, r.costo_usd > 0 as cobrada,
              (select count(*)::int from public.opciones_taller o where o.ronda_id = r.id and o.visible) as visibles,
              (select estado from public.gastos where paso = 'taller') as gasto
         from public.rondas_taller r where r.id = $1`,
      [rondaId],
    )
    expect(rows[0]).toEqual({ estado: "lista", cobrada: true, visibles: 4, gasto: "confirmado" })
  })

  it("does nothing when the same attempt runs again after the round is ready", async () => {
    const {
      rondaId,
      afirmaciones: [a1 = "", , a3 = ""],
    } = await ronda()
    claudeResponde([opcion("contraste", a1, a3)])
    await generarRonda(deps(), { rondaId, intento: 1 })
    expect(await generarRonda(deps(), { rondaId, intento: 1 })).toEqual({ resultado: "omitida" })
    expect(llamadas).toBe(1)
  })

  it("resumes from the paid checkpoint when a retry follows a run that paid: Claude is not called again", async () => {
    const almacen = almacenEnMemoria()
    const {
      rondaId,
      afirmaciones: [a1 = "", , a3 = ""],
    } = await ronda()
    claudeResponde([opcion("contraste", a1, a3)])
    await generarRonda(deps(almacen), { rondaId, intento: 1 })
    await pool.query("delete from public.opciones_taller where ronda_id = $1", [rondaId])
    await pool.query("update public.rondas_taller set estado = 'pedida', intento = 2 where id = $1", [rondaId])
    expect(await generarRonda(deps(almacen), { rondaId, intento: 2 })).toMatchObject({
      resultado: "lista",
      visibles: 1,
    })
    expect(llamadas).toBe(1)
    const { rows } = await pool.query("select count(*)::int as n from public.gastos where paso = 'taller'")
    expect(rows[0].n).toBe(1)
  })

  it("ends a late run of the old attempt as omitted, without calling Claude, once Coni retried the round", async () => {
    const { rondaId } = await ronda()
    claudeResponde([], 500)
    await expect(generarRonda(deps(), { rondaId, intento: 1 })).rejects.toThrow()
    // What the task's onFailure does once Trigger gives up on attempt 1.
    await marcarFallida(clienteDeServicio(), rondaId, 1, "No pude escribir las opciones.")
    const coni = await clienteDeConi()
    const { data: intento, error } = await coni.rpc("reintentar_ronda", { p_ronda: rondaId })
    expect(error).toBeNull()
    expect(intento).toBe(2)
    const antes = llamadas
    expect(await generarRonda(deps(), { rondaId, intento: 1 })).toEqual({ resultado: "omitida" })
    expect(llamadas).toBe(antes)
    const { rows } = await pool.query("select estado, intento from public.rondas_taller where id = $1", [rondaId])
    expect(rows[0]).toEqual({ estado: "pedida", intento: 2 })
  })

  it("releases the reservation and leaves the round running when Claude fails, so Trigger can retry", async () => {
    const { rondaId } = await ronda()
    claudeResponde([], 500)
    await expect(generarRonda(deps(), { rondaId, intento: 1 })).rejects.toThrow()
    const { rows } = await pool.query(
      "select (select estado from public.rondas_taller where id = $1) as ronda, (select estado from public.gastos where paso = 'taller') as gasto",
      [rondaId],
    )
    expect(rows[0]).toEqual({ ronda: "generando", gasto: "liberado" })
  })

  it("confirms what Claude billed when it refuses: one call, no options and the spend counted", async () => {
    const { rondaId } = await ronda()
    claudeCobraSinServir({ stop_reason: "refusal", texto: "" })
    await expect(generarRonda(deps(), { rondaId, intento: 1 })).rejects.toThrow()
    expect(llamadas).toBe(1)
    expect(await cobroDeLaFalla(rondaId)).toEqual([{ estado: "confirmado", cobrada: true, opciones: 0 }])
  })

  it("confirms what Claude billed when its answer breaks the schema", async () => {
    const { rondaId } = await ronda()
    claudeCobraSinServir({ stop_reason: "end_turn", texto: JSON.stringify({ opciones: "ninguna" }) })
    await expect(generarRonda(deps(), { rondaId, intento: 1 })).rejects.toThrow()
    expect(llamadas).toBe(1)
    expect(await cobroDeLaFalla(rondaId)).toEqual([{ estado: "confirmado", cobrada: true, opciones: 0 }])
  })

  it("fails the round with the limit text when the month is at its hard limit", async () => {
    const { rondaId } = await ronda()
    const { rows: antes } = await pool.query<{ t: string }>("select tope_mensual_usd::text as t from public.ajustes")
    await pool.query("update public.ajustes set tope_mensual_usd = 0.00001")
    try {
      expect(await generarRonda(deps(), { rondaId, intento: 1 })).toEqual({
        resultado: "fallida",
        motivo: TEXTO_LIMITE,
      })
    } finally {
      await pool.query("update public.ajustes set tope_mensual_usd = $1", [antes[0]?.t ?? "100"])
    }
    expect(llamadas).toBe(0)
  })

  it("fails the round without paying when the topics have no claims", async () => {
    const { rondaId } = await ronda()
    await pool.query(
      "update public.afirmaciones set excluida = true where material_id in (select id from public.materiales where texto_pegado = 'taller-21a')",
    )
    expect(await generarRonda(deps(), { rondaId, intento: 1 })).toMatchObject({ resultado: "fallida" })
    expect(llamadas).toBe(0)
  })
})
