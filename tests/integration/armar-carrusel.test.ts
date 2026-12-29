import Anthropic from "@anthropic-ai/sdk"
import { delay, HttpResponse, http } from "msw"
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest"
import type { EntradaDeRender, Render } from "@/lib/carrusel/render"
import { leerVersionVigente } from "@/lib/datos/carrusel"
import { PausaDeProveedor } from "@/lib/dominio/pausas"
import { hashTextoDeCarrusel } from "@/lib/dominio/puertas"
import { barrerGastos } from "@/lib/mantenimiento/gastos"
import { armarCarrusel, type DepsArmado } from "@/lib/produccion/armar-carrusel"
import { almacenEnMemoria } from "@/lib/proveedores/almacen"
import { notificadorEnMemoria } from "@/lib/proveedores/avisos"
import { servidor } from "../msw"
import { asumir, comoConi, comoServicio, pool, sinLimiteFijado } from "./db"
import { aplicar } from "./flujo"
import { clienteDeServicio } from "./servicio"
import { borrarSembrado, leerFila, sembrarCarrusel } from "./siembra"

const creadas: string[] = []
afterEach(() => servidor.resetHandlers())
afterAll(async () => {
  await borrarSembrado(creadas, [])
  await pool.end()
})

const PNG = new Uint8Array([137, 80, 78, 71])
const PDF = new Uint8Array([37, 80, 68, 70])

function doble(respuestas: Render[]) {
  const almacen = almacenEnMemoria()
  const avisos = notificadorEnMemoria()
  const pedidos: EntradaDeRender[] = []
  const deps: DepsArmado = {
    db: clienteDeServicio(),
    almacen,
    avisos,
    ahora: () => new Date().toISOString(),
    renderizar: async (entrada) => {
      pedidos.push(entrada)
      const respuesta = respuestas.shift()
      if (!respuesta) throw new Error("Se pidió un render de más")
      return respuesta
    },
    fuente: async () => "data:font/ttf;base64,AAAA",
    claude: async () => new Anthropic({ apiKey: "sk-ant-clave-de-prueba", maxRetries: 0 }),
  }
  return { deps, almacen, avisos, pedidos }
}

const listo = (laminas: number): Render => ({
  tipo: "listo",
  pngs: Array.from({ length: laminas }, () => PNG),
  pdf: PDF,
})

async function carrusel(destino: "armando_carrusel" | "carrusel_por_aprobar" = "armando_carrusel") {
  const id = await sembrarCarrusel(destino)
  creadas.push(id)
  return id
}

/** Coni signs the latest version again (after a shortening), with the real transition. */
async function firmarDeNuevo(id: string) {
  const v = await leerVersionVigente(clienteDeServicio(), id)
  if (!v) throw new Error("sin versión")
  const hash = hashTextoDeCarrusel(v)
  const c = await pool.connect()
  try {
    // `asumir` sets the role with `set local`: it only holds inside a transaction.
    await c.query("begin")
    await aplicar(c, id, comoConi, {
      tipo: "firmar_carrusel",
      actor: "coni",
      hashVisto: hash,
      hashActual: hash,
      en: new Date(Date.now() - 60_000).toISOString(),
    })
    await c.query("commit")
  } catch (error) {
    await c.query("rollback")
    throw error
  } finally {
    c.release()
  }
}

beforeEach(sinLimiteFijado)

// 1000 tokens in and 100 out on Opus: 0.006 USD.
const RESPUESTA_DE_ACORTADO = {
  id: "msg_prueba",
  type: "message",
  role: "assistant",
  model: "claude-opus-5-5",
  content: [{ type: "text", text: JSON.stringify({ laminas: [{ numero: 4, texto: "No ve cómo cambia tu voz." }] }) }],
  stop_reason: "end_turn",
  stop_sequence: null,
  usage: { input_tokens: 1000, output_tokens: 100, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 },
}

