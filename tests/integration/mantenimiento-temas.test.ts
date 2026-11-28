import Anthropic from "@anthropic-ai/sdk"
import { HttpResponse, http } from "msw"
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { mantenimientoFrecuente, mantenimientoNocturno } from "@/lib/mantenimiento/ejecutar"
import { AFIRMACIONES_POR_CORRIDA, type DepsMantenimientoTemas, mantenerTemas } from "@/lib/mantenimiento/temas"
import { almacenEnMemoria } from "@/lib/proveedores/almacen"
import { notificadorEnMemoria } from "@/lib/proveedores/avisos"
import { servidor } from "../msw"
import { CONI, pool, sinLimiteFijado } from "./db"
import { reiniciarCalibracion } from "./huellas-comun"
import { simularVoyage, URL_CLAUDE, USO } from "./procesar-comun"
import { clienteDeServicio } from "./servicio"

afterAll(() => pool.end())

const db = clienteDeServicio()

function deps(llave: string | null = "pa-de-prueba", almacen = almacenEnMemoria()): DepsMantenimientoTemas {
  return {
    db,
    almacen,
    ahora: () => new Date().toISOString(),
    claude: new Anthropic({ apiKey: "sk-ant-clave-de-prueba", maxRetries: 0 }),
    llaveVoyage: () => llave ?? undefined,
  }
}

let autorId = ""
let materialId = ""

async function limpiarTodo() {
  autorId = ""
  materialId = ""
  await reiniciarCalibracion()
  await pool.query("delete from public.afirmaciones")
  await pool.query("delete from public.temas")
  await pool.query("delete from public.materiales where texto_pegado = 'mant-temas'")
  await pool.query("delete from public.autores where nombre like 'Autor mant temas%'")
  await pool.query("delete from public.gastos where clave like 'temas:%' or paso = 'embedding'")
  await pool.query("delete from public.pausas_de_proveedor")
}
beforeEach(limpiarTodo)
afterEach(limpiarTodo)

async function sinVector(cuantas: number): Promise<string[]> {
  const a = await pool.query<{ id: string }>(
    "insert into public.autores (nombre, tipo) values ('Autor mant temas', 'persona') returning id",
  )
  autorId = a.rows[0]?.id ?? ""
  const m = await pool.query<{ id: string }>(
    `insert into public.materiales (tipo, autor_id, rol, texto_pegado, declaracion_sin_pacientes_en, subido_por)
     values ('documento', $1, 'referente', 'mant-temas', now(), $2) returning id`,
    [autorId, CONI],
  )
  materialId = m.rows[0]?.id ?? ""
  const { rows } = await pool.query<{ id: string }>(
    `insert into public.afirmaciones (material_id, autor_id, tramo, ubicacion, texto, cita, tipo, evidencia)
     select $1, $2, 0, '{"pagina": 1}', 'Idea ' || n, 'cita', 'consejo', 'opinion' from generate_series(1, $3) n
     returning id`,
    [materialId, autorId, cuantas],
  )
  return rows.map((r) => r.id)
}

async function conVector(): Promise<number> {
  const { rows } = await pool.query<{ n: string }>(
    "select count(*) as n from public.afirmaciones where vector is not null",
  )
  return Number(rows[0]?.n)
}

interface Pedido {
  messages: { content: string }[]
}

function simularClaude() {
  const llamadas = { nombres: 0, fusiones: 0 }
  servidor.use(
    http.post<never, Pedido>(URL_CLAUDE, async ({ request }) => {
      const cuerpo = await request.json()
      const usuario = cuerpo.messages[0]?.content ?? ""
      const datos = JSON.parse(usuario.split("<fuente>\n")[1]?.split("\n</fuente>")[0] ?? "{}")
      let salida: unknown
      if (Array.isArray(datos.grupos)) {
        llamadas.nombres += 1
        salida = {
          temas: (datos.grupos as { id: string }[]).map((g, i) => ({
            id: g.id,
            nombre: `Tema de mantenimiento ${i}`,
            descripcion: "Descripción.",
            pilar: "deseo",
            linkedin: null,
            instagram: null,
            capas: [],
          })),
        }
      } else {
        llamadas.fusiones += 1
        salida = { pares: [] }
      }
      return HttpResponse.json({
        id: "msg_prueba",
        type: "message",
        role: "assistant",
        model: "claude-sonnet-5-5",
        content: [{ type: "text", text: JSON.stringify(salida) }],
        stop_reason: "end_turn",
        stop_sequence: null,
        usage: USO,
      })
    }),
  )
  return llamadas
}

