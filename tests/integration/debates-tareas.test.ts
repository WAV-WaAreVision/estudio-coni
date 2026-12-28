import Anthropic from "@anthropic-ai/sdk"
import { delay, HttpResponse, http } from "msw"
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { leerInforme } from "@/lib/debates/informe"
import { borrarParesDeDebate, probarDebates, revisarDebatesDeLaNoche } from "@/lib/debates/tareas"
import { PausaDeProveedor } from "@/lib/dominio/pausas"
import { servidor } from "../msw"
import { pool, sinLimiteFijado } from "./db"
import { autora, depsDeDebates, enOrden, idea, limpiarDebates, simularClaudeDeDebates } from "./debates-comun"
import { clienteDeServicio } from "./servicio"

afterAll(() => pool.end())
beforeEach(limpiarDebates)
afterEach(async () => {
  vi.restoreAllMocks()
  await sinLimiteFijado()
  await limpiarDebates()
})

/** What one answer of the simulated Claude costs: 1,000 tokens in and 1,000 out. */
const COSTO_DE_UN_LOTE = 0.012

const guardados = async () => (await pool.query("select 1 from public.debate_pares")).rowCount
const gastos = async () =>
  (
    await pool.query(
      "select paso, proveedor, estado, real_usd::float as usd from public.gastos where clave like 'debates:%'",
    )
  ).rows

/** `n` ideas by Ana against one by Berta, all alike: `n` pairs. */
async function unaContraVarias(n: number): Promise<void> {
  await idea(await autora("Berta"), { 0: 1 }, { texto: "La de Berta." })
  const ana = await autora("Ana")
  for (let i = 0; i < n; i++) await idea(ana, { 0: 1 }, { texto: `La ${i} de Ana.` })
}

