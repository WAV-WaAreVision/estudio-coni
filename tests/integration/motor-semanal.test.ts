import Anthropic from "@anthropic-ai/sdk"
import { HttpResponse, http } from "msw"
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { domingoDeSemana } from "@/lib/motor/semana"
import { correrMotor, type DepsDelMotor } from "@/lib/motor/semanal"
import { ejecutarMotorSemanal } from "@/lib/motor/tarea"
import { TEXTO_LIMITE } from "@/lib/presupuesto/limite"
import { almacenEnMemoria } from "@/lib/proveedores/almacen"
import { type NotificadorEnMemoria, notificadorEnMemoria } from "@/lib/proveedores/avisos"
import { servidor } from "../msw"
import { CONI, pool, sinLimiteFijado } from "./db"
import { COSTO_CLAUDE, URL_CLAUDE, USO } from "./procesar-comun"
import { clienteDeServicio } from "./servicio"

afterAll(() => pool.end())

const db = clienteDeServicio()
// The current week, as the engine keys it: a fixed past week falls behind archivar_ideas_del_motor's six weeks and
// the ideas the run just wrote come back archived (#133).
const SEMANA = domingoDeSemana(new Date())
// Three weeks before SEMANA: inside the engine's 28 day window of recent theories and discards.
const TRES_SEMANAS_ANTES = new Date(Date.parse(`${SEMANA}T00:00:00Z`) - 21 * 86_400_000).toISOString().slice(0, 10)

function deps(avisos: NotificadorEnMemoria = notificadorEnMemoria()): DepsDelMotor {
  return {
    db,
    almacen: almacenEnMemoria(),
    avisos,
    ahora: () => new Date().toISOString(),
    claude: new Anthropic({ apiKey: "sk-ant-clave-de-prueba", maxRetries: 0 }),
  }
}

async function limpiar() {
  await pool.query("delete from public.ideas where origen = 'motor'")
  await pool.query("delete from public.teorias where origen = 'motor'")
  await pool.query("delete from public.motor_corridas")
  await pool.query("delete from public.afirmaciones")
  await pool.query("delete from public.temas")
  await pool.query("delete from public.materiales where texto_pegado like 'motor-semanal%'")
  await pool.query("delete from public.autores where nombre like '%semanal motor'")
  await pool.query("delete from public.gastos where paso = 'motor'")
  await pool.query("update public.ajustes set ideas_por_semana = 10")
  await pool.query("delete from public.pausas_de_proveedor")
}
beforeEach(limpiar)
afterEach(limpiar)

const eje = (i: number, valor = 1) => `[${Array.from({ length: 1024 }, (_, k) => (k === i ? valor : 0)).join(",")}]`

async function uno(sql: string, params: unknown[] = []): Promise<string> {
  const { rows } = await pool.query<{ id: string }>(sql, params)
  const id = rows[0]?.id
  if (!id) throw new Error(`Sin id para: ${sql}`)
  return id
}

const autor = (nombre: string) =>
  uno("insert into public.autores (nombre, tipo) values ($1, 'persona') returning id", [`${nombre} semanal motor`])

const material = (autorId: string, rol: string, texto = "motor-semanal") =>
  uno(
    `insert into public.materiales (tipo, autor_id, rol, texto_pegado, declaracion_sin_pacientes_en, subido_por, estado)
     values ('documento', $1, $2, $3, now(), $4, 'listo') returning id`,
    [autorId, rol, texto, CONI],
  )

async function tema(nombre: string, pilar: string, posicion: number): Promise<string> {
  const id = await uno(
    `insert into public.temas (nombre, descripcion, categoria_id, centroide)
     values ($1, 'd', (select id from public.categorias where slug = $2), $3::extensions.vector) returning id`,
    [nombre, pilar, eje(posicion)],
  )
  // As postgres (pool): the pillar is the topic's main pillar in its network; an old slug has no network and no row.
  await pool.query(
    `insert into public.tema_pilares (tema_id, pilar_id, red, es_capa, fuerza, origen)
     select $1, c.id, c.red, c.es_capa, 'alta', 'coni' from public.categorias c
      where c.slug = $2 and c.red is not null and not c.es_capa`,
    [id, pilar],
  )
  return id
}

async function afirmacion(
  materialId: string,
  autorId: string,
  temaId: string,
  texto: string,
  extra: { evidencia?: string; vector?: string } = {},
): Promise<string> {
  return uno(
    `insert into public.afirmaciones (material_id, autor_id, tramo, ubicacion, texto, cita, tipo, evidencia, tema_id, vector)
     values ($1, $2, 0, '{"pagina": 1}', $3, 'cita ' || $3, 'consejo', $4, $5, $6::extensions.vector) returning id`,
    [materialId, autorId, texto, extra.evidencia ?? "estudio", temaId, extra.vector ?? null],
  )
}