async function conTopeChico<T>(fn: () => Promise<T>): Promise<T> {
  const { rows } = await pool.query<{ t: string }>("select tope_mensual_usd::text as t from public.ajustes")
  const original = rows[0]?.t ?? "100"
  await pool.query("update public.ajustes set tope_mensual_usd = 0.00001")
  try {
    return await fn()
  } finally {
    await pool.query("update public.ajustes set tope_mensual_usd = $1", [original])
  }
}

beforeEach(sinLimiteFijado)

/** Gives the claim a vector 0.7071 from a new topic: under the topic threshold (0.8), over the provisional one (0.5). */
async function conTemaCercano(id: string): Promise<string> {
  const unitario = (a: number, b: number) => {
    const norma = Math.hypot(a, b)
    return `[${Array.from({ length: 1024 }, (_, k) => (k === 0 ? a / norma : k === 1 ? b / norma : 0)).join(",")}]`
  }
  await pool.query("update public.afirmaciones set vector = $1::extensions.vector where id = $2", [unitario(1, 1), id])
  const { rows } = await pool.query<{ id: string }>(
    "insert into public.temas (nombre, descripcion, centroide) values ('Cercano', 'd', $1::extensions.vector) returning id",
    [unitario(1, 0)],
  )
  return rows[0]?.id ?? ""
}

/** The provisional step fails for real: the service role loses its execute grant for the run. */
async function sinPasoProvisorio<T>(fn: () => Promise<T>): Promise<T> {
  await pool.query("revoke execute on function public.asignar_temas_provisorios(numeric) from service_role")
  try {
    return await fn()
  } finally {
    await pool.query("grant execute on function public.asignar_temas_provisorios(numeric) to service_role")
  }
}

describe("the model of the embeddings", () => {
  it("embeds with the vigente calibration's model and stamps each vector with it", async () => {
    await pool.query("update public.calibraciones_de_parecido set vigente = false where vigente")
    await pool.query(
      `insert into public.calibraciones_de_parecido (version, modelo, tema, grupo, fusion, puente_min, puente_max, vigente, motivo)
       values (2, 'voyage-4', 0.8, 0.8, 0.8, 0.6, 0.8, true, 'prueba')`,
    )
    const modelos: string[] = []
    servidor.use(
      http.post("https://api.voyageai.com/v1/embeddings", async ({ request }) => {
        const cuerpo = (await request.json()) as { input: string[]; model: string }
        modelos.push(cuerpo.model)
        return HttpResponse.json({
          data: cuerpo.input.map((_, index) => ({
            embedding: Array.from({ length: 1024 }, (_, i) => (i === 0 ? 1 : 0)),
            index,
          })),
          usage: { total_tokens: 10 },
        })
      }),
    )
    simularClaude()
    await sinVector(2)
    await mantenerTemas(deps())
    expect(modelos).toEqual(["voyage-4"])
    const { rows } = await pool.query("select distinct modelo_vector from public.afirmaciones")
    expect(rows).toEqual([{ modelo_vector: "voyage-4" }])
  })
})