describe("probarDebates", () => {
  it("ends two materials that disagree as a contradicen pair, and the second run pays nothing and reports the same", async () => {
    const a = await idea(await autora("Ana"), { 0: 1 }, { texto: "La IA ayuda en terapia.", postura: "A favor" })
    const b = await idea(await autora("Berta"), { 0: 1 }, { texto: "La IA daña la terapia.", postura: "En contra" })
    const claude = simularClaudeDeDebates(() => ({
      veredicto: "contradicen",
      razon: "Una dice que ayuda y la otra que daña.",
    }))

    const primera = await probarDebates(depsDeDebates(), { topeUsd: 1.5 })

    expect(primera.corrida).toEqual({
      lotes: 1,
      revisados: 1,
      guardados: 1,
      omitidos: 0,
      sinRespuesta: 0,
      lotesFallidos: 0,
      costoUsd: COSTO_DE_UN_LOTE,
      limite: false,
      tope: false,
    })
    const [debate] = primera.informe.debates
    expect(debate).toMatchObject({ veredicto: "contradicen", razon: "Una dice que ayuda y la otra que daña." })
    expect([debate?.a.id, debate?.b.id]).toEqual(enOrden(a, b))
    expect([debate?.a.texto, debate?.b.texto].sort()).toEqual(["La IA ayuda en terapia.", "La IA daña la terapia."])
    expect([debate?.a.autor, debate?.b.autor].sort()).toEqual(["debates-2a Ana", "debates-2a Berta"])
    expect([debate?.a.material, debate?.b.material].sort()).toEqual(["Charla de Ana", "Charla de Berta"])
    expect(await gastos()).toEqual([
      { paso: "debates", proveedor: "anthropic", estado: "confirmado", usd: COSTO_DE_UN_LOTE },
    ])

    const segunda = await probarDebates(depsDeDebates(), { topeUsd: 1.5 })
    expect(segunda.corrida).toMatchObject({ lotes: 0, costoUsd: 0 })
    expect(segunda.informe).toEqual(primera.informe)
    expect(claude.pedidos).toBe(1)
  })

  it("pays nothing when the estimate of every batch is over the cap", async () => {
    await unaContraVarias(30)
    const claude = simularClaudeDeDebates()
    await expect(probarDebates(depsDeDebates(), { topeUsd: 0.02 })).rejects.toThrow(
      /^El estimado \(US\$ 0\.\d+\) supera el tope de US\$ 0\.02\. No se pagó nada\.$/,
    )
    expect(claude.pedidos).toBe(0)
    expect(await gastos()).toEqual([])
  })

  it("leaves pending a pair Claude did not answer and one whose idea changed while it read", async () => {
    await unaContraVarias(3)
    simularClaudeDeDebates(
      (a, b) => ([a.texto, b.texto].includes("La 0 de Ana.") ? null : {}),
      async () => {
        await pool.query("update public.afirmaciones set texto = 'Cambió.' where texto = 'La 1 de Ana.'")
        return undefined
      },
    )
    const { corrida, informe } = await probarDebates(depsDeDebates(), { topeUsd: 1.5 })
    expect(corrida).toMatchObject({ revisados: 2, guardados: 1, omitidos: 1, sinRespuesta: 1 })
    expect(informe.pares).toBe(1)
  })

  it("goes on after a batch Claude declines, bills it and logs ids and a code only", async () => {
    await unaContraVarias(30)
    const registro = vi.spyOn(console, "error").mockImplementation(() => {})
    simularClaudeDeDebates(undefined, async (pedido) => (pedido === 1 ? "rechazo" : undefined))

    const { corrida } = await probarDebates(depsDeDebates(), { topeUsd: 1.5 })

    expect(corrida).toMatchObject({ lotes: 2, lotesFallidos: 1, guardados: 5, costoUsd: 2 * COSTO_DE_UN_LOTE })
    const [linea] = registro.mock.calls.map((llamada) => String(llamada[0]))
    expect(linea).toMatch(/^Un lote de debates quedó pendiente \(rechazo\): [0-9a-f|, -]+$/)
    expect(registro).toHaveBeenCalledTimes(1)
  })

  it("stops before a batch that would pass the cap, counting what was really billed", async () => {
    await unaContraVarias(30)
    // The estimate of both batches fits; the first one costs far more than estimated.
    servidor.use(
      http.post("https://api.anthropic.com/v1/messages", () =>
        HttpResponse.json({
          id: "msg_prueba",
          type: "message",
          role: "assistant",
          model: "claude-sonnet-5-5",
          content: [{ type: "text", text: JSON.stringify({ pares: [] }) }],
          stop_reason: "end_turn",
          stop_sequence: null,
          usage: { input_tokens: 0, output_tokens: 15_000 },
        }),
      ),
    )
    const { corrida } = await probarDebates(depsDeDebates(), { topeUsd: 0.15 })
    expect(corrida).toMatchObject({ lotes: 2, tope: true, costoUsd: 0.15, sinRespuesta: 25 })
    expect(await gastos()).toHaveLength(1)
  })

  it("stops at the month's limit, says so and keeps what it saved", async () => {
    await unaContraVarias(30)
    simularClaudeDeDebates(undefined, async () => {
      // The month fills up while the first batch is being answered.
      await pool.query(
        `insert into public.gastos (proveedor, paso, mes, estimado_usd, real_usd, estado, clave)
         values ('heygen', 'grabar', date_trunc('month', now() at time zone 'America/Santiago')::date, 5000, 5000,
                 'confirmado', 'debates:mes-lleno')`,
      )
      return undefined
    })
    const { corrida, informe } = await probarDebates(depsDeDebates(), { topeUsd: 1.5 })
    expect(corrida).toMatchObject({ limite: true, guardados: 25 })
    expect(informe.pares).toBe(25)
  })

  it("stops with the provider's pause and keeps the batches before it", async () => {
    await unaContraVarias(30)
    simularClaudeDeDebates(undefined, async (pedido) => {
      if (pedido === 1) {
        servidor.use(
          http.post("https://api.anthropic.com/v1/messages", () =>
            HttpResponse.json(
              { type: "error", error: { type: "authentication_error", message: "x" } },
              { status: 401 },
            ),
          ),
        )
      }
      return undefined
    })
    await expect(probarDebates(depsDeDebates(), { topeUsd: 1.5 })).rejects.toBeInstanceOf(PausaDeProveedor)
    expect(await guardados()).toBe(25)
  })

  it("counts a call that timed out as its estimate, because it may have been billed, and stops", async () => {
    await unaContraVarias(30)
    servidor.use(
      http.post("https://api.anthropic.com/v1/messages", async () => {
        await delay(500)
        return HttpResponse.json({})
      }),
    )
    const deps = depsDeDebates()
    const claude = new Anthropic({ apiKey: "sk-ant-clave-de-prueba", maxRetries: 0, timeout: 50 })

    await expect(probarDebates({ ...deps, claude }, { topeUsd: 1.5 })).rejects.toBeInstanceOf(
      Anthropic.APIConnectionTimeoutError,
    )

    const [gasto, ...otros] = await gastos()
    expect(otros).toEqual([])
    expect(gasto).toMatchObject({ estado: "confirmado" })
    expect(gasto.usd).toBeGreaterThan(0)
  })

  it("charges nothing for a call Claude answered with a server error, and stops", async () => {
    await unaContraVarias(30)
    servidor.use(
      http.post("https://api.anthropic.com/v1/messages", () =>
        HttpResponse.json({ type: "error", error: { type: "api_error", message: "x" } }, { status: 500 }),
      ),
    )

    await expect(probarDebates(depsDeDebates(), { topeUsd: 1.5 })).rejects.toBeInstanceOf(Anthropic.InternalServerError)

    expect((await gastos()).map((g) => g.estado)).toEqual(["liberado"])
  })
})