/** Three topics from three pillars, each backed by the same two authors: three crossings qualify. */
async function tresTemas(evidencia = "estudio"): Promise<{ t1: string; t2: string; t3: string }> {
  const ana = await autor("Ana")
  const beto = await autor("Beto")
  const mAna = await material(ana, "referente")
  const mBeto = await material(beto, "referente")
  const t1 = await tema("Tema uno", "diagnostico-doble", 0)
  const t2 = await tema("Tema dos", "bienestar-e-impacto", 1)
  const t3 = await tema("Tema tres", "game-over-impostora", 2)
  for (const t of [t1, t2, t3]) {
    await afirmacion(mAna, ana, t, `Ana dice sobre ${t}`, { evidencia })
    await afirmacion(mBeto, beto, t, `Beto dice sobre ${t}`, { evidencia })
  }
  return { t1, t2, t3 }
}

/** Ten topics over the five pillars, all backed by the same two authors: eight crossings qualify. */
async function ochoTemas(): Promise<void> {
  const ana = await autor("Ana")
  const beto = await autor("Beto")
  const mAna = await material(ana, "referente")
  const mBeto = await material(beto, "referente")
  const pilares = [
    "diagnostico-doble",
    "bienestar-e-impacto",
    "psicologia-en-la-mesa",
    "mujeres-lideres",
    "game-over-impostora",
  ]
  for (let i = 0; i < 10; i += 1) {
    const t = await tema(`Tema ${i}`, pilares[i % pilares.length] ?? "diagnostico-doble", i)
    await afirmacion(mAna, ana, t, `Ana dice sobre ${t}`)
    await afirmacion(mBeto, beto, t, `Beto dice sobre ${t}`)
  }
}

interface CruceEnviado {
  id: string
  minimoAutores?: number
  temas: { id: string; nombre: string; pilares: string[] }[]
  afirmaciones: { id: string; autor: string; texto: string }[]
}

interface Pedido {
  messages: { content: string }[]
}

const ideaDe = (pilarYAngulo?: { pilar: string; angulo: string | null }) =>
  pilarYAngulo ? { pilar: pilarYAngulo.pilar, angulo: pilarYAngulo.angulo } : { pilar: "ia-salud-mental" }

function simularClaude(
  opciones: {
    nada?: (indice: number) => boolean
    estado?: number
    fallaLlamada?: (llamada: number) => boolean
    /** Runs inside the call, after its spend was reserved and before it is confirmed. */
    alLlamar?: (llamada: number) => Promise<unknown>
    /** The pillar and angle every idea answers (else `ia-salud-mental` without angle). */
    pilarYAngulo?: { pilar: string; angulo: string | null }
  } = {},
) {
  const registro = { llamadas: 0, cruces: [] as CruceEnviado[], lotes: [] as CruceEnviado[][], usuario: "" }
  servidor.use(
    http.post<never, Pedido>(URL_CLAUDE, async ({ request }) => {
      if (opciones.estado)
        return HttpResponse.json({ error: { type: "api_error", message: "x" } }, { status: opciones.estado })
      const cuerpo = await request.json()
      const usuario = cuerpo.messages[0]?.content ?? ""
      registro.llamadas += 1
      await opciones.alLlamar?.(registro.llamadas)
      if (opciones.fallaLlamada?.(registro.llamadas))
        return HttpResponse.json({ error: { type: "api_error", message: "x" } }, { status: 500 })
      registro.usuario = usuario
      const cruces: CruceEnviado[] = JSON.parse(usuario.split("<cruces>\n")[1]?.split("\n</cruces>")[0] ?? "[]")
      registro.cruces = cruces
      registro.lotes.push(cruces)
      const teorias = cruces.map((cruce, i) => {
        if (opciones.nada?.(i)) {
          return {
            cruceId: cruce.id,
            nada: true,
            razon: "No suma nada nuevo.",
            titulo: null,
            tesis: null,
            porQue: null,
            aportes: [],
            tensiones: [],
            nivelEvidencia: null,
            advertencias: [],
            ideas: [],
          }
        }
        const porAutor = new Map(cruce.afirmaciones.map((a) => [a.autor, a]))
        return {
          cruceId: cruce.id,
          nada: false,
          razon: null,
          titulo: `Teoría ${i}`,
          tesis: `Tesis ${i}`,
          porQue: "Porque sí.",
          aportes: [...porAutor.values()]
            .slice(0, 2)
            .map((a) => ({ afirmacionId: a.id, aporte: `Aporte de ${a.autor}` })),
          tensiones: ["Depende del caso."],
          nivelEvidencia: "medio",
          advertencias: [],
          ideas: [
            { gancho: `Gancho ${i} a`, tema: "t", formato: "reel", ...ideaDe(opciones.pilarYAngulo) },
            { gancho: `Gancho ${i} b`, tema: "t", formato: "reel", ...ideaDe(opciones.pilarYAngulo) },
          ],
        }
      })
      return HttpResponse.json({
        id: "msg_prueba",
        type: "message",
        role: "assistant",
        model: "claude-opus-5-5",
        content: [{ type: "text", text: JSON.stringify({ teorias }) }],
        stop_reason: "end_turn",
        stop_sequence: null,
        usage: USO,
      })
    }),
  )
  return registro
}

async function corrida() {
  const { rows } = await pool.query<{
    estado: string
    motivo_fallo: string | null
    resumen: Record<string, unknown>
    costo_usd: string
  }>("select estado, motivo_fallo, resumen, costo_usd::text from public.motor_corridas where semana = $1", [SEMANA])
  return rows[0]
}

const contar = async (sql: string): Promise<number> => Number((await pool.query<{ n: string }>(sql)).rows[0]?.n)