describe("mantenerTemas", () => {
  it("embeds the claims without a vector, assigns them and forms topics from the pending ones", async () => {
    await sinVector(3)
    const voyage = simularVoyage()
    const claude = simularClaude()

    const resultado = await mantenerTemas(deps())

    expect(voyage.n).toBe(1)
    expect(claude.nombres).toBe(1)
    expect(resultado).toMatchObject({ tope: false, embebidas: 3 })
    expect(await conVector()).toBe(3)
    const { rows } = await pool.query<{ n: string }>(
      "select count(*) as n from public.afirmaciones where tema_id is not null",
    )
    expect(Number(rows[0]?.n)).toBe(3)
  })

  it("embeds at most 200 claims per run, in requests of at most 128", async () => {
    await sinVector(AFIRMACIONES_POR_CORRIDA + 1)
    const voyage = simularVoyage()
    simularClaude()

    const resultado = await mantenerTemas(deps())

    expect(resultado.embebidas).toBe(AFIRMACIONES_POR_CORRIDA)
    expect(voyage.entradas.map((e) => e.length)).toEqual([128, 72])
    expect(await conVector()).toBe(AFIRMACIONES_POR_CORRIDA)
  })

  it("skips the embeddings without a Voyage key, with no failure, and still forms topics from claims that have a vector", async () => {
    await sinVector(3)
    const voyage = simularVoyage()
    simularClaude()

    const resultado = await mantenerTemas(deps(null))

    expect(voyage.n).toBe(0)
    expect(resultado).toMatchObject({ tope: false, embebidas: 0 })
    expect(await conVector()).toBe(0)
  })

  it("survives a Voyage outage: the claims stay without a vector and topics still form from those that have one", async () => {
    const ids = await sinVector(5)
    const vector = `[${Array.from({ length: 1024 }, () => 0.5).join(",")}]`
    await pool.query("update public.afirmaciones set vector = $1::extensions.vector where id = any($2::uuid[])", [
      vector,
      ids.slice(0, 3),
    ])
    simularVoyage(500)
    const claude = simularClaude()
    const aviso = vi.spyOn(console, "warn").mockImplementation(() => undefined)

    const resultado = await mantenerTemas(deps())

    expect(resultado).toMatchObject({ tope: false, embebidas: 0 })
    expect(claude.nombres).toBe(1)
    expect(await conVector()).toBe(3)
    expect(aviso).toHaveBeenCalledWith(expect.stringContaining("2"))
    aviso.mockRestore()
  })

  it("assigns a pending claim that already has a vector to a topic that formed after it", async () => {
    const [id] = await sinVector(1)
    const eje = (i: number) => `[${Array.from({ length: 1024 }, (_, k) => (k === i ? 1 : 0)).join(",")}]`
    await pool.query("update public.afirmaciones set vector = $1::extensions.vector where id = $2", [eje(0), id])
    const { rows } = await pool.query<{ id: string }>(
      "insert into public.temas (nombre, descripcion, centroide) values ('Formado después', 'd', $1::extensions.vector) returning id",
      [eje(0)],
    )
    simularVoyage()
    simularClaude()

    await mantenerTemas(deps())

    const asignada = await pool.query<{ tema_id: string | null }>(
      "select tema_id from public.afirmaciones where id = $1",
      [id],
    )
    expect(asignada.rows[0]?.tema_id).toBe(rows[0]?.id)
  })

  it("pays for embeddings and names without leaving result files in the store", async () => {
    await sinVector(3)
    simularVoyage()
    simularClaude()
    const almacen = almacenEnMemoria()

    const resultado = await mantenerTemas(deps("pa-de-prueba", almacen))

    expect(resultado.formacion?.creados).toBe(1)
    expect(almacen.claves()).toEqual([])
    const { rows } = await pool.query(
      "select 1 from public.gastos where clave like 'temas:%' and estado = 'confirmado'",
    )
    expect(rows).toHaveLength(2)
  })

  it("returns tope without failing when the monthly cap is reached", async () => {
    await sinVector(3)
    simularVoyage()
    simularClaude()

    const resultado = await conTopeChico(() => mantenerTemas(deps()))

    expect(resultado.tope).toBe(true)
    expect(await conVector()).toBe(0)
  })

  it("gives a claim that found no topic its nearest one as provisional, in the same run", async () => {
    const [id] = await sinVector(1)
    const temaId = await conTemaCercano(id ?? "")
    simularVoyage()
    const claude = simularClaude()

    const resultado = await mantenerTemas(deps())

    expect(claude.nombres).toBe(0)
    expect(resultado.asignadas).toBe(0)
    expect(resultado.provisorios).toEqual({ revisadas: 1, conProvisorio: 1, cambiadas: 1 })
    const fila = await pool.query<{ tema_id: string | null; tema_provisorio_id: string | null; parecido: number }>(
      `select tema_id, tema_provisorio_id, round(parecido_provisorio::numeric, 4)::float8 as parecido
         from public.afirmaciones where id = $1`,
      [id],
    )
    expect(fila.rows[0]).toEqual({
      tema_id: null,
      tema_provisorio_id: temaId,
      parecido: expect.closeTo(Math.SQRT1_2, 4),
    })
  })

  it("still gives provisional topics when the monthly cap stops the embeddings", async () => {
    const [id] = await sinVector(4)
    const temaId = await conTemaCercano(id ?? "")
    simularVoyage()
    simularClaude()

    const resultado = await conTopeChico(() => mantenerTemas(deps()))

    expect(resultado).toMatchObject({ tope: true, provisorios: { revisadas: 1, conProvisorio: 1, cambiadas: 1 } })
    const { rows } = await pool.query("select tema_provisorio_id from public.afirmaciones where id = $1", [id])
    expect(rows).toEqual([{ tema_provisorio_id: temaId }])
  })
})