describe("leerInforme", () => {
  it("reads every saved pair, however many pages they take", async () => {
    await unaContraVarias(7)
    simularClaudeDeDebates()
    await probarDebates(depsDeDebates(), { topeUsd: 1.5 })
    expect((await leerInforme(clienteDeServicio(), 3)).pares).toBe(7)
    expect((await leerInforme(clienteDeServicio(), 7)).pares).toBe(7)
  })

  it("leaves out a pair whose two ideas now have one author, because their authors were merged", async () => {
    await unaContraVarias(1)
    simularClaudeDeDebates()
    await probarDebates(depsDeDebates(), { topeUsd: 1.5 })
    await pool.query(
      `update public.afirmaciones
          set autor_id = (select autor_id from public.afirmaciones where texto = 'La de Berta.')
        where texto = 'La 0 de Ana.'`,
    )
    expect((await leerInforme(clienteDeServicio())).pares).toBe(0)
  })

  it("leaves out a pair with an idea that is now hidden", async () => {
    await unaContraVarias(2)
    simularClaudeDeDebates()
    await probarDebates(depsDeDebates(), { topeUsd: 1.5 })
    await pool.query("update public.afirmaciones set excluida = true where texto = 'La 0 de Ana.'")
    expect((await leerInforme(clienteDeServicio())).pares).toBe(1)
    await pool.query("update public.afirmaciones set excluida = true where texto = 'La de Berta.'")
    expect((await leerInforme(clienteDeServicio(), 1)).pares).toBe(0)
  })

  it("leaves out a pair whose idea changed after the review, until it is reviewed again", async () => {
    await unaContraVarias(2)
    simularClaudeDeDebates()
    await probarDebates(depsDeDebates(), { topeUsd: 1.5 })
    await pool.query("update public.afirmaciones set texto = 'Cambió.' where texto = 'La 0 de Ana.'")

    const informe = await leerInforme(clienteDeServicio())
    expect(informe.pares).toBe(1)
    expect(JSON.stringify(informe)).not.toContain("Cambió.")

    const { informe: despues } = await probarDebates(depsDeDebates(), { topeUsd: 1.5 })
    expect(despues.pares).toBe(2)
  })

  it.each([
    ["material", "materiales", "material_id"],
    ["author", "autores", "autor_id"],
  ])("leaves out the pairs of an idea whose %s is being deleted", async (_, tabla, columna) => {
    await unaContraVarias(2)
    simularClaudeDeDebates()
    await probarDebates(depsDeDebates(), { topeUsd: 1.5 })
    const marcar = (texto: string) =>
      pool.query(
        `update public.${tabla} set borrar_desde = now()
          where id = (select ${columna} from public.afirmaciones where texto = $1)`,
        [texto],
      )

    // Both of Ana's ideas share her material and her name; Berta's is the other side of every pair.
    await marcar("La de Berta.")
    expect((await leerInforme(clienteDeServicio())).pares).toBe(0)
    await pool.query(`update public.${tabla} set borrar_desde = null`)
    await marcar("La 0 de Ana.")
    expect((await leerInforme(clienteDeServicio())).pares).toBe(0)
  })
})

describe("revisarDebatesDeLaNoche", () => {
  it("reviews up to 100 pairs and leaves the rest for the next night", async () => {
    await unaContraVarias(103)
    simularClaudeDeDebates()
    expect(await revisarDebatesDeLaNoche(depsDeDebates())).toMatchObject({ lotes: 4, guardados: 100 })
    expect(await revisarDebatesDeLaNoche(depsDeDebates())).toMatchObject({ lotes: 1, guardados: 3 })
  })

  it("never lets the SDK send a paid request twice, although the nightly client retries", async () => {
    await unaContraVarias(1)
    let pedidos = 0
    servidor.use(
      http.post("https://api.anthropic.com/v1/messages", async () => {
        pedidos += 1
        await delay(500)
        return HttpResponse.json({})
      }),
    )
    const claude = new Anthropic({ apiKey: "sk-ant-clave-de-prueba", maxRetries: 1, timeout: 50 })

    await expect(revisarDebatesDeLaNoche({ ...depsDeDebates(), claude })).rejects.toBeInstanceOf(
      Anthropic.APIConnectionTimeoutError,
    )

    expect(pedidos).toBe(1)
    expect((await gastos()).map((g) => g.estado)).toEqual(["confirmado"])
  })
})

describe("borrarParesDeDebate", () => {
  it("deletes the pairs reviewed since a date, which become pending again, and says how many", async () => {
    await unaContraVarias(2)
    simularClaudeDeDebates()
    await probarDebates(depsDeDebates(), { topeUsd: 1.5 })
    await pool.query(
      `update public.debate_pares set revisado_en = '2026-01-01'
        where (afirmacion_a, afirmacion_b) = (select afirmacion_a, afirmacion_b from public.debate_pares limit 1)`,
    )
    const deps = { db: clienteDeServicio() }
    expect(await borrarParesDeDebate(deps, { desde: "2026-06-01T00:00:00Z" })).toEqual({ borrados: 1 })
    expect(await guardados()).toBe(1)
    expect(await borrarParesDeDebate(deps, { desde: "2025-01-01T00:00:00Z" })).toEqual({ borrados: 1 })
  })
})
