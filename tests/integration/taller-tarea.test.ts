import Anthropic from "@anthropic-ai/sdk"
import { HttpResponse, http } from "msw"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { FallaDeConfiguracion } from "@/lib/dominio/falla"
import { guardarJson } from "@/lib/ingesta/gasto-material"
import { almacenEnMemoria } from "@/lib/proveedores/almacen"
import { notificadorEnMemoria } from "@/lib/proveedores/avisos"
import { archivoDeOpciones } from "@/lib/taller/generar"
import { alFallarElTaller, ejecutarTaller, MOTIVO_DE_FALLA, motivoDeFalla } from "@/lib/taller/tarea"
import { servidor } from "../msw"
import { CONI, pool } from "./db"
import { URL_CLAUDE } from "./procesar-comun"
import { clienteDeServicio } from "./servicio"
import { limpiarTaller, sembrarPar } from "./taller-siembra"

async function ronda(): Promise<string> {
  return (await rondaConAfirmaciones()).id
}

async function rondaConAfirmaciones(): Promise<{ id: string; afirmaciones: string[] }> {
  const { impostor, tdah, afirmaciones } = await sembrarPar()
  const { rows } = await pool.query<{ id: string }>(
    "insert into public.combinaciones (temas, entrada, creada_por) values ($1, 'temas', $2) returning id",
    [[impostor, tdah], CONI],
  )
  const r = await pool.query<{ id: string }>(
    "insert into public.rondas_taller (combinacion_id, numero) values ($1, 1) returning id",
    [rows[0]?.id],
  )
  return { id: r.rows[0]?.id ?? "", afirmaciones }
}

const estado = async (id: string) =>
  (await pool.query("select estado, motivo_fallo from public.rondas_taller where id = $1", [id])).rows[0]

beforeEach(limpiarTaller)
afterEach(async () => {
  await limpiarTaller()
  await pool.query("delete from public.pausas_de_proveedor")
})

describe("the Taller task", () => {
  it("fails the round with the pause text and calls nobody when Claude is paused", async () => {
    const id = await ronda()
    await pool.query(
      "insert into public.pausas_de_proveedor (proveedor, motivo, detalle) values ('claude', 'pago', 'x')",
    )
    const r = await ejecutarTaller(
      { rondaId: id, intento: 1 },
      async () => {
        throw new Error("must not build Claude's client while paused")
      },
      async () => ({ db: clienteDeServicio(), almacen: almacenEnMemoria() }),
    )
    expect(r).toMatchObject({ resultado: "fallida" })
    expect((await estado(id)).estado).toBe("fallida")
  })

  it("stores the options already paid for when Claude is paused, without calling it: the pause costs nothing more", async () => {
    const {
      id,
      afirmaciones: [a1 = "", , a3 = ""],
    } = await rondaConAfirmaciones()
    const almacen = almacenEnMemoria()
    await guardarJson(almacen, archivoDeOpciones(id), {
      gasto: { clave: `taller:${id}:1:pagada`, realUsd: 0.006 },
      datos: {
        propuestas: [
          {
            enfoque: "contraste",
            red: "instagram",
            formato: "reel",
            pilar: "game-over-impostora",
            gancho: "Gancho pagado",
            desarrollo: "Lo que sientes tiene nombre.",
            respaldo: [
              { afirmacionId: a1, aporte: "dato" },
              { afirmacionId: a3, aporte: "contexto" },
            ],
          },
        ],
        costoUsd: 0.006,
      },
    })
    let llamadas = 0
    servidor.use(
      http.post(URL_CLAUDE, () => {
        llamadas += 1
        return HttpResponse.json({}, { status: 500 })
      }),
    )
    await pool.query(
      "insert into public.pausas_de_proveedor (proveedor, motivo, detalle) values ('claude', 'pago', 'x')",
    )
    const db = clienteDeServicio()
    const r = await ejecutarTaller(
      { rondaId: id, intento: 1 },
      async () => ({
        db,
        almacen,
        claude: new Anthropic({ apiKey: "sk-ant-prueba", maxRetries: 0 }),
        ahora: () => new Date().toISOString(),
      }),
      async () => ({ db, almacen }),
    )
    expect(r).toMatchObject({ resultado: "lista", visibles: 1 })
    expect((await estado(id)).estado).toBe("lista")
    expect(llamadas).toBe(0)
  })

  it("marks the round failed and then alerts WAV when the run fails for good", async () => {
    const id = await ronda()
    const avisos = notificadorEnMemoria()
    await alFallarElTaller(() => ({ db: clienteDeServicio(), avisos }))({
      payload: { rondaId: id, intento: 1 },
      error: new Error("boom"),
      ctx: { run: { id: "run_prueba" } },
    })
    expect(await estado(id)).toEqual({ estado: "fallida", motivo_fallo: MOTIVO_DE_FALLA })
    expect(avisos.aWavEnviados).toHaveLength(1)
    expect(avisos.aConiEnviados).toHaveLength(0)
  })

  it("says Claude is not connected when the key is missing", () => {
    expect(motivoDeFalla(new FallaDeConfiguracion("sin llave"))).toBe(
      "Claude todavía no está conectado. WAV ya está avisado.",
    )
  })
})