describe("mantenerTemas when the provisional step fails", () => {
  afterEach(() => vi.restoreAllMocks())

  it("logs the step and keeps the rest of the result, the provider pause included", async () => {
    const aviso = vi.spyOn(console, "warn").mockImplementation(() => undefined)
    await sinVector(3)
    simularVoyage(402)
    simularClaude()

    const resultado = await sinPasoProvisorio(() => mantenerTemas(deps()))

    expect(resultado).toMatchObject({ tope: false, embebidas: 0, provisorios: null })
    expect(resultado.formacion).not.toBeNull()
    expect(resultado.pausa).toMatchObject({ proveedor: "voyage", motivo: "pago" })
    expect(aviso).toHaveBeenCalledWith(expect.stringMatching(/^Temas provisorios: .*asignar_temas_provisorios/))
  })

  it("keeps tope when the monthly cap was reached", async () => {
    const aviso = vi.spyOn(console, "warn").mockImplementation(() => undefined)
    await sinVector(3)
    simularVoyage()
    simularClaude()

    const resultado = await conTopeChico(() => sinPasoProvisorio(() => mantenerTemas(deps())))

    expect(resultado).toMatchObject({ tope: true, formacion: null, provisorios: null })
    expect(aviso).toHaveBeenCalledWith(expect.stringMatching(/^Temas provisorios: /))
  })
})

describe("mantenerTemas con un proveedor en pausa", () => {
  it("hands a Voyage pause to the caller and keeps the claims without a vector", async () => {
    await sinVector(3)
    simularVoyage(402)
    simularClaude()

    const resultado = await mantenerTemas(deps())

    expect(resultado.pausa).toMatchObject({ proveedor: "voyage", motivo: "pago" })
    expect(resultado.embebidas).toBe(0)
    expect(await conVector()).toBe(0)
  })

  it("answers no pause when the embeddings work", async () => {
    await sinVector(3)
    simularVoyage()
    simularClaude()

    expect((await mantenerTemas(deps())).pausa).toBeNull()
  })
})