beforeEach(sinLimiteFijado)
afterEach(sinLimiteFijado)

describe("ejecutarMotorSemanal con Claude en pausa", () => {
  it("skips the week and writes nothing while Claude is paused", async () => {
    await pool.query("select public.abrir_pausa_de_proveedor('claude', 'cuota', 'x')")
    let llamadas = 0
    servidor.use(
      http.post(URL_CLAUDE, () => {
        llamadas += 1
        return HttpResponse.json({}, { status: 500 })
      }),
    )

    const resultado = await ejecutarMotorSemanal({ manual: true, semana: SEMANA }, async () => deps())

    expect(resultado).toEqual({ omitido: true, pausa: "claude" })
    expect(llamadas).toBe(0)
    expect(await contar(`select count(*) as n from public.motor_corridas where semana = '${SEMANA}'`)).toBe(0)
  })
})

describe("motor_afirmaciones_de_tema", () => {
  it("puts studies and clinical practice first, then the claims closest to the centroid", async () => {
    const ana = await autor("Ana")
    const m = await material(ana, "referente")
    const t = await tema("Orden", "deseo", 0)
    await afirmacion(m, ana, t, "lejana", { evidencia: "opinion", vector: eje(1) })
    const cercana = await afirmacion(m, ana, t, "cercana", { evidencia: "opinion", vector: eje(0) })
    const estudio = await afirmacion(m, ana, t, "estudio", { evidencia: "estudio", vector: eje(1) })

    const { rows } = await pool.query<{ id: string }>("select id from public.motor_afirmaciones_de_tema($1, 2)", [t])

    expect(rows.map((r) => r.id)).toEqual([estudio, cercana])
  })

  it("ranks guia o consenso with the strong evidence and sin clasificar with the weak", async () => {
    const ana = await autor("Ana")
    const m = await material(ana, "referente")
    const t = await tema("Orden", "deseo", 0)
    await afirmacion(m, ana, t, "sin clasificar", { evidencia: "sin_clasificar", vector: eje(0) })
    const guia = await afirmacion(m, ana, t, "guia", { evidencia: "guia_consenso", vector: eje(1) })

    const { rows } = await pool.query<{ id: string }>("select id from public.motor_afirmaciones_de_tema($1, 1)", [t])

    expect(rows.map((r) => r.id)).toEqual([guia])
  })
})