/** The failed run lands in error_produccion and Coni presses Reintentar: a new attempt of the same version. */
async function reintentar(id: string, explicacion: string) {
  const c = await pool.connect()
  try {
    await c.query("begin")
    await aplicar(c, id, comoServicio, { tipo: "falla_produccion", explicacion })
    await aplicar(c, id, comoConi, { tipo: "reintentar", ahora: new Date().toISOString() })
    await c.query("commit")
  } catch (error) {
    await c.query("rollback")
    throw error
  } finally {
    c.release()
  }
}

async function gastosDelCarrusel(id: string) {
  const { rows } = await pool.query(
    "select estado, real_usd::float8 as real, sin_cobro from public.gastos where pieza_id = $1 and paso = 'carrusel' order by id",
    [id],
  )
  return rows
}

describe("armarCarrusel", () => {
  it("renders the signed version, uploads one PNG per slide and the PDF, and puts the piece at gate 2", async () => {
    const id = await carrusel()
    const d = doble([listo(6)])

    expect(await armarCarrusel(d.deps, id)).toEqual({ resultado: "armado" })

    const version = await leerVersionVigente(clienteDeServicio(), id)
    expect(version?.estado).toBe("listo")
    expect(d.almacen.claves().sort()).toEqual([...(version?.pngClaves ?? []), version?.pdfClave].sort())
    expect(d.almacen.obtener(version?.pdfClave ?? "")?.tipo).toBe("application/pdf")
    expect((await leerFila(id)).estado).toBe("carrusel_por_aprobar")
    expect(d.pedidos[0]).toMatchObject({ variante: "crema", marca: expect.stringMatching(/^Constanza del Rosario/) })
  })

  it("does nothing the second time: the version is already rendered", async () => {
    const id = await carrusel()
    const d = doble([listo(6)])
    await armarCarrusel(d.deps, id)
    expect(await armarCarrusel(d.deps, id)).toEqual({ resultado: "nada_que_hacer" })
    expect(d.pedidos).toHaveLength(1)
  })

  it("shortens only the overflowing slides once, as a new text that goes back to gate 1", async () => {
    const id = await carrusel()
    const cuerpos: string[] = []
    servidor.use(
      http.post("https://api.anthropic.com/v1/messages", async ({ request }) => {
        cuerpos.push(JSON.stringify(await request.json()))
        return HttpResponse.json({
          id: "msg_prueba",
          type: "message",
          role: "assistant",
          model: "claude-opus-5-5",
          content: [
            { type: "text", text: JSON.stringify({ laminas: [{ numero: 4, texto: "No ve cómo cambia tu voz." }] }) },
          ],
          stop_reason: "end_turn",
          stop_sequence: null,
          usage: { input_tokens: 900, output_tokens: 60, cache_creation_input_tokens: 0, cache_read_input_tokens: 800 },
        })
      }),
    )
    const d = doble([{ tipo: "desborda", laminas: [3] }])

    expect(await armarCarrusel(d.deps, id)).toEqual({ resultado: "acortado" })

    expect(cuerpos).toHaveLength(1)
    expect(cuerpos[0]).toContain("Acorta solo estas láminas: 4")
    const nueva = await leerVersionVigente(clienteDeServicio(), id)
    expect(nueva).toMatchObject({ origen: "acortado", estado: "escrito" })
    expect(nueva?.laminas[3]).toEqual({ tipo: "idea", texto: "No ve cómo cambia tu voz.", destacado: "voz" })
    expect(await leerFila(id)).toMatchObject({
      estado: "guion_por_aprobar",
      puerta1_hash: null,
      explicacion: "Acorté la lámina 4 para que quepa. Léela y fírmala de nuevo.",
    })
    const { rows } = await pool.query("select estado from public.gastos where pieza_id = $1 and paso = 'carrusel'", [
      id,
    ])
    expect(rows).toEqual([{ estado: "confirmado" }])
    expect(d.almacen.claves()).toEqual([])
  })

  it("sends a shortened version that still overflows back to gate 1 without calling Claude again", async () => {
    const id = await carrusel()
    servidor.use(
      http.post("https://api.anthropic.com/v1/messages", () =>
        HttpResponse.json({
          id: "msg_prueba",
          type: "message",
          role: "assistant",
          model: "claude-opus-5-5",
          content: [
            { type: "text", text: JSON.stringify({ laminas: [{ numero: 4, texto: "No ve cómo cambia tu voz." }] }) },
          ],
          stop_reason: "end_turn",
          stop_sequence: null,
          usage: { input_tokens: 900, output_tokens: 60, cache_creation_input_tokens: 0, cache_read_input_tokens: 800 },
        }),
      ),
    )
    await armarCarrusel(doble([{ tipo: "desborda", laminas: [3] }]).deps, id)
    await firmarDeNuevo(id)
    servidor.resetHandlers()

    const d = doble([{ tipo: "desborda", laminas: [3, 4] }])
    expect(await armarCarrusel(d.deps, id)).toEqual({ resultado: "muy_largo" })

    expect(await leerFila(id)).toMatchObject({
      estado: "guion_por_aprobar",
      puerta1_hash: null,
      explicacion: "Las láminas 4 y 5 quedaron muy largas. Pide un cambio para acortarlas.",
    })
    expect((await leerVersionVigente(clienteDeServicio(), id))?.estado).toBe("fallo")
  })

  it("drops a design change that does not fit and shows her the version she saw, without Claude", async () => {
    const id = await carrusel("carrusel_por_aprobar")
    const vista = await leerVersionVigente(clienteDeServicio(), id)
    const c = await pool.connect()
    try {
      await c.query("begin")
      await asumir(c, comoConi)
      const { rows } = await c.query("select version from public.piezas where id = $1", [id])
      await c.query('select public.cambiar_diseno_de_carrusel($1, $2, $3::jsonb, \'{"variante": "oscura"}\'::jsonb)', [
        id,
        rows[0].version,
        JSON.stringify(vista?.laminas),
      ])
      await c.query("commit")
    } finally {
      c.release()
    }
    const d = doble([{ tipo: "desborda", laminas: [2] }])

    expect(await armarCarrusel(d.deps, id)).toEqual({ resultado: "diseno_no_cabe" })

    expect(await leerVersionVigente(clienteDeServicio(), id)).toEqual(vista)
    expect(await leerFila(id)).toMatchObject({
      estado: "carrusel_por_aprobar",
      explicacion: "Ese cambio no cabe en la lámina. Prueba otro.",
      cambios_de_texto: 0,
    })
    expect(d.almacen.claves()).toEqual([])
  })

  it("confirms Claude's spend as soon as she answers, and a retry never asks her again", async () => {
    const id = await carrusel()
    const cuerpos: string[] = []
    servidor.use(
      http.post("https://api.anthropic.com/v1/messages", () => {
        cuerpos.push("pedido")
        // The same text as before: guardar_acortado refuses it (acortado_invalido) after Claude was paid.
        return HttpResponse.json({
          id: "msg_prueba",
          type: "message",
          role: "assistant",
          model: "claude-opus-5-5",
          content: [
            {
              type: "text",
              text: JSON.stringify({
                laminas: [{ numero: 4, texto: "No ve cómo cambia tu voz cuando hablas de tu familia." }],
              }),
            },
          ],
          stop_reason: "end_turn",
          stop_sequence: null,
          usage: { input_tokens: 900, output_tokens: 60, cache_creation_input_tokens: 0, cache_read_input_tokens: 800 },
        })
      }),
    )

    await expect(armarCarrusel(doble([{ tipo: "desborda", laminas: [3] }]).deps, id)).rejects.toThrow()
    const gastos = await pool.query(
      "select estado, real_usd > 0 as pagado from public.gastos where pieza_id = $1 and paso = 'carrusel'",
      [id],
    )
    expect(gastos.rows).toEqual([{ estado: "confirmado", pagado: true }])

    const reintento = doble([{ tipo: "desborda", laminas: [3] }])
    expect(await armarCarrusel(reintento.deps, id)).toEqual({ resultado: "muy_largo" })
    expect(cuerpos).toHaveLength(1)
    expect(reintento.avisos.aWavEnviados.map((a) => a.asunto)).toEqual(["Se perdió un acortado pagado de un carrusel"])
    expect(reintento.avisos.aWavEnviados[0]?.detalle).toContain(`/guion/${id}`)
    expect(reintento.avisos.aWavEnviados[0]?.detalle).not.toContain("«")
  })

  it("confirms what a refused shortening cost on a key of its own and sends the version back to gate 1", async () => {
    const id = await carrusel()
    let pedidos = 0
    servidor.use(
      http.post("https://api.anthropic.com/v1/messages", () => {
        pedidos += 1
        return HttpResponse.json({ ...RESPUESTA_DE_ACORTADO, content: [], stop_reason: "refusal" })
      }),
    )

    expect(await armarCarrusel(doble([{ tipo: "desborda", laminas: [3] }]).deps, id)).toEqual({
      resultado: "muy_largo",
    })

    expect(pedidos).toBe(1)
    // A refusal keeps the «do not ask again» marker: released without sin_cobro, so it never reopens.
    expect(await gastosDelCarrusel(id)).toEqual([
      { estado: "liberado", real: null, sin_cobro: false },
      { estado: "confirmado", real: 0.006, sin_cobro: false },
    ])
  })

  it("confirms what an answer without the slides asked for cost and releases the key for Reintentar, not as a refusal", async () => {
    const id = await carrusel()
    servidor.use(
      http.post("https://api.anthropic.com/v1/messages", () =>
        HttpResponse.json({
          ...RESPUESTA_DE_ACORTADO,
          content: [{ type: "text", text: JSON.stringify({ laminas: [{ numero: 9, texto: "Otra." }] }) }],
        }),
      ),
    )

    await expect(armarCarrusel(doble([{ tipo: "desborda", laminas: [3] }]).deps, id)).rejects.toThrow(
      "Claude no devolvió las láminas que pedí acortar.",
    )

    expect(await gastosDelCarrusel(id)).toEqual([
      { estado: "liberado", real: null, sin_cobro: true },
      { estado: "confirmado", real: 0.006, sin_cobro: false },
    ])
  })

  it("keeps the key reserved for the sweep when the bill of a failed shortening could not be confirmed", async () => {
    const id = await carrusel()
    servidor.use(
      http.post("https://api.anthropic.com/v1/messages", () =>
        HttpResponse.json({
          ...RESPUESTA_DE_ACORTADO,
          content: [{ type: "text", text: JSON.stringify({ laminas: [{ numero: 9, texto: "Otra." }] }) }],
        }),
      ),
    )
    const { deps } = doble([{ tipo: "desborda", laminas: [3] }])
    const real = deps.db
    // The database refuses the bill's own key: only that write fails.
    deps.db = new Proxy(real, {
      get(objetivo, nombre, receptor) {
        if (nombre !== "rpc") return Reflect.get(objetivo, nombre, receptor)
        return (funcion: string, args: { p_clave?: string }) =>
          funcion === "reservar_gasto" && args.p_clave?.includes(":falla:")
            ? Promise.resolve({ data: null, error: { message: "caida", details: null } })
            : Reflect.apply(objetivo.rpc, objetivo, [funcion, args])
      },
    })

    await expect(armarCarrusel(deps, id)).rejects.toThrow("Claude no devolvió las láminas que pedí acortar.")

    expect(await gastosDelCarrusel(id)).toEqual([{ estado: "reservado", real: null, sin_cobro: false }])
  })

  it("counts a billed failed shortening once through the sweep, and Reintentar asks Claude again", async () => {
    const id = await carrusel()
    let pedidos = 0
    servidor.use(
      http.post("https://api.anthropic.com/v1/messages", () => {
        pedidos += 1
        if (pedidos === 1) {
          return HttpResponse.json({
            ...RESPUESTA_DE_ACORTADO,
            content: [{ type: "text", text: JSON.stringify({ laminas: [{ numero: 9, texto: "Otra." }] }) }],
          })
        }
        return HttpResponse.json(RESPUESTA_DE_ACORTADO)
      }),
    )
    await expect(armarCarrusel(doble([{ tipo: "desborda", laminas: [3] }]).deps, id)).rejects.toThrow()

    // The sweep runs past the hour: the round's key must not add its estimate to what was already confirmed.
    await barrerGastos({ db: clienteDeServicio(), ahora: () => new Date(Date.now() + 2 * 3_600_000).toISOString() })
    expect(await gastosDelCarrusel(id)).toEqual([
      { estado: "liberado", real: null, sin_cobro: true },
      { estado: "confirmado", real: 0.006, sin_cobro: false },
    ])

    await reintentar(id, "No pude acortar las láminas.")
    const reintento = doble([{ tipo: "desborda", laminas: [3] }])
    expect(await armarCarrusel(reintento.deps, id)).toEqual({ resultado: "acortado" })

    expect(pedidos).toBe(2)
    expect(reintento.avisos.aWavEnviados).toEqual([])
    expect(await gastosDelCarrusel(id)).toEqual([
      { estado: "confirmado", real: 0.006, sin_cobro: false },
      { estado: "confirmado", real: 0.006, sin_cobro: false },
    ])
  })

  it("adds nothing through the sweep when Claude never answered any retry, and Reintentar asks her again", async () => {
    const id = await carrusel()
    let pedidos = 0
    servidor.use(
      http.post("https://api.anthropic.com/v1/messages", () => {
        pedidos += 1
        if (pedidos <= 3) return HttpResponse.json({ type: "error", error: { type: "api_error" } }, { status: 500 })
        return HttpResponse.json(RESPUESTA_DE_ACORTADO)
      }),
    )
    // Trigger's three attempts, all lost to an error Claude did not bill.
    for (let intento = 0; intento < 3; intento += 1) {
      await expect(armarCarrusel(doble([{ tipo: "desborda", laminas: [3] }]).deps, id)).rejects.toThrow()
    }

    await barrerGastos({ db: clienteDeServicio(), ahora: () => new Date(Date.now() + 2 * 3_600_000).toISOString() })
    expect(await gastosDelCarrusel(id)).toEqual([{ estado: "liberado", real: null, sin_cobro: true }])

    await reintentar(id, "No pude acortar las láminas.")
    const reintento = doble([{ tipo: "desborda", laminas: [3] }])
    expect(await armarCarrusel(reintento.deps, id)).toEqual({ resultado: "acortado" })

    expect(pedidos).toBe(4)
    expect(reintento.avisos.aWavEnviados).toEqual([])
    expect(await gastosDelCarrusel(id)).toEqual([{ estado: "confirmado", real: 0.006, sin_cobro: false }])
  })

  it("counts a timed-out shortening at its estimate, since Claude may have billed it, and Reintentar asks again", async () => {
    const id = await carrusel()
    let pedidos = 0
    servidor.use(
      http.post("https://api.anthropic.com/v1/messages", async () => {
        pedidos += 1
        if (pedidos === 1) await delay(2_000)
        return HttpResponse.json(RESPUESTA_DE_ACORTADO)
      }),
    )
    const primero = doble([{ tipo: "desborda", laminas: [3] }])
    primero.deps.claude = async () => new Anthropic({ apiKey: "sk-ant-clave-de-prueba", maxRetries: 0, timeout: 200 })
    await expect(armarCarrusel(primero.deps, id)).rejects.toBeInstanceOf(Anthropic.APIConnectionTimeoutError)

    expect(await gastosDelCarrusel(id)).toEqual([
      { estado: "liberado", real: null, sin_cobro: true },
      { estado: "confirmado", real: 0.2, sin_cobro: false },
    ])

    await reintentar(id, "No pude acortar las láminas.")
    const reintento = doble([{ tipo: "desborda", laminas: [3] }])
    expect(await armarCarrusel(reintento.deps, id)).toEqual({ resultado: "acortado" })
    expect(reintento.avisos.aWavEnviados).toEqual([])
  })

  it("releases the key without a charge when a pause stops the shortening before Claude answers", async () => {
    const id = await carrusel()
    servidor.use(
      http.post("https://api.anthropic.com/v1/messages", () =>
        HttpResponse.json({ type: "error", error: { type: "authentication_error" } }, { status: 401 }),
      ),
    )

    await expect(armarCarrusel(doble([{ tipo: "desborda", laminas: [3] }]).deps, id)).rejects.toThrow(PausaDeProveedor)

    expect(await gastosDelCarrusel(id)).toEqual([{ estado: "liberado", real: null, sin_cobro: true }])
  })

  it("releases the key without a charge when there is no editorial guide to shorten with", async () => {
    const id = await carrusel()
    const { rows } = await pool.query<{ version: number }>("select version from public.guias where vigente")
    await pool.query("update public.guias set vigente = false where vigente")
    try {
      await expect(armarCarrusel(doble([{ tipo: "desborda", laminas: [3] }]).deps, id)).rejects.toThrow(
        "No hay una guía editorial vigente.",
      )
    } finally {
      await pool.query("update public.guias set vigente = true where version = any($1)", [rows.map((r) => r.version)])
    }

    expect(await gastosDelCarrusel(id)).toEqual([{ estado: "liberado", real: null, sin_cobro: true }])
  })

  it("never pays Claude twice for one version when Reintentar starts a new attempt after a failed save", async () => {
    const id = await carrusel()
    const cuerpos: string[] = []
    servidor.use(
      http.post("https://api.anthropic.com/v1/messages", () => {
        cuerpos.push("pedido")
        // The same text as before: guardar_acortado refuses it after Claude was paid.
        return HttpResponse.json({
          id: "msg_prueba",
          type: "message",
          role: "assistant",
          model: "claude-opus-5-5",
          content: [
            {
              type: "text",
              text: JSON.stringify({
                laminas: [{ numero: 4, texto: "No ve cómo cambia tu voz cuando hablas de tu familia." }],
              }),
            },
          ],
          stop_reason: "end_turn",
          stop_sequence: null,
          usage: { input_tokens: 900, output_tokens: 60, cache_creation_input_tokens: 0, cache_read_input_tokens: 800 },
        })
      }),
    )
    await expect(armarCarrusel(doble([{ tipo: "desborda", laminas: [3] }]).deps, id)).rejects.toThrow()

    // The failed run lands in error_produccion and Coni presses Reintentar: a new attempt of the same version.
    const c = await pool.connect()
    try {
      await c.query("begin")
      await aplicar(c, id, comoServicio, { tipo: "falla_produccion", explicacion: "No pude guardar el acortado." })
      await aplicar(c, id, comoConi, { tipo: "reintentar", ahora: new Date().toISOString() })
      await c.query("commit")
    } catch (error) {
      await c.query("rollback")
      throw error
    } finally {
      c.release()
    }
    expect((await leerFila(id)).estado).toBe("armando_carrusel")

    expect(await armarCarrusel(doble([{ tipo: "desborda", laminas: [3] }]).deps, id)).toEqual({
      resultado: "muy_largo",
    })
    expect(cuerpos).toHaveLength(1)
    const gastos = await pool.query("select estado from public.gastos where pieza_id = $1 and paso = 'carrusel'", [id])
    expect(gastos.rows).toEqual([{ estado: "confirmado" }])
    expect(await leerFila(id)).toMatchObject({
      estado: "guion_por_aprobar",
      explicacion: "La lámina 4 quedó muy larga. Pide un cambio para acortarla.",
    })
  })

  it("keeps the files gate 2 shows when a losing render of the same version finishes after the saved one", async () => {
    const id = await carrusel()
    const compartido = almacenEnMemoria()
    const PNG_GANADOR = new Uint8Array([137, 80, 78, 71, 1])
    const PNG_PERDEDOR = new Uint8Array([137, 80, 78, 71, 2])
    function corrida(png: Uint8Array) {
      let soltar: () => void = () => {}
      const suelto = new Promise<void>((resolver) => {
        soltar = resolver
      })
      let entrar: () => void = () => {}
      const adentro = new Promise<void>((resolver) => {
        entrar = resolver
      })
      const deps: DepsArmado = {
        ...doble([]).deps,
        almacen: compartido,
        renderizar: async () => {
          entrar()
          await suelto
          return { tipo: "listo", pngs: Array.from({ length: 6 }, () => png), pdf: PDF }
        },
      }
      return { deps, soltar, adentro }
    }
    const ganadora = corrida(PNG_GANADOR)
    const perdedora = corrida(PNG_PERDEDOR)

    const primera = armarCarrusel(ganadora.deps, id)
    const segunda = armarCarrusel(perdedora.deps, id)
    await Promise.all([ganadora.adentro, perdedora.adentro])
    ganadora.soltar()
    expect(await primera).toEqual({ resultado: "armado" })
    perdedora.soltar()
    await expect(segunda).rejects.toThrow()

    const version = await leerVersionVigente(clienteDeServicio(), id)
    expect(version?.estado).toBe("listo")
    for (const clave of version?.pngClaves ?? []) {
      expect(compartido.obtener(clave)?.datos).toEqual(PNG_GANADOR)
    }
  })

  it("shortens over the month's limit, because the carousel is signed, and warns nobody about the limit", async () => {
    const id = await carrusel()
    servidor.use(
      http.post("https://api.anthropic.com/v1/messages", () =>
        HttpResponse.json({
          id: "msg_prueba",
          type: "message",
          role: "assistant",
          model: "claude-opus-5-5",
          content: [
            { type: "text", text: JSON.stringify({ laminas: [{ numero: 4, texto: "No ve cómo cambia tu voz." }] }) },
          ],
          stop_reason: "end_turn",
          stop_sequence: null,
          usage: { input_tokens: 900, output_tokens: 60, cache_creation_input_tokens: 0, cache_read_input_tokens: 800 },
        }),
      ),
    )
    const { rows } = await pool.query<{ tope: string }>("select tope_mensual_usd as tope from public.ajustes")
    await pool.query("update public.ajustes set tope_mensual_usd = 0")
    try {
      const d = doble([{ tipo: "desborda", laminas: [3] }])
      expect(await armarCarrusel(d.deps, id)).toEqual({ resultado: "acortado" })

      expect(d.avisos.avisosEnviados).toEqual([])
      expect(d.avisos.aWavEnviados).toEqual([])
      const nueva = await leerVersionVigente(clienteDeServicio(), id)
      expect(nueva).toMatchObject({ origen: "acortado", estado: "escrito" })
    } finally {
      await pool.query("update public.ajustes set tope_mensual_usd = $1", [rows[0]?.tope])
    }
  })

  it("leaves a piece that is not waiting for its slides alone", async () => {
    const id = await carrusel("carrusel_por_aprobar")
    const d = doble([])
    expect(await armarCarrusel(d.deps, id)).toEqual({ resultado: "nada_que_hacer" })
  })
})