describe("maintenance runs", () => {
  const base = () => ({
    db,
    almacen: almacenEnMemoria(),
    avisos: notificadorEnMemoria(),
    ahora: () => new Date().toISOString(),
    chequear: async () => ({ ok: false, motivo: "prueba" }),
  })

  it("runs the topics job inside the ten-minute maintenance, without any links job", async () => {
    await sinVector(3)
    simularVoyage()
    simularClaude()

    const resultado = await mantenimientoFrecuente({
      ...base(),
      almacen: () => almacenEnMemoria(),
      dispararGrabacion: async () => undefined,
      dispararProduccion: async () => undefined,
      dispararArmado: async () => undefined,
      temas: async () => deps(),
    })

    expect(resultado.temas).toMatchObject({ tope: false, embebidas: 3 })
    expect("vinculos" in resultado).toBe(false)
  })

  it("skips the topics job without calling Claude while Claude is paused", async () => {
    await sinVector(3)
    simularVoyage()
    const claude = simularClaude()
    await pool.query("select public.abrir_pausa_de_proveedor('claude', 'cuota', 'x')")

    const resultado = await mantenimientoFrecuente({
      ...base(),
      almacen: () => almacenEnMemoria(),
      dispararGrabacion: async () => undefined,
      dispararProduccion: async () => undefined,
      dispararArmado: async () => undefined,
      temas: async () => deps(),
    })

    expect(resultado.temas).toEqual({ omitido: true, pausa: "claude" })
    expect(claude.nombres).toBe(0)
  })

  it("opens the Claude pause met while forming topics instead of failing the run", async () => {
    await sinVector(3)
    simularVoyage()
    servidor.use(
      http.post(URL_CLAUDE, () =>
        HttpResponse.json(
          { type: "error", error: { type: "authentication_error", message: "invalid x-api-key" } },
          { status: 401 },
        ),
      ),
    )
    const avisos = notificadorEnMemoria()

    const resultado = await mantenimientoFrecuente({
      ...base(),
      avisos,
      almacen: () => almacenEnMemoria(),
      dispararGrabacion: async () => undefined,
      dispararProduccion: async () => undefined,
      dispararArmado: async () => undefined,
      temas: async () => deps(),
    })

    expect(resultado.temas).toEqual({ pausa: "claude" })
    expect(avisos.aWavEnviados.map((a) => a.asunto)).toEqual(["Claude (Anthropic) en pausa: llave rechazada"])
  })

  it("opens the Voyage pause the topics job met, and still forms topics", async () => {
    await sinVector(3)
    simularVoyage(401)
    simularClaude()
    const avisos = notificadorEnMemoria()

    const resultado = await mantenimientoFrecuente({
      ...base(),
      avisos,
      almacen: () => almacenEnMemoria(),
      dispararGrabacion: async () => undefined,
      dispararProduccion: async () => undefined,
      dispararArmado: async () => undefined,
      temas: async () => deps(),
    })

    expect(resultado.temas).toMatchObject({ tope: false, embebidas: 0 })
    expect(avisos.aWavEnviados.map((a) => a.asunto)).toEqual(["Voyage en pausa: llave rechazada"])
  })

  it("skips the nightly merges while Claude is paused", async () => {
    const claude = simularClaude()
    await pool.query("select public.abrir_pausa_de_proveedor('claude', 'cuota', 'x')")

    const resultado = await mantenimientoNocturno({
      ...base(),
      almacen: almacenEnMemoria(),
      volcarBase: async () => new Uint8Array([1, 2, 3]),
      anotarBorrado: async () => {},
      temas: async () => deps(),
    })

    expect(resultado.fusiones).toEqual({ omitido: true, pausa: "claude" })
    expect(claude.fusiones).toBe(0)
  })

  it("opens the Claude pause met by the nightly merges instead of failing the run", async () => {
    const vector = (segundo: number) =>
      `[${Array.from({ length: 1024 }, (_, i) => (i === 0 ? 1 : i === 1 ? segundo : 0)).join(",")}]`
    const temas = await pool.query<{ id: string }>(
      `insert into public.temas (nombre, descripcion, centroide)
       values ('Deseo bajo', 'd', $1::extensions.vector), ('Poco deseo', 'd', $2::extensions.vector) returning id`,
      [vector(0), vector(0.2)],
    )
    const [grande, chico] = temas.rows.map((t) => t.id)
    const ids = await sinVector(3)
    await pool.query("update public.afirmaciones set vector = $2::extensions.vector, tema_id = $3 where id = any($1)", [
      ids.slice(0, 2),
      vector(0),
      grande,
    ])
    await pool.query("update public.afirmaciones set vector = $2::extensions.vector, tema_id = $3 where id = any($1)", [
      ids.slice(2),
      vector(0.2),
      chico,
    ])
    let llamadas = 0
    servidor.use(
      http.post(URL_CLAUDE, () => {
        llamadas += 1
        return HttpResponse.json(
          { type: "error", error: { type: "billing_error", message: "billing" } },
          { status: 402 },
        )
      }),
    )
    const avisos = notificadorEnMemoria()

    const resultado = await mantenimientoNocturno({
      ...base(),
      avisos,
      almacen: almacenEnMemoria(),
      volcarBase: async () => new Uint8Array([1, 2, 3]),
      anotarBorrado: async () => {},
      temas: async () => deps(),
    })

    expect(llamadas).toBe(1)
    expect(resultado.fusiones).toEqual({ pausa: "claude" })
    expect(avisos.aWavEnviados.map((a) => a.asunto)).toEqual(["Claude (Anthropic) en pausa: pago pendiente"])
  })

  it("skips the topics job when its builder says there is nothing to work with", async () => {
    const resultado = await mantenimientoFrecuente({
      ...base(),
      almacen: () => almacenEnMemoria(),
      dispararGrabacion: async () => undefined,
      dispararProduccion: async () => undefined,
      dispararArmado: async () => undefined,
      temas: async () => null,
    })

    expect(resultado.temas).toEqual({ omitido: true })
  })

  it("runs the merges inside the nightly maintenance", async () => {
    const claude = simularClaude()
    const resultado = await mantenimientoNocturno({
      ...base(),
      almacen: almacenEnMemoria(),
      volcarBase: async () => new Uint8Array([1, 2, 3]),
      anotarBorrado: async () => {},
      temas: async () => deps(),
    })

    expect(resultado.fusiones).toMatchObject({ tope: false, fusionados: 0 })
    expect(claude.fusiones).toBe(0)
  })

  it("tells Coni when the month's limit stops the topics job, and does not fail the run", async () => {
    await pool.query("delete from public.avisos where clave like 'limite_alcanzado:%'")
    await sinVector(3)
    simularVoyage()
    simularClaude()
    const avisos = notificadorEnMemoria()

    const resultado = await conTopeChico(() =>
      mantenimientoFrecuente({
        ...base(),
        almacen: () => almacenEnMemoria(),
        avisos,
        dispararGrabacion: async () => undefined,
        dispararProduccion: async () => undefined,
        dispararArmado: async () => undefined,
        temas: async () => deps(),
      }),
    )

    expect(resultado.temas).toMatchObject({ tope: true })
    expect(avisos.avisosEnviados.map((aviso) => aviso.tipo)).toEqual(["limite_alcanzado"])
  })

  it("fails the run when the month's first limit notice cannot be sent", async () => {
    await pool.query("delete from public.avisos where clave like 'limite_alcanzado:%'")
    await sinVector(3)
    simularVoyage()
    simularClaude()
    const avisos = notificadorEnMemoria()
    avisos.aWav = async () => {
      throw new Error("correo caído")
    }

    const error = await conTopeChico(() =>
      mantenimientoFrecuente({
        ...base(),
        almacen: () => almacenEnMemoria(),
        avisos,
        dispararGrabacion: async () => undefined,
        dispararProduccion: async () => undefined,
        dispararArmado: async () => undefined,
        temas: async () => deps(),
      }),
    ).then(
      () => new Error("se esperaba un rechazo"),
      (e: unknown) => (e instanceof Error ? e : new Error(String(e))),
    )

    expect(error).toBeInstanceOf(AggregateError)
    expect(error.message).toContain("temas: correo caído")
  })

  it("lets a failing topics job through enSerie without stopping the rest", async () => {
    const error = await mantenimientoFrecuente({
      ...base(),
      almacen: () => almacenEnMemoria(),
      dispararGrabacion: async () => undefined,
      dispararProduccion: async () => undefined,
      dispararArmado: async () => undefined,
      temas: async () => {
        throw new Error("sin llaves")
      },
    }).then(
      () => new Error("se esperaba un rechazo"),
      (e: unknown) => (e instanceof Error ? e : new Error(String(e))),
    )

    expect(error).toBeInstanceOf(AggregateError)
    expect(error.message).toContain("temas: sin llaves")
  })
})