describe("correrMotor", () => {
  it("turns three crossings into theories, ideas and a finished run", async () => {
    const { t1 } = await tresTemas()
    await pool.query(
      "insert into public.ideas (numero, pilar, gancho, estado, fuerza, origen, semana) values (500, 'ia-salud-mental', 'vieja', 'idea', 'baja', 'motor', '2026-01-04')",
    )
    const claude = simularClaude()

    const resultado = await correrMotor(deps(), { semana: SEMANA, manual: false })

    expect(resultado.resultado).toBe("lista")
    expect(claude.llamadas).toBe(1)
    expect(claude.cruces).toHaveLength(3)
    expect(claude.cruces.every((c) => c.temas.length === 2 && c.minimoAutores === undefined)).toBe(true)
    const teorias = await pool.query<{
      estado: string
      semana: string
      temas: string[]
      puntaje: string
      nivel_evidencia: string
      argumentos: unknown[]
      contradicciones: unknown[]
    }>(
      "select estado, semana::text, temas, puntaje::text, nivel_evidencia, argumentos, contradicciones from public.teorias where origen = 'motor'",
    )
    expect(teorias.rows).toHaveLength(3)
    expect(teorias.rows[0]).toMatchObject({ estado: "guardada", semana: SEMANA, nivel_evidencia: "medio" })
    expect(teorias.rows[0]?.temas).toHaveLength(2)
    expect(teorias.rows[0]?.argumentos).toHaveLength(2)
    expect(teorias.rows[0]?.contradicciones).toEqual(["Depende del caso."])
    expect(await contar("select count(*) as n from public.teoria_afirmaciones")).toBe(6)

    const ideas = await pool.query<{
      numero: number | null
      estado: string
      fuerza: string
      semana: string
      teoria_id: string
      fuentes: { autor: string; cita: string; tema: string }[]
    }>(
      "select numero, estado, fuerza, semana::text, teoria_id, fuentes from public.ideas where origen = 'motor' and gancho like 'Gancho%' order by gancho",
    )
    expect(ideas.rows).toHaveLength(6)
    expect(ideas.rows.every((i) => i.estado === "idea" && i.semana === SEMANA && i.teoria_id)).toBe(true)
    // The number belongs to the imported bank: engine ideas have none (a counter would collide with the importer).
    expect(ideas.rows.map((i) => i.numero)).toEqual([null, null, null, null, null, null])
    expect(ideas.rows[0]?.fuentes[0]).toMatchObject({
      autor: expect.stringContaining("semanal motor"),
      cita: expect.any(String),
    })

    const vieja = await pool.query<{ estado: string }>("select estado from public.ideas where numero = 500")
    expect(vieja.rows[0]?.estado).toBe("archivada")
    const c = await corrida()
    expect(c).toMatchObject({ estado: "lista" })
    expect(c?.resumen).toMatchObject({ teorias: 3, ideas: 6, archivadas: 1, descartadas: [] })
    expect(Number(c?.costo_usd)).toBeGreaterThan(0)
    expect(t1).toBeTruthy()
    const gasto = await pool.query<{ estado: string; clave: string }>(
      "select estado, clave from public.gastos where paso = 'motor'",
    )
    expect(gasto.rows).toHaveLength(1)
    expect(gasto.rows[0]?.estado).toBe("confirmado")
    expect(gasto.rows[0]?.clave).toMatch(new RegExp(`^motor:${SEMANA}:`))
  })

  it("stores the angle Claude gave when it is one of the idea's pillar, and none otherwise", async () => {
    await tresTemas()
    simularClaude({ pilarYAngulo: { pilar: "psicologia-en-la-mesa", angulo: "lo-que-construyo" } })
    await correrMotor(deps(), { semana: SEMANA, manual: false })
    const { rows } = await pool.query<{ angulo: string | null }>(
      `select a.slug as angulo from public.ideas i left join public.pilar_angulos a on a.id = i.angulo_id
        where i.semana = $1 and i.origen = 'motor'`,
      [SEMANA],
    )
    expect(rows.length).toBeGreaterThan(0)
    expect(rows.every((fila) => fila.angulo === "lo-que-construyo")).toBe(true)
  })

  it("writes its ideas with three pillars empty and names them in what to upload", async () => {
    const ana = await autor("Ana")
    const beto = await autor("Beto")
    const mAna = await material(ana, "referente")
    const mBeto = await material(beto, "referente")
    const t1 = await tema("Chatbots", "bienestar-e-impacto", 0)
    const t2 = await tema("Regulación", "mi-nueva-partida", 1)
    for (const t of [t1, t2]) {
      await afirmacion(mAna, ana, t, `Ana dice sobre ${t}`)
      await afirmacion(mBeto, beto, t, `Beto dice sobre ${t}`)
    }
    const claude = simularClaude()

    const resultado = await correrMotor(deps(), { semana: SEMANA, manual: false })

    expect(resultado.resultado).toBe("lista")
    // `claude.cruces` is what `simularClaude` (this file, around line 122) parsed from the last request.
    expect(claude.cruces.flatMap((cruce) => cruce.temas.map((t) => t.pilares))).toEqual(
      expect.arrayContaining([["bienestar-e-impacto"], ["mi-nueva-partida"]]),
    )
    expect(claude.usuario).toContain("- caso-coni: Caso Coni: humana + avatar.")
    expect(
      await contar("select count(*) as n from public.ideas where origen = 'motor' and pilar = 'ia-salud-mental'"),
    ).toBe(2)
    expect((await corrida())?.resumen).toMatchObject({
      queSubir: {
        pilaresSinMaterial: [
          "diagnostico-doble",
          "psicologia-en-la-mesa",
          "mujeres-lideres",
          "game-over-impostora",
          "inteligencia-emocional",
        ],
      },
    })
  })

  it("sends eight crossings to Claude in batches of three, one paid step each", async () => {
    await ochoTemas()
    const claude = simularClaude()

    const r = await correrMotor(deps(), { semana: SEMANA, manual: false })

    expect(r.resultado).toBe("lista")
    expect(claude.lotes.map((l) => l.length)).toEqual([3, 3, 2])
    expect(new Set(claude.lotes.flat().map((c) => c.id)).size).toBe(8)
    const gastos = await pool.query<{ clave: string; estado: string }>(
      "select clave, estado from public.gastos where paso = 'motor'",
    )
    expect(gastos.rows).toHaveLength(3)
    expect(gastos.rows.every((g) => g.estado === "confirmado")).toBe(true)
    expect(new Set(gastos.rows.map((g) => g.clave)).size).toBe(3)
    const c = await corrida()
    expect(c?.resumen).toMatchObject({ teorias: 8 })
    expect(Number(c?.costo_usd)).toBeCloseTo(0.018, 3)
  })

  it("keeps the batches that worked and discards the crossings of a failed one", async () => {
    await ochoTemas()
    simularClaude({ fallaLlamada: (n) => n === 2 })

    const r = await correrMotor(deps(), { semana: SEMANA, manual: false })

    expect(r.resultado).toBe("lista")
    const c = await corrida()
    expect(c).toMatchObject({ estado: "lista" })
    expect(c?.resumen).toMatchObject({ teorias: 5, descartadas: expect.any(Array) })
    const descartadas = await pool.query<{ motivo_fallo: string }>(
      "select motivo_fallo from public.teorias where estado = 'descartada_por_motor'",
    )
    expect(descartadas.rows).toHaveLength(3)
    expect(descartadas.rows.every((d) => d.motivo_fallo === "no alcancé a escribirla")).toBe(true)
    expect(await contar("select count(*) as n from public.teorias where estado = 'guardada'")).toBe(5)
    expect(await contar("select count(*) as n from public.gastos where paso = 'motor' and estado = 'reservado'")).toBe(
      0,
    )
  })

  it("confirms what Claude billed for a batch whose answer broke the schema, instead of releasing it", async () => {
    await ochoTemas()
    simularClaude()
    let llamada = 0
    servidor.use(
      http.post(URL_CLAUDE, () => {
        llamada += 1
        if (llamada !== 2) return undefined
        return HttpResponse.json({
          id: "msg_prueba",
          type: "message",
          role: "assistant",
          model: "claude-opus-5-5",
          content: [{ type: "text", text: JSON.stringify({ teorias: "no es una lista" }) }],
          stop_reason: "end_turn",
          stop_sequence: null,
          usage: USO,
        })
      }),
    )

    const r = await correrMotor(deps(), { semana: SEMANA, manual: false })

    expect(r.resultado).toBe("lista")
    const gastos = await pool.query<{ estado: string; real_usd: string }>(
      "select estado, real_usd::text from public.gastos where paso = 'motor'",
    )
    expect(gastos.rows).toHaveLength(3)
    expect(gastos.rows.every((g) => g.estado === "confirmado" && Number(g.real_usd) === COSTO_CLAUDE)).toBe(true)
  })

  it("counts what Claude billed for a failed batch in the run's cost, as the spend does", async () => {
    await ochoTemas()
    simularClaude()
    let llamada = 0
    servidor.use(
      http.post(URL_CLAUDE, () => {
        llamada += 1
        if (llamada !== 2) return undefined
        return HttpResponse.json({
          id: "msg_prueba",
          type: "message",
          role: "assistant",
          model: "claude-opus-5-5",
          content: [{ type: "text", text: "{" }],
          stop_reason: "max_tokens",
          stop_sequence: null,
          usage: USO,
        })
      }),
    )

    await correrMotor(deps(), { semana: SEMANA, manual: false })

    expect(Number((await corrida())?.costo_usd)).toBeCloseTo(3 * COSTO_CLAUDE, 4)
  })

  it("rethrows a Claude pause met in a later batch, so the pause opens, instead of keeping the run", async () => {
    await ochoTemas()
    simularClaude()
    let llamada = 0
    servidor.use(
      http.post(URL_CLAUDE, () => {
        llamada += 1
        if (llamada !== 2) return undefined
        return HttpResponse.json(
          { type: "error", error: { type: "billing_error", message: "billing" } },
          { status: 402 },
        )
      }),
    )

    const error = await correrMotor(deps(), { semana: SEMANA, manual: false }).catch((e: unknown) => e)

    expect(error).toMatchObject({ name: "PausaDeProveedor", proveedor: "claude", motivo: "pago" })
    expect((await corrida())?.estado).toBe("fallida")
  })

  it("fails the run and rethrows when every batch failed", async () => {
    await ochoTemas()
    simularClaude({ estado: 500 })

    await expect(correrMotor(deps(), { semana: SEMANA, manual: false })).rejects.toThrow()

    expect((await corrida())?.estado).toBe("fallida")
    expect(await contar("select count(*) as n from public.teorias where origen = 'motor'")).toBe(0)
  })

  it("names in each source the topic of the claim, not the topic of the idea", async () => {
    await tresTemas()
    simularClaude()

    await correrMotor(deps(), { semana: SEMANA, manual: false })

    const { rows } = await pool.query<{ fuentes: { tema: string }[] }>(
      "select fuentes from public.ideas where origen = 'motor' and gancho like 'Gancho%'",
    )
    const nombres = rows.flatMap((r) => r.fuentes.map((f) => f.tema))
    expect(nombres.length).toBeGreaterThan(0)
    expect(nombres.every((n) => ["Tema uno", "Tema dos", "Tema tres"].includes(n))).toBe(true)
  })

  it("does nothing the second time the same week", async () => {
    await tresTemas()
    const claude = simularClaude()
    await correrMotor(deps(), { semana: SEMANA, manual: false })

    const otra = await correrMotor(deps(), { semana: SEMANA, manual: true })

    expect(otra.resultado).toBe("ya_corrio")
    expect(claude.llamadas).toBe(1)
    expect(await contar("select count(*) as n from public.gastos where paso = 'motor'")).toBe(1)
  })

  it("runs again a week whose run failed, clearing what the failed attempt left", async () => {
    await tresTemas()
    await pool.query("insert into public.motor_corridas (semana, estado, motivo_fallo) values ($1, 'fallida', 'x')", [
      SEMANA,
    ])
    const sobra = await uno(
      "insert into public.teorias (titulo, tesis, origen, semana, creada_por) values ('sobra', 't', 'motor', $1, $2) returning id",
      [SEMANA, CONI],
    )
    await pool.query(
      "insert into public.ideas (numero, pilar, gancho, estado, fuerza, origen, semana, teoria_id) values (700, 'ia-salud-mental', 'sobra', 'idea', 'baja', 'motor', $1, $2)",
      [SEMANA, sobra],
    )
    simularClaude()

    const r = await correrMotor(deps(), { semana: SEMANA, manual: true })

    expect(r.resultado).toBe("lista")
    expect(await corrida()).toMatchObject({ estado: "lista", motivo_fallo: null })
    expect(await contar("select count(*) as n from public.ideas where gancho = 'sobra'")).toBe(0)
    expect(await contar("select count(*) as n from public.teorias where titulo = 'sobra'")).toBe(0)
    expect(await contar("select count(*) as n from public.ideas where origen = 'motor'")).toBe(6)
  })

  it("keeps a pinned idea from the failed attempt, and its theory, when the week runs again", async () => {
    await tresTemas()
    await pool.query("insert into public.motor_corridas (semana, estado, motivo_fallo) values ($1, 'fallida', 'x')", [
      SEMANA,
    ])
    const fijada = await uno(
      "insert into public.teorias (titulo, tesis, origen, semana, creada_por) values ('fijada', 't', 'motor', $1, $2) returning id",
      [SEMANA, CONI],
    )
    await pool.query(
      "insert into public.ideas (numero, pilar, gancho, estado, fuerza, origen, semana, teoria_id, fijada_en) values (710, 'ia-salud-mental', 'fijada', 'idea', 'baja', 'motor', $1, $2, now())",
      [SEMANA, fijada],
    )
    simularClaude()

    await correrMotor(deps(), { semana: SEMANA, manual: true })

    expect(await contar("select count(*) as n from public.ideas where gancho = 'fijada'")).toBe(1)
    expect(await contar("select count(*) as n from public.teorias where titulo = 'fijada'")).toBe(1)
  })

  it("takes over a run stuck in corriendo for more than 30 minutes but not a recent one", async () => {
    await tresTemas()
    await pool.query("insert into public.motor_corridas (semana, estado) values ($1, 'corriendo')", [SEMANA])
    const claude = simularClaude()

    const reciente = await correrMotor(deps(), { semana: SEMANA, manual: false })
    expect(reciente.resultado).toBe("ya_corrio")
    expect(claude.llamadas).toBe(0)

    await pool.query("update public.motor_corridas set creada_en = now() - interval '31 minutes'")
    const colgada = await correrMotor(deps(), { semana: SEMANA, manual: false })
    expect(colgada.resultado).toBe("lista")
    expect(claude.llamadas).toBe(1)
  })

  it("stores a crossing that gives nothing as a theory discarded by the engine, with no ideas", async () => {
    await tresTemas()
    simularClaude({ nada: (i) => i === 0 })

    await correrMotor(deps(), { semana: SEMANA, manual: false })

    const d = await pool.query<{ motivo_fallo: string; titulo: string | null }>(
      "select motivo_fallo, titulo from public.teorias where estado = 'descartada_por_motor'",
    )
    expect(d.rows).toHaveLength(1)
    expect(d.rows[0]?.motivo_fallo).toBe("No suma nada nuevo.")
    expect(
      await contar("select count(*) as n from public.ideas where origen = 'motor' and gancho like 'Gancho%'"),
    ).toBe(4)
    expect((await corrida())?.resumen).toMatchObject({ teorias: 2, ideas: 4, descartadas: [expect.anything()] })
  })

  it("inserts at most ideas_por_semana ideas, from the best theories", async () => {
    await tresTemas()
    await pool.query("update public.ajustes set ideas_por_semana = 3")
    simularClaude()

    await correrMotor(deps(), { semana: SEMANA, manual: false })

    expect(
      await contar("select count(*) as n from public.ideas where origen = 'motor' and gancho like 'Gancho%'"),
    ).toBe(3)
  })

  it("flags the ideas of weakly backed theories", async () => {
    await tresTemas("opinion")
    simularClaude()

    await correrMotor(deps(), { semana: SEMANA, manual: false })

    const { rows } = await pool.query<{ alertas: { tipo: string; texto: string }[] }>(
      "select alertas from public.ideas where gancho like 'Gancho%'",
    )
    expect(rows).toHaveLength(6)
    expect(rows.every((r) => r.alertas[0]?.texto === "respaldo débil" && r.alertas[0]?.tipo === "respaldo")).toBe(true)
  })

  it("ranks a topic with two discarded engine ideas below an equal one", async () => {
    const { t3 } = await tresTemas()
    const teoria = await uno(
      "insert into public.teorias (titulo, tesis, origen, semana, temas, creada_por) values ('previa', 't', 'motor', $1, $2, $3) returning id",
      [TRES_SEMANAS_ANTES, [t3], CONI],
    )
    for (const n of [601, 602]) {
      await pool.query(
        "insert into public.ideas (numero, pilar, gancho, estado, fuerza, origen, semana, teoria_id) values ($1, 'ia-salud-mental', 'previa', 'descartada', 'media', 'motor', $2, $3)",
        [n, TRES_SEMANAS_ANTES, teoria],
      )
    }
    const claude = simularClaude()

    await correrMotor(deps(), { semana: SEMANA, manual: false })

    expect(claude.cruces[0]?.temas.map((t) => t.id)).not.toContain(t3)
    expect(claude.cruces[2]?.temas.map((t) => t.id)).toContain(t3)
  })

  it("fills a cold start with single topics, relaxing the author rule", async () => {
    const ana = await autor("Ana")
    const m = await material(ana, "referente")
    const t = await tema("Solo", "deseo", 0)
    await afirmacion(m, ana, t, "uno")
    await afirmacion(m, ana, t, "dos")
    const sinClaims = await tema("Con una sola", "pareja", 1)
    await afirmacion(m, ana, sinClaims, "uno")
    const claude = simularClaude()

    const r = await correrMotor(deps(), { semana: SEMANA, manual: false })

    expect(r.resultado).toBe("lista")
    expect(claude.cruces).toHaveLength(1)
    expect(claude.cruces[0]).toMatchObject({ minimoAutores: 1 })
    expect(claude.cruces[0]?.temas).toHaveLength(1)
    expect(
      await contar("select count(*) as n from public.ideas where origen = 'motor' and gancho like 'Gancho%'"),
    ).toBe(2)
  })

  it("sends the guide, the strategy cards and the voice claims as context", async () => {
    await tresTemas()
    const coni = await autor("Coni")
    const estrategia = await material(coni, "estrategia")
    await pool.query(
      "insert into public.fichas (material_id, resumen, ideas_clave, citas, fuente) values ($1, 'Resumen de estrategia semanal', '[]', '[]', '{}')",
      [estrategia],
    )
    const voz = await material(coni, "voz_propia")
    const tv = await tema("Voz", "bienestar", 3)
    await afirmacion(voz, coni, tv, "Frase propia de Coni semanal")
    const claude = simularClaude()

    await correrMotor(deps(), { semana: SEMANA, manual: false })

    expect(claude.usuario).toContain("Resumen de estrategia semanal")
    expect(claude.usuario).toContain("Frase propia de Coni semanal")
  })

  it("fails the run with the limit motive and no ideas, and tells Coni, when the month's limit is reached", async () => {
    await tresTemas()
    const claude = simularClaude()
    const { rows } = await pool.query<{ t: string }>("select tope_mensual_usd::text as t from public.ajustes")
    await pool.query("update public.ajustes set tope_mensual_usd = 0.00001")
    const avisos = notificadorEnMemoria()
    try {
      const r = await correrMotor(deps(avisos), { semana: SEMANA, manual: false })
      expect(r.resultado).toBe("fallida")
    } finally {
      await pool.query("update public.ajustes set tope_mensual_usd = $1", [rows[0]?.t ?? "100"])
    }

    expect(claude.llamadas).toBe(0)
    expect(await corrida()).toMatchObject({ estado: "fallida", motivo_fallo: TEXTO_LIMITE })
    expect(await contar("select count(*) as n from public.ideas where origen = 'motor'")).toBe(0)
    expect(avisos.avisosEnviados.map((aviso) => aviso.tipo)).toEqual(["limite_alcanzado"])
  })

  describe("when the limit fits the first batch but not the second", () => {
    let tope = "100"
    beforeEach(async () => {
      const { rows } = await pool.query<{ t: string }>("select tope_mensual_usd::text as t from public.ajustes")
      tope = rows[0]?.t ?? "100"
    })
    afterEach(() => pool.query("update public.ajustes set tope_mensual_usd = $1, limite_duro_usd = null", [tope]))
    // Batch 1 is already reserved when Claude answers it: dropping the cap then leaves no room for batch 2 or 3.
    const limiteTrasElPrimerLote = (llamada: number) =>
      llamada === 1 ? pool.query("update public.ajustes set tope_mensual_usd = 0.00001") : Promise.resolve()
    const ideasDelMotor = () => contar("select count(*) as n from public.ideas where origen = 'motor'")

    it("keeps the run ready with the first batch's ideas and tells Coni once", async () => {
      await ochoTemas()
      const claude = simularClaude({ alLlamar: limiteTrasElPrimerLote })
      const avisos = notificadorEnMemoria()

      const r = await correrMotor(deps(avisos), { semana: SEMANA, manual: false })

      expect(r.resultado).toBe("lista")
      expect(claude.llamadas).toBe(1)
      expect((await corrida())?.estado).toBe("lista")
      expect(await ideasDelMotor()).toBeGreaterThan(0)
      expect(avisos.avisosEnviados.map((aviso) => aviso.tipo)).toEqual(["limite_alcanzado"])
    })

    it("keeps the paid ideas when the notice fails, and the retry tells Coni without redoing the run", async () => {
      await ochoTemas()
      const claude = simularClaude({ alLlamar: limiteTrasElPrimerLote })
      const fallido = notificadorEnMemoria()

      await expect(
        correrMotor(
          { ...deps(fallido), avisos: { ...fallido, aConi: () => Promise.reject(new Error("push caído")) } },
          { semana: SEMANA, manual: false },
        ),
      ).rejects.toThrow("push caído")

      expect((await corrida())?.estado).toBe("lista")
      const ideas = await ideasDelMotor()
      expect(ideas).toBeGreaterThan(0)
      const llamadasAntes = claude.llamadas

      const avisos = notificadorEnMemoria()
      expect(await correrMotor(deps(avisos), { semana: SEMANA, manual: false })).toEqual({ resultado: "ya_corrio" })
      expect(claude.llamadas).toBe(llamadasAntes)
      expect(await ideasDelMotor()).toBe(ideas)
      expect(avisos.avisosEnviados.map((aviso) => aviso.tipo)).toEqual(["limite_alcanzado"])
    })
  })

  it("leaves the run to a retry that tells Coni when the limit notice fails", async () => {
    await tresTemas()
    simularClaude()
    const { rows } = await pool.query<{ t: string }>("select tope_mensual_usd::text as t from public.ajustes")
    await pool.query("update public.ajustes set tope_mensual_usd = 0.00001")
    const fallido = notificadorEnMemoria()
    const avisos = notificadorEnMemoria()
    try {
      await expect(
        correrMotor(
          {
            ...deps(fallido),
            avisos: {
              ...fallido,
              aConi: () => Promise.reject(new Error("push caído")),
            },
          },
          { semana: SEMANA, manual: false },
        ),
      ).rejects.toThrow("push caído")
      await correrMotor(deps(avisos), { semana: SEMANA, manual: false })
    } finally {
      await pool.query("update public.ajustes set tope_mensual_usd = $1", [rows[0]?.t ?? "100"])
    }

    expect(avisos.avisosEnviados.map((aviso) => aviso.tipo)).toEqual(["limite_alcanzado"])
    expect(await corrida()).toMatchObject({ estado: "fallida", motivo_fallo: TEXTO_LIMITE })
  })

  it("fails the run with a Spanish motive and rethrows on any other error", async () => {
    await tresTemas()
    simularClaude({ estado: 500 })

    await expect(correrMotor(deps(), { semana: SEMANA, manual: false })).rejects.toThrow()

    const c = await corrida()
    expect(c?.estado).toBe("fallida")
    expect(c?.motivo_fallo).toMatch(/motor|semana|ideas/i)
    expect(await contar("select count(*) as n from public.ideas where origen = 'motor'")).toBe(0)
    expect(await contar("select count(*) as n from public.gastos where paso = 'motor' and estado = 'reservado'")).toBe(
      0,
    )
  })

  it("finishes with zero ideas, the upload report and no Claude call when there are no topics", async () => {
    const claude = simularClaude()

    const r = await correrMotor(deps(), { semana: SEMANA, manual: false })

    expect(r.resultado).toBe("lista")
    expect(claude.llamadas).toBe(0)
    const c = await corrida()
    expect(c?.estado).toBe("lista")
    expect(c?.resumen).toMatchObject({
      ideas: 0,
      teorias: 0,
      queSubir: { unSoloAutor: [], pilaresSinMaterial: expect.any(Array), interes: [] },
    })
  })

  it("orders «Qué subir después» by her current interest and stores its marks with the run (3c)", async () => {
    simularClaude()
    await pool.query("update public.ajustes set ritmo_interes_linkedin = 3, ritmo_interes_instagram = 3")
    const carla = await autor("Carla")
    const mCarla = await material(carla, "referente")
    const muchas = await tema("Muchas afirmaciones", "diagnostico-doble", 0)
    const alto = await tema("Alto en LinkedIn", "bienestar-e-impacto", 1)
    const bajo = await tema("Bajo en Instagram", "game-over-impostora", 2)
    for (const [t, n] of [
      [muchas, 6],
      [alto, 3],
      [bajo, 5],
    ] as const) {
      for (let i = 0; i < n; i += 1) await afirmacion(mCarla, carla, t, `Carla dice ${i} sobre ${t}`)
    }
    await pool.query(
      `insert into public.tema_calificaciones (tema_id, red, nivel, origen)
       values ($1, 'linkedin', 'alto', 'temas'), ($2, 'instagram', 'bajo', 'temas')`,
      [alto, bajo],
    )

    const r = await correrMotor(deps(), { semana: SEMANA, manual: false })

    expect(r.resultado).toBe("lista")
    expect((await corrida())?.resumen).toMatchObject({
      queSubir: {
        unSoloAutor: ["Alto en LinkedIn", "Muchas afirmaciones", "Bajo en Instagram"],
        interes: [
          { nombre: "Alto en LinkedIn", nivel: "alto", red: "linkedin" },
          { nombre: "Bajo en Instagram", nivel: "bajo", red: "instagram" },
        ],
      },
    })
  })

  it("logs and finishes in the old order when it cannot read the interest (3c)", async () => {
    simularClaude()
    // The real client, except that reading the interest fails.
    const sinInteres = new Proxy(db, {
      get(blanco, prop) {
        if (prop !== "rpc") return Reflect.get(blanco, prop)
        return (...args: unknown[]) => {
          if (args[0] === "interes_con_peso") throw new Error("Sin interés de prueba")
          return Reflect.apply(blanco.rpc, blanco, args)
        }
      },
    })
    const error = vi.spyOn(console, "error").mockImplementation(() => {})

    const r = await correrMotor({ ...deps(), db: sinInteres }, { semana: SEMANA, manual: false })

    expect(r.resultado).toBe("lista")
    expect(error).toHaveBeenCalledWith(expect.stringContaining("Qué subir después"), expect.anything())
    expect((await corrida())?.resumen).toMatchObject({ queSubir: { unSoloAutor: [], interes: [] } })
    error.mockRestore()
  })
})

describe("el interruptor del motor", () => {
  afterEach(() => pool.query("update public.ajustes set motor_semanal_activo = true"))

  it("skips the Sunday run, without registering it, when Coni turned it off", async () => {
    await pool.query("update public.ajustes set motor_semanal_activo = false")

    expect(await correrMotor(deps(), { semana: SEMANA, manual: false })).toEqual({ resultado: "apagado" })
    expect(await corrida()).toBeUndefined()
  })

  it("still runs «Proponer ahora» with the switch off: she asked for it", async () => {
    await pool.query("update public.ajustes set motor_semanal_activo = false")

    const resultado = await correrMotor(deps(), { semana: SEMANA, manual: true })

    expect(resultado.resultado).not.toBe("apagado")
    expect(await corrida()).toBeDefined()
  })
})
