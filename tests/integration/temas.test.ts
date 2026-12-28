import Anthropic from "@anthropic-ai/sdk"
import { HttpResponse, http, passthrough } from "msw"
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { CALIBRACION_INICIAL } from "@/lib/dominio/parecido"
import { media, parsearVector } from "@/lib/ingesta/agrupar"
import {
  asignarATemas,
  formarTemas,
  fusionarTemas,
  guardarSubtema,
  MAXIMO_PENDIENTES_POR_CORRIDA,
  recalcularTema,
} from "@/lib/ingesta/temas"
import { almacenEnMemoria } from "@/lib/proveedores/almacen"
import { VERSION_DE_FUSIONES } from "@/lib/proveedores/anthropic"
import { servidor } from "../msw"
import { asumir, CONI, como, comoConi, comoPostgres, comoServicio, fallaCon, pool, sinLimiteFijado } from "./db"
import { reiniciarCalibracion } from "./huellas-comun"
import { URL_CLAUDE, USO } from "./procesar-comun"
import { clienteDeServicio } from "./servicio"

afterAll(() => pool.end())

const db = clienteDeServicio()

function deps(almacen = almacenEnMemoria()) {
  return {
    db,
    almacen,
    ahora: () => new Date().toISOString(),
    claude: new Anthropic({ apiKey: "sk-ant-clave-de-prueba", maxRetries: 0 }),
  }
}

/** A unit vector with the given components (the rest zero). */
function vec(componentes: Record<number, number>): number[] {
  const v = Array.from({ length: 1024 }, () => 0)
  for (const [i, x] of Object.entries(componentes)) v[Number(i)] = x
  const norma = Math.hypot(...v)
  return v.map((x) => x / norma)
}
const texto = (v: number[]) => `[${v.join(",")}]`

let autorId = ""
let materialId = ""

async function limpiarTodo() {
  autorId = ""
  materialId = ""
  await reiniciarCalibracion()
  await pool.query("delete from public.afirmaciones")
  await pool.query("delete from public.temas")
  await pool.query("delete from public.materiales where texto_pegado = 'temas-vivos'")
  await pool.query("delete from public.autores where nombre like 'Autor temas%'")
  await pool.query("delete from public.gastos where clave like 'temas:%'")
}
beforeEach(limpiarTodo)
afterEach(limpiarTodo)

async function preparar() {
  const a = await pool.query<{ id: string }>(
    "insert into public.autores (nombre, tipo) values ('Autor temas', 'persona') returning id",
  )
  autorId = a.rows[0]?.id ?? ""
  const m = await pool.query<{ id: string }>(
    `insert into public.materiales (tipo, autor_id, rol, texto_pegado, declaracion_sin_pacientes_en, subido_por)
     values ('documento', $1, 'referente', 'temas-vivos', now(), $2) returning id`,
    [autorId, CONI],
  )
  materialId = m.rows[0]?.id ?? ""
}

async function afirmacion(
  v: number[] | null,
  extra: { tema?: string | null; excluida?: boolean; texto?: string; creada?: string } = {},
): Promise<string> {
  if (!autorId) await preparar()
  const { rows } = await pool.query<{ id: string }>(
    `insert into public.afirmaciones (material_id, autor_id, tramo, ubicacion, texto, cita, tipo, evidencia, tema_id, vector, excluida, creada_en)
     values ($1, $2, 0, '{"pagina": 1}', $3, 'cita', 'consejo', 'opinion', $4, $5::extensions.vector, $6, coalesce($7::timestamptz, now())) returning id`,
    [
      materialId,
      autorId,
      extra.texto ?? "Una idea.",
      extra.tema ?? null,
      v ? texto(v) : null,
      extra.excluida ?? false,
      extra.creada ?? null,
    ],
  )
  return rows[0]?.id ?? ""
}

async function tema(nombre: string, v: number[], extra: { alias?: string[]; fusionado?: string } = {}) {
  const { rows } = await pool.query<{ id: string }>(
    `insert into public.temas (nombre, descripcion, centroide, alias, fusionado_en)
     values ($1, 'd', $2::extensions.vector, $3, $4) returning id`,
    [nombre, texto(v), extra.alias ?? [], extra.fusionado ?? null],
  )
  return rows[0]?.id ?? ""
}

/** A pillar row written as postgres, as the RPCs would; `limpiarTodo` removes it with its topic. */
const pilarDeTema = (temaId: string, slug: string, fuerza: string | null) =>
  pool.query(
    `insert into public.tema_pilares (tema_id, pilar_id, red, es_capa, fuerza, origen)
     select $1, c.id, c.red, c.es_capa, $3, 'coni' from public.categorias c where c.slug = $2`,
    [temaId, slug, fuerza],
  )

async function centroideDe(id: string): Promise<number[]> {
  const { rows } = await pool.query<{ c: string }>("select centroide::text as c from public.temas where id = $1", [id])
  return parsearVector(rows[0]?.c ?? "")
}

async function temaDe(id: string): Promise<string | null> {
  const { rows } = await pool.query<{ t: string | null }>(
    "select tema_id as t from public.afirmaciones where id = $1",
    [id],
  )
  return rows[0]?.t ?? null
}

interface Pedido {
  messages: { content: string }[]
}

/** Claude answers by the kind of prompt: names for `nombrarTemas`, verdicts for `confirmarFusiones`. */
function simularClaude(
  opciones: {
    nombre?: (i: number) => string
    veredicto?: "mismo" | "parte_de" | "distintos"
    veredictoDe?: (a: string, b: string) => "mismo" | "parte_de" | "distintos"
    seguro?: boolean
    general?: "a" | "b" | null
    pilar?: string
    linkedin?: string | null
    instagram?: string | null
    capas?: string[]
  } = {},
) {
  const llamadas = { nombres: 0, fusiones: 0, pilaresOfrecidos: [] as string[], textos: [] as string[][] }
  servidor.use(
    http.post<never, Pedido>(URL_CLAUDE, async ({ request }) => {
      const cuerpo = await request.json()
      const usuario = cuerpo.messages[0]?.content ?? ""
      const datos = JSON.parse(usuario.split("<fuente>\n")[1]?.split("\n</fuente>")[0] ?? "{}")
      let salida: unknown
      if (Array.isArray(datos.grupos)) {
        llamadas.nombres += 1
        llamadas.pilaresOfrecidos = datos.pilares as string[]
        salida = {
          temas: (datos.grupos as { id: string }[]).map((g, i) => ({
            id: g.id,
            nombre: opciones.nombre ? opciones.nombre(i) : `Tema ${i}`,
            descripcion: "Descripción.",
            pilar: opciones.pilar ?? "ia-salud-mental",
            linkedin: opciones.linkedin ?? null,
            instagram: opciones.instagram ?? null,
            capas: opciones.capas ?? [],
          })),
        }
      } else {
        llamadas.fusiones += 1
        const pares = datos.pares as { a: { id: string; textos: string[] }; b: { id: string; textos: string[] } }[]
        for (const p of pares) llamadas.textos.push(p.a.textos, p.b.textos)
        salida = {
          pares: pares.map((p) => ({
            a: p.a.id,
            b: p.b.id,
            veredicto: opciones.veredictoDe?.(p.a.id, p.b.id) ?? opciones.veredicto ?? "mismo",
            general: opciones.general === "a" ? p.a.id : opciones.general === "b" ? p.b.id : null,
            seguro: opciones.seguro ?? true,
            razon: "Razón de prueba.",
          })),
        }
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

describe("asignarATemas", () => {
  it("ends on the true mean when two materials are assigned at the same time (8a-1)", async () => {
    const [a, b, c] = [vec({ 0: 1 }), vec({ 0: 1, 1: 0.2 }), vec({ 0: 1, 2: 0.2 })]
    const id = await tema("Deseo", a)
    await afirmacion(a, { tema: id })
    const [uno, dos] = [await afirmacion(b), await afirmacion(c)]
    await Promise.all([
      asignarATemas(deps(), [uno], CALIBRACION_INICIAL),
      asignarATemas(deps(), [dos], CALIBRACION_INICIAL),
    ])
    const { rows } = await pool.query<{ centroide: string }>("select centroide::text from public.temas where id = $1", [
      id,
    ])
    const centroide = parsearVector(rows[0]?.centroide ?? "")
    media([a, b, c]).forEach((x, i) => {
      expect(centroide[i]).toBeCloseTo(x, 5)
    })
  })

  describe("when it breaks halfway", () => {
    /** The search of a topic fails from its second call on; `recalcular_tema` too when asked. */
    function romper(tambienElRecalculo = false) {
      let buscados = 0
      const roto = () => HttpResponse.json({ message: "se cayó" }, { status: 400 })
      servidor.use(
        http.post("*/rest/v1/rpc/tema_mas_cercano", () => (++buscados > 1 ? roto() : passthrough())),
        ...(tambienElRecalculo ? [http.post("*/rest/v1/rpc/recalcular_tema", roto)] : []),
      )
    }

    async function dosIdeas() {
      const a = vec({ 0: 1 })
      // The stored mean is off, as after two materials that ended together.
      const id = await tema("Deseo", vec({ 0: 1, 1: 0.3 }))
      await afirmacion(a, { tema: id })
      return { id, a, nuevas: [await afirmacion(a), await afirmacion(a)] }
    }

    it("still leaves the topics it touched on their true mean, and fails with the first error", async () => {
      const { id, a, nuevas } = await dosIdeas()
      romper()

      await expect(asignarATemas(deps(), nuevas, CALIBRACION_INICIAL)).rejects.toThrow(/tema más cercano: se cayó/)

      const centroide = await centroideDe(id)
      expect(centroide[0]).toBeCloseTo(a[0] ?? 0, 5)
      expect(centroide[1]).toBeCloseTo(0, 5)
    })

    it("does not hide the first error when recalculating fails too", async () => {
      const { nuevas } = await dosIdeas()
      romper(true)
      const registro = vi.spyOn(console, "error").mockImplementation(() => {})

      await expect(asignarATemas(deps(), nuevas, CALIBRACION_INICIAL)).rejects.toThrow(/tema más cercano: se cayó/)

      expect(registro).toHaveBeenCalledOnce()
      registro.mockRestore()
    })
  })

  it("puts a claim in the nearest topic and moves the centroid by (m*n + v)/(n+1), without normalizing", async () => {
    const t = await tema("Deseo", vec({ 0: 1 }))
    await afirmacion(vec({ 0: 1 }), { tema: t })
    const nueva = vec({ 0: 0.9, 1: 0.4359 })
    const id = await afirmacion(nueva)
    const resultado = await asignarATemas(deps(), [id], CALIBRACION_INICIAL)
    expect(await temaDe(id)).toBe(t)
    expect(resultado).toEqual({ asignadas: 1, pendientes: 0 })
    const esperado = media([vec({ 0: 1 }), nueva])
    const c = await centroideDe(t)
    expect(c[0]).toBeCloseTo(esperado[0] ?? 0, 4)
    expect(c[1]).toBeCloseTo(esperado[1] ?? 0, 4)
    expect(Math.hypot(...c)).toBeLessThan(0.99)
  })

  it("leaves a claim that is close to the topic's direction but not to its members on average pending", async () => {
    // The topic stands for e0 and e1 (cosine 0 between them): its mean is (0.5, 0.5). The claim e0 is 0.707 from
    // that direction but only 0.5 from the members on average.
    const t = await tema("Mezclado", vec({ 0: 1 }))
    await pool.query("update public.temas set centroide = $2::extensions.vector where id = $1", [
      t,
      texto(vec({ 0: 1 }).map((x, i) => (i === 0 ? 0.5 : i === 1 ? 0.5 : x))),
    ])
    const id = await afirmacion(vec({ 0: 1 }))
    await asignarATemas(deps(), [id], CALIBRACION_INICIAL)
    expect(await temaDe(id)).toBeNull()
  })

  it("leaves a claim below the threshold pending", async () => {
    const t = await tema("Deseo", vec({ 0: 1 }))
    const id = await afirmacion(vec({ 5: 1 }))
    const resultado = await asignarATemas(deps(), [id], CALIBRACION_INICIAL)
    expect(await temaDe(id)).toBeNull()
    expect(resultado).toEqual({ asignadas: 0, pendientes: 1 })
    expect((await centroideDe(t))[0]).toBeCloseTo(1)
  })

  it("measures against the calibration it is given and stamps the centroid with its model", async () => {
    const t = await tema("Deseo", vec({ 0: 1 }))
    await afirmacion(vec({ 0: 1 }), { tema: t })
    const id = await afirmacion(vec({ 0: 0.9, 1: 0.4359 }))
    expect(await asignarATemas(deps(), [id], { ...CALIBRACION_INICIAL, tema: 0.95 })).toEqual({
      asignadas: 0,
      pendientes: 1,
    })
    expect(await asignarATemas(deps(), [id], CALIBRACION_INICIAL)).toEqual({ asignadas: 1, pendientes: 0 })
    const { rows } = await pool.query("select modelo_centroide from public.temas where id = $1", [t])
    expect(rows).toEqual([{ modelo_centroide: "voyage-3.5" }])
  })

  it("is refused when its calibration is no longer the vigente one (a switch happened mid-run)", async () => {
    const t = await tema("Deseo", vec({ 0: 1 }))
    await afirmacion(vec({ 0: 1 }), { tema: t })
    const id = await afirmacion(vec({ 0: 1 }))
    await expect(asignarATemas(deps(), [id], { ...CALIBRACION_INICIAL, modelo: "voyage-4" })).rejects.toThrow(
      /modelo_de_huellas_cambio/,
    )
  })

  it("skips claims without a vector, already in a topic, or excluded", async () => {
    const t = await tema("Deseo", vec({ 0: 1 }))
    const otro = await tema("Otro", vec({ 7: 1 }))
    const sinVector = await afirmacion(null)
    const yaTiene = await afirmacion(vec({ 0: 1 }), { tema: otro })
    const excluida = await afirmacion(vec({ 0: 1 }), { excluida: true })
    await asignarATemas(deps(), [sinVector, yaTiene, excluida], CALIBRACION_INICIAL)
    expect(await temaDe(sinVector)).toBeNull()
    expect(await temaDe(yaTiene)).toBe(otro)
    expect(await temaDe(excluida)).toBeNull()
    expect((await centroideDe(t))[0]).toBeCloseTo(1)
  })

  it("never joins a topic that was merged into another", async () => {
    const vivo = await tema("Vivo", vec({ 3: 1 }))
    await tema("Absorbido", vec({ 0: 1 }), { fusionado: vivo })
    const id = await afirmacion(vec({ 0: 1 }))
    await asignarATemas(deps(), [id], CALIBRACION_INICIAL)
    expect(await temaDe(id)).toBeNull()
  })
})

describe("formarTemas", () => {
  it("groups with the calibration's grupo threshold", async () => {
    for (const v of [vec({ 0: 1 }), vec({ 0: 1, 1: 0.3 }), vec({ 0: 1, 1: -0.3 })]) await afirmacion(v)
    const estricta = await formarTemas(deps(), { ...CALIBRACION_INICIAL, grupo: 0.99 })
    expect(estricta.creados).toBe(0)
  })

  async function dosGrupos() {
    const a = [
      await afirmacion(vec({ 0: 1 })),
      await afirmacion(vec({ 0: 1, 1: 0.1 })),
      await afirmacion(vec({ 0: 1, 2: 0.1 })),
      await afirmacion(vec({ 0: 1, 3: 0.1 })),
    ]
    const b = [
      await afirmacion(vec({ 10: 1 })),
      await afirmacion(vec({ 10: 1, 11: 0.1 })),
      await afirmacion(vec({ 10: 1, 12: 0.1 })),
    ]
    const chico = [await afirmacion(vec({ 20: 1 })), await afirmacion(vec({ 20: 1, 21: 0.1 }))]
    return { a, b, chico }
  }

  it("creates a named topic per group of 3 or more, assigns its claims and leaves smaller groups pending", async () => {
    const { a, b, chico } = await dosGrupos()
    const llamadas = simularClaude({ nombre: (i) => `Tema nuevo ${i}` })
    const resultado = await formarTemas(deps(), CALIBRACION_INICIAL)
    expect(llamadas.nombres).toBe(1)
    expect(resultado).toMatchObject({ tope: false, creados: 2, pendientes: 2 })
    const { rows } = await pool.query<{ id: string; categoria: string | null }>(
      "select t.id, c.slug as categoria from public.temas t left join public.categorias c on c.id = t.categoria_id order by t.nombre",
    )
    expect(rows).toHaveLength(2)
    expect(rows.every((r) => r.categoria === "ia-salud-mental")).toBe(true)
    const temasA = new Set(await Promise.all(a.map(temaDe)))
    const temasB = new Set(await Promise.all(b.map(temaDe)))
    expect(temasA.size).toBe(1)
    expect(temasB.size).toBe(1)
    expect([...temasA][0]).not.toBe([...temasB][0])
    expect(await Promise.all(chico.map(temaDe))).toEqual([null, null])
  })

  it("offers only the active categories and never stores a retired pillar Claude answers with", async () => {
    await dosGrupos()
    const llamadas = simularClaude({ pilar: "deseo" })
    await formarTemas(deps(), CALIBRACION_INICIAL)
    expect(llamadas.pilaresOfrecidos).toContain("ia-salud-mental")
    expect(llamadas.pilaresOfrecidos).toContain("general")
    expect(llamadas.pilaresOfrecidos).not.toContain("deseo")
    const { rows } = await pool.query<{ categoria_id: string | null }>("select categoria_id from public.temas")
    expect(rows).toHaveLength(2)
    expect(rows.every((r) => r.categoria_id === null)).toBe(true)
  })

  it("gives the topic the plain mean of its group, not normalized", async () => {
    const { b } = await dosGrupos()
    simularClaude()
    await formarTemas(deps(), CALIBRACION_INICIAL)
    const c = await centroideDe((await temaDe(b[0] ?? "")) ?? "")
    const esperado = media([vec({ 10: 1 }), vec({ 10: 1, 11: 0.1 }), vec({ 10: 1, 12: 0.1 })])
    expect(c[10]).toBeCloseTo(esperado[10] ?? 0, 4)
    expect(c[11]).toBeCloseTo(esperado[11] ?? 0, 4)
    expect(Math.hypot(...c)).toBeLessThan(0.9999)
  })

  it("pays through the cap: provider anthropic, paso temas, key temas:formar:<uuid>, confirmed", async () => {
    await dosGrupos()
    simularClaude()
    await formarTemas(deps(), CALIBRACION_INICIAL)
    const { rows } = await pool.query<{ proveedor: string; paso: string; clave: string; estado: string }>(
      "select proveedor, paso, clave, estado from public.gastos where clave like 'temas:%'",
    )
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ proveedor: "anthropic", paso: "temas", estado: "confirmado" })
    expect(rows[0]?.clave).toMatch(/^temas:formar:[0-9a-f-]{36}$/)
  })

  it("makes no call and creates nothing when no group reaches the minimum", async () => {
    await afirmacion(vec({ 0: 1 }))
    await afirmacion(vec({ 0: 1, 1: 0.1 }))
    const llamadas = simularClaude()
    const resultado = await formarTemas(deps(), CALIBRACION_INICIAL)
    expect(llamadas.nombres).toBe(0)
    expect(resultado).toMatchObject({ tope: false, creados: 0, pendientes: 2 })
  })

  it("never forms topics from excluded claims, claims without a vector or claims already in a topic", async () => {
    const t = await tema("Ya existe", vec({ 30: 1 }))
    await afirmacion(vec({ 0: 1 }), { excluida: true })
    await afirmacion(vec({ 0: 1, 1: 0.1 }), { excluida: true })
    await afirmacion(vec({ 0: 1, 2: 0.1 }), { excluida: true })
    await afirmacion(null)
    await afirmacion(vec({ 0: 1 }), { tema: t })
    const llamadas = simularClaude()
    const resultado = await formarTemas(deps(), CALIBRACION_INICIAL)
    expect(llamadas.nombres).toBe(0)
    expect(resultado.creados).toBe(0)
  })

  it("joins the existing active topic when the name is the same, normalized, instead of duplicating it", async () => {
    const existente = await tema("Deseo Espontáneo", vec({ 40: 1 }))
    const { a } = await dosGrupos()
    simularClaude({ nombre: (i) => (i === 0 ? "  deseo espontaneo " : "Otro tema") })
    const resultado = await formarTemas(deps(), CALIBRACION_INICIAL)
    const { rows } = await pool.query("select id from public.temas")
    expect(rows).toHaveLength(2)
    expect(resultado).toMatchObject({ creados: 1, unidos: 1 })
    const destinos = new Set(await Promise.all(a.map(temaDe)))
    const grupos = await Promise.all(a.map(temaDe))
    // Whichever group got the first name joined the existing topic; the centroid was recomputed from its claims.
    expect(destinos.size).toBeLessThanOrEqual(1)
    expect(grupos.every((g) => g !== null)).toBe(true)
    const c = await centroideDe(existente)
    // Recomputed as the plain mean of the group's claims: nearly 1 long, never exactly.
    expect(Math.hypot(...c)).toBeGreaterThan(0.9)
    expect(Math.hypot(...c)).toBeLessThan(0.9999)
  })

  it("follows a merged-away name to the topic that absorbed it", async () => {
    const vivo = await tema("Vivo", vec({ 40: 1 }))
    await tema("Nombre viejo", vec({ 41: 1 }), { fusionado: vivo, alias: [] })
    await dosGrupos()
    simularClaude({ nombre: (i) => (i === 0 ? "Nombre viejo" : "Otro tema") })
    await formarTemas(deps(), CALIBRACION_INICIAL)
    const { rows } = await pool.query<{ n: number }>(
      "select count(*)::int as n from public.afirmaciones where tema_id = $1",
      [vivo],
    )
    expect(rows[0]?.n).toBeGreaterThanOrEqual(3)
  })

  it("reads the newest pending claims first, so old singletons do not starve a new group", async () => {
    await afirmacion(vec({ 0: 1 }))
    await pool.query(
      `insert into public.afirmaciones (material_id, autor_id, tramo, ubicacion, texto, cita, tipo, evidencia, vector, creada_en)
       select $1, $2, 0, '{"pagina": 1}', 'Vieja ' || n, 'cita', 'consejo', 'opinion',
         (select ('[' || string_agg(case when g = n then '1' else '0' end, ',') || ']')::extensions.vector
            from generate_series(1, 1024) g),
         now() - interval '30 days' - n * interval '1 minute'
       from generate_series(100, $3::int + 99) n`,
      [materialId, autorId, MAXIMO_PENDIENTES_POR_CORRIDA],
    )
    await afirmacion(vec({ 0: 1, 1: 0.1 }))
    await afirmacion(vec({ 0: 1, 2: 0.1 }))
    simularClaude({ nombre: () => "Grupo nuevo" })
    const resultado = await formarTemas(deps(), CALIBRACION_INICIAL)
    expect(resultado.creados).toBe(1)
  })

  it("takes at most the maximum of pending claims per run", async () => {
    expect(MAXIMO_PENDIENTES_POR_CORRIDA).toBe(500)
  })

  it("stops without throwing when the monthly cap is reached, and leaves the claims pending", async () => {
    await dosGrupos()
    simularClaude()
    const resultado = await conTopeChico(() => formarTemas(deps(), CALIBRACION_INICIAL))
    expect(resultado.tope).toBe(true)
    const { rows } = await pool.query("select id from public.temas")
    expect(rows).toHaveLength(0)
    const { rows: libres } = await pool.query("select id from public.afirmaciones where tema_id is null")
    expect(libres).toHaveLength(9)
  })

  it("gives each new topic the main pillar per network and the layer Claude named, as automatico, and keeps categoria_id", async () => {
    await dosGrupos()
    simularClaude({ linkedin: "bienestar-e-impacto", instagram: "game-over-impostora", capas: ["capa-tdah"] })
    await formarTemas(deps(), CALIBRACION_INICIAL)
    const { rows } = await pool.query<{ tema: string; slug: string; fuerza: string | null; origen: string }>(
      `select t.nombre as tema, c.slug, p.fuerza, p.origen
         from public.tema_pilares p join public.temas t on t.id = p.tema_id join public.categorias c on c.id = p.pilar_id
        order by t.nombre, c.slug`,
    )
    expect(rows.filter((r) => r.tema === "Tema 0")).toEqual([
      { tema: "Tema 0", slug: "bienestar-e-impacto", fuerza: "alta", origen: "automatico" },
      { tema: "Tema 0", slug: "capa-tdah", fuerza: null, origen: "automatico" },
      { tema: "Tema 0", slug: "game-over-impostora", fuerza: "alta", origen: "automatico" },
    ])
    const categorias = await pool.query<{ slug: string | null }>(
      "select c.slug from public.temas t left join public.categorias c on c.id = t.categoria_id",
    )
    expect(categorias.rows.every((r) => r.slug === "ia-salud-mental")).toBe(true)
  })

  it("writes no pillar row when Claude names none", async () => {
    await dosGrupos()
    simularClaude()
    await formarTemas(deps(), CALIBRACION_INICIAL)
    const { rows } = await pool.query("select 1 from public.tema_pilares")
    expect(rows).toEqual([])
  })

  it("assigns the claims before the pillars, so a failed pillar write leaves the topic whole", async () => {
    await dosGrupos()
    simularClaude({ linkedin: "bienestar-e-impacto" })
    await pool.query(
      `create function public.prueba_falla_pilares() returns trigger language plpgsql as $$
       begin raise exception 'falla de prueba'; end $$`,
    )
    await pool.query(
      "create trigger prueba_falla_pilares before insert on public.tema_pilares for each row execute function public.prueba_falla_pilares()",
    )
    try {
      await expect(formarTemas(deps(), CALIBRACION_INICIAL)).rejects.toThrow(/No pude guardar los pilares del tema/)
    } finally {
      await pool.query("drop trigger prueba_falla_pilares on public.tema_pilares")
      await pool.query("drop function public.prueba_falla_pilares()")
    }
    const { rows } = await pool.query<{ n: number }>(
      "select (select count(*)::int from public.afirmaciones a where a.tema_id = t.id) as n from public.temas t",
    )
    expect(rows).toHaveLength(1)
    expect(rows[0]?.n).toBeGreaterThanOrEqual(3)
  })

  it("drops a slug that is unknown, of the other network or not a layer, and still forms the topic", async () => {
    await dosGrupos()
    simularClaude({
      linkedin: "game-over-impostora",
      instagram: "no-existe",
      capas: ["diagnostico-doble", "capa-tdah"],
    })
    const resultado = await formarTemas(deps(), CALIBRACION_INICIAL)
    expect(resultado).toMatchObject({ tope: false, creados: 2 })
    const { rows } = await pool.query<{ slug: string; fuerza: string | null }>(
      `select c.slug, p.fuerza from public.tema_pilares p join public.categorias c on c.id = p.pilar_id order by c.slug`,
    )
    expect(rows).toEqual([
      { slug: "capa-tdah", fuerza: null },
      { slug: "capa-tdah", fuerza: null },
    ])
  })
})

describe("fusionarTemas", () => {
  it("looks for pairs with the calibration's fusion threshold", async () => {
    await tema("Deseo", vec({ 0: 1 }))
    await tema("Ganas", vec({ 0: 1, 1: 0.2 }))
    expect(await fusionarTemas(deps(), { ...CALIBRACION_INICIAL, fusion: 0.999 })).toEqual({
      tope: false,
      fusionados: 0,
      propuestas: 0,
      subtemas: 0,
      rechazados: 0,
    })
  })

  async function dosParecidos() {
    const grande = await tema("Deseo bajo", vec({ 0: 1 }))
    const chico = await tema("Poco deseo", vec({ 0: 1, 1: 0.2 }))
    const g = [await afirmacion(vec({ 0: 1 }), { tema: grande }), await afirmacion(vec({ 0: 1 }), { tema: grande })]
    const c = [await afirmacion(vec({ 0: 1, 1: 0.2 }), { tema: chico })]
    return { grande, chico, g, c }
  }

  it("merges a confirmed pair into the topic with more claims, as alias, with the centroid recomputed", async () => {
    const { grande, chico, g, c } = await dosParecidos()
    const llamadas = simularClaude()
    const resultado = await fusionarTemas(deps(), CALIBRACION_INICIAL)
    expect(llamadas.fusiones).toBe(1)
    expect(resultado).toMatchObject({ tope: false, fusionados: 1 })
    expect(await Promise.all([...g, ...c].map(temaDe))).toEqual([grande, grande, grande])
    const { rows } = await pool.query<{ id: string; alias: string[]; fusionado_en: string | null }>(
      "select id, alias, fusionado_en from public.temas",
    )
    const ganador = rows.find((r) => r.id === grande)
    const absorbido = rows.find((r) => r.id === chico)
    expect(ganador?.alias).toContain("Poco deseo")
    expect(ganador?.fusionado_en).toBeNull()
    expect(absorbido?.fusionado_en).toBe(grande)
    const esperado = media([vec({ 0: 1 }), vec({ 0: 1 }), vec({ 0: 1, 1: 0.2 })])
    const centro = await centroideDe(grande)
    expect(centro[0]).toBeCloseTo(esperado[0] ?? 0, 3)
    expect(centro[1]).toBeCloseTo(esperado[1] ?? 0, 3)
  })

  it("keeps the older topic when both have the same number of claims", async () => {
    const viejo = await tema("Viejo", vec({ 0: 1 }))
    const nuevo = await tema("Nuevo", vec({ 0: 1, 1: 0.1 }))
    await afirmacion(vec({ 0: 1 }), { tema: viejo })
    await afirmacion(vec({ 0: 1 }), { tema: nuevo })
    simularClaude()
    await fusionarTemas(deps(), CALIBRACION_INICIAL)
    const { rows } = await pool.query<{ id: string; fusionado_en: string | null }>(
      "select id, fusionado_en from public.temas",
    )
    expect(rows.find((r) => r.id === nuevo)?.fusionado_en).toBe(viejo)
  })

  it("does nothing when Claude says they are not the same topic", async () => {
    const { grande, chico } = await dosParecidos()
    simularClaude({ veredicto: "distintos" })
    const resultado = await fusionarTemas(deps(), CALIBRACION_INICIAL)
    expect(resultado.fusionados).toBe(0)
    const { rows } = await pool.query("select id from public.temas where fusionado_en is null")
    expect(rows.map((r) => r.id).sort()).toEqual([grande, chico].sort())
  })

  it("remembers a rejected pair and does not ask about it again, while a new pair is still asked", async () => {
    const { grande, chico } = await dosParecidos()
    const llamadas = simularClaude({ veredicto: "distintos" })
    await fusionarTemas(deps(), CALIBRACION_INICIAL)
    expect(llamadas.fusiones).toBe(1)
    const { rows } = await pool.query<{ tema_a: string; tema_b: string }>(
      "select tema_a, tema_b from public.temas_fusion_rechazada",
    )
    expect(rows).toEqual([{ tema_a: [grande, chico].sort()[0], tema_b: [grande, chico].sort()[1] }])

    await fusionarTemas(deps(), CALIBRACION_INICIAL)
    expect(llamadas.fusiones).toBe(1)

    const tercero = await tema("Otro deseo", vec({ 0: 1, 2: 0.2 }))
    await fusionarTemas(deps(), CALIBRACION_INICIAL)
    expect(llamadas.fusiones).toBe(2)
    const { rows: guardados } = await pool.query("select 1 from public.temas_fusion_rechazada")
    expect(guardados).toHaveLength(3)
    expect(tercero).toBeTruthy()
  })

  it("does not store the pairs Claude confirmed", async () => {
    await dosParecidos()
    simularClaude()
    await fusionarTemas(deps(), CALIBRACION_INICIAL)
    const { rows } = await pool.query("select 1 from public.temas_fusion_rechazada")
    expect(rows).toHaveLength(0)
  })

  it("applies a clear merge on its own and logs Claude's verdict, reason, similarity, model and prompt", async () => {
    const { grande, chico } = await dosParecidos()
    simularClaude()
    expect(await fusionarTemas(deps(), CALIBRACION_INICIAL)).toEqual({
      tope: false,
      fusionados: 1,
      propuestas: 0,
      subtemas: 0,
      rechazados: 0,
    })
    const { rows } = await pool.query(
      "select ganador_id, perdedor_id, estado, seguro, razon, parecido::float as parecido, modelo, version_prompt from public.fusiones",
    )
    expect(rows).toEqual([
      expect.objectContaining({
        ganador_id: grande,
        perdedor_id: chico,
        estado: "aplicada",
        seguro: true,
        razon: "Razón de prueba.",
        modelo: "voyage-3.5",
        version_prompt: VERSION_DE_FUSIONES,
      }),
    ])
    expect(rows[0]?.parecido).toBeGreaterThan(0.8)
  })

  it("leaves a merge Claude is not sure of as a proposal, merges nothing and keeps its topics out of the run", async () => {
    const { grande, chico } = await dosParecidos()
    simularClaude({ seguro: false })
    expect(await fusionarTemas(deps(), CALIBRACION_INICIAL)).toMatchObject({ fusionados: 0, propuestas: 1 })
    const { rows } = await pool.query("select estado, delicada, motivo_delicada from public.fusiones")
    expect(rows).toEqual([
      { estado: "propuesta", delicada: true, motivo_delicada: "Claude no está seguro de que sean el mismo tema." },
    ])
    const activos = await pool.query("select id from public.temas where fusionado_en is null order by id")
    expect(activos.rows.map((r) => r.id).sort()).toEqual([grande, chico].sort())
  })

  it("leaves a merge of topics with different main pillars in a network as a proposal that names the network", async () => {
    const { grande, chico } = await dosParecidos()
    await pilarDeTema(grande, "diagnostico-doble", "alta")
    await pilarDeTema(chico, "bienestar-e-impacto", "alta")
    simularClaude()
    await fusionarTemas(deps(), CALIBRACION_INICIAL)
    const { rows } = await pool.query("select estado, motivo_delicada from public.fusiones")
    expect(rows).toEqual([{ estado: "propuesta", motivo_delicada: "Tienen distinto pilar principal en LinkedIn." }])
  })

  it("merges topics that share their main pillar", async () => {
    const { grande, chico } = await dosParecidos()
    await pilarDeTema(grande, "diagnostico-doble", "alta")
    await pilarDeTema(chico, "diagnostico-doble", "alta")
    simularClaude()
    expect((await fusionarTemas(deps(), CALIBRACION_INICIAL)).fusionados).toBe(1)
  })

  it("stores parte_de as a subtopic under the topic Claude calls broader, without merging", async () => {
    const { grande, chico } = await dosParecidos()
    simularClaude({ veredicto: "parte_de", general: "b" })
    expect(await fusionarTemas(deps(), CALIBRACION_INICIAL)).toMatchObject({ fusionados: 0, subtemas: 1 })
    const { rows } = await pool.query<{ tema_id: string; padre_id: string; origen: string }>(
      "select tema_id, padre_id, origen from public.temas_subtemas",
    )
    expect(rows).toHaveLength(1)
    expect([rows[0]?.tema_id, rows[0]?.padre_id].sort()).toEqual([grande, chico].sort())
    expect(rows[0]?.origen).toBe("claude")
  })

  it("treats a subtopic stored the other way round as already stored, without failing or storing it twice", async () => {
    const { grande, chico } = await dosParecidos()
    await pool.query("insert into public.temas_subtemas (tema_id, padre_id, origen) values ($1, $2, 'coni')", [
      grande,
      chico,
    ])
    const veredicto = {
      a: grande,
      b: chico,
      veredicto: "parte_de",
      general: grande,
      seguro: true,
      razon: "Razón.",
    } as const
    await guardarSubtema(clienteDeServicio(), veredicto, grande, chico)
    const { rows } = await pool.query("select tema_id, padre_id, origen from public.temas_subtemas")
    expect(rows).toEqual([{ tema_id: grande, padre_id: chico, origen: "coni" }])
  })

  it("remembers a rejection with its reason, counts and model, and asks again after 30 % growth", async () => {
    const { grande, chico } = await dosParecidos()
    const llamadas = simularClaude({ veredicto: "distintos" })
    expect((await fusionarTemas(deps(), CALIBRACION_INICIAL)).rechazados).toBe(1)
    const { rows } = await pool.query(
      "select origen, razon, afirmaciones_a + afirmaciones_b as total, modelo from public.temas_fusion_rechazada",
    )
    expect(rows).toEqual([{ origen: "claude", razon: "Razón de prueba.", total: 3, modelo: "voyage-3.5" }])
    await fusionarTemas(deps(), CALIBRACION_INICIAL)
    expect(llamadas.fusiones).toBe(1)
    await afirmacion(vec({ 0: 1 }), { tema: grande })
    await afirmacion(vec({ 0: 1, 1: 0.2 }), { tema: chico })
    await fusionarTemas(deps(), CALIBRACION_INICIAL)
    expect(llamadas.fusiones).toBe(2)
  })

  it("asks with at most five claims per topic", async () => {
    const { grande } = await dosParecidos()
    for (let i = 0; i < 5; i++) await afirmacion(vec({ 0: 1 }), { tema: grande })
    const llamadas = simularClaude({ veredicto: "distintos" })
    await fusionarTemas(deps(), CALIBRACION_INICIAL)
    expect(Math.max(...llamadas.textos.map((t) => t.length))).toBe(5)
  })

  it("pays for the verdicts without leaving a result file in the store", async () => {
    await dosParecidos()
    simularClaude({ veredicto: "distintos" })
    const almacen = almacenEnMemoria()
    await fusionarTemas(deps(almacen), CALIBRACION_INICIAL)
    expect(almacen.claves()).toEqual([])
    const { rows } = await pool.query(
      "select 1 from public.gastos where clave like 'temas:fusionar:%' and estado = 'confirmado'",
    )
    expect(rows).toHaveLength(1)
  })

  it("makes no call when no pair reaches the threshold", async () => {
    await tema("Uno", vec({ 0: 1 }))
    await tema("Dos", vec({ 9: 1 }))
    const llamadas = simularClaude()
    const resultado = await fusionarTemas(deps(), CALIBRACION_INICIAL)
    expect(llamadas.fusiones).toBe(0)
    expect(resultado).toMatchObject({ tope: false, fusionados: 0 })
  })

  it("follows a chain: a topic absorbed by one pair is not merged again as itself", async () => {
    const a = await tema("A", vec({ 0: 1 }))
    const b = await tema("B", vec({ 0: 1, 1: 0.1 }))
    const c = await tema("C", vec({ 0: 1, 1: 0.2 }))
    await afirmacion(vec({ 0: 1 }), { tema: a })
    await afirmacion(vec({ 0: 1 }), { tema: a })
    await afirmacion(vec({ 0: 1 }), { tema: a })
    await afirmacion(vec({ 0: 1 }), { tema: b })
    await afirmacion(vec({ 0: 1 }), { tema: c })
    simularClaude()
    await fusionarTemas(deps(), CALIBRACION_INICIAL)
    const { rows } = await pool.query<{ id: string; fusionado_en: string | null }>(
      "select id, fusionado_en from public.temas",
    )
    expect(rows.find((r) => r.id === a)?.fusionado_en).toBeNull()
    expect(rows.find((r) => r.id === b)?.fusionado_en).toBe(a)
    expect(rows.find((r) => r.id === c)?.fusionado_en).toBe(a)
    const { rows: n } = await pool.query<{ n: number }>(
      "select count(*)::int as n from public.afirmaciones where tema_id = $1",
      [a],
    )
    expect(n[0]?.n).toBe(5)
  })

  it("skips a pair whose topic was absorbed earlier the same night, and never overwrites Coni's rejection of the resolved pair", async () => {
    const a = await tema("A", vec({ 0: 1 }))
    const b = await tema("B", vec({ 0: 1, 1: 0.05 }))
    const c = await tema("C", vec({ 0: 1, 1: 0.3 }))
    for (const t of [a, a, a]) await afirmacion(vec({ 0: 1 }), { tema: t })
    await afirmacion(vec({ 0: 1 }), { tema: b })
    await afirmacion(vec({ 0: 1 }), { tema: c })
    const [x, y] = [a, c].sort()
    await pool.query(
      "insert into public.temas_fusion_rechazada (tema_a, tema_b, origen, razon) values ($1, $2, 'coni', 'Decisión de Coni.')",
      [x, y],
    )
    simularClaude({ veredictoDe: (p, q) => ([p, q].includes(a) && [p, q].includes(b) ? "mismo" : "distintos") })
    const resultado = await fusionarTemas(deps(), CALIBRACION_INICIAL)
    expect(resultado).toMatchObject({ fusionados: 1, propuestas: 0, subtemas: 0, rechazados: 0 })
    const { rows } = await pool.query("select tema_a, tema_b, origen, razon from public.temas_fusion_rechazada")
    expect(rows).toEqual([{ tema_a: x, tema_b: y, origen: "coni", razon: "Decisión de Coni." }])
  })

  it("stores each rejection as soon as Claude gives it, so a failure later in the run does not lose it", async () => {
    const p = await tema("P", vec({ 0: 1 }))
    const q = await tema("Q", vec({ 0: 1, 1: 0.05 }))
    const a = await tema("A", vec({ 5: 1 }))
    const b = await tema("B", vec({ 5: 1, 6: 0.3 }))
    for (const t of [p, q, a, b]) await afirmacion(vec({ 0: 1 }), { tema: t })
    simularClaude({ veredictoDe: (m, n) => ([m, n].includes(p) ? "distintos" : "mismo") })
    const sinFusionar = new Proxy(db, {
      get: (objetivo, propiedad) =>
        propiedad === "rpc"
          ? (nombre: string, ...resto: unknown[]) =>
              nombre === "fusionar_par_de_temas"
                ? Promise.resolve({ data: null, error: { message: "falla de prueba" } })
                : Reflect.apply(objetivo.rpc, objetivo, [nombre, ...resto])
          : Reflect.get(objetivo, propiedad),
    })
    await expect(fusionarTemas({ ...deps(), db: sinFusionar }, CALIBRACION_INICIAL)).rejects.toThrow(
      "No pude fusionar los temas",
    )
    const { rows } = await pool.query("select tema_a, tema_b from public.temas_fusion_rechazada")
    expect(rows).toEqual([{ tema_a: [p, q].sort()[0], tema_b: [p, q].sort()[1] }])
  })

  it("pays through the cap with paso temas and stops without throwing at the cap", async () => {
    await dosParecidos()
    simularClaude()
    const resultado = await conTopeChico(() => fusionarTemas(deps(), CALIBRACION_INICIAL))
    expect(resultado.tope).toBe(true)
    const { rows } = await pool.query("select id from public.temas where fusionado_en is not null")
    expect(rows).toHaveLength(0)
    simularClaude()
    await fusionarTemas(deps(), CALIBRACION_INICIAL)
    const { rows: gastos } = await pool.query<{ paso: string; clave: string }>(
      "select paso, clave from public.gastos where clave like 'temas:%' and estado = 'confirmado'",
    )
    expect(gastos).toHaveLength(1)
    expect(gastos[0]?.paso).toBe("temas")
    expect(gastos[0]?.clave).toMatch(/^temas:fusionar:/)
  })
})

describe("recalcularTema", () => {
  it("recomputes the centroid as the plain mean of the non-excluded claims", async () => {
    const t = await tema("Deseo", vec({ 9: 1 }))
    await afirmacion(vec({ 0: 1 }), { tema: t })
    await afirmacion(vec({ 1: 1 }), { tema: t })
    await afirmacion(vec({ 2: 1 }), { tema: t, excluida: true })
    await recalcularTema(db, t)
    const c = await centroideDe(t)
    expect(c[0]).toBeCloseTo(0.5, 4)
    expect(c[1]).toBeCloseTo(0.5, 4)
    expect(c[2]).toBeCloseTo(0, 4)
    expect(c[9]).toBeCloseTo(0, 4)
  })

  it("deletes a topic left with no claims", async () => {
    const t = await tema("Vacío", vec({ 0: 1 }))
    await recalcularTema(db, t)
    const { rows } = await pool.query("select id from public.temas where id = $1", [t])
    expect(rows).toHaveLength(0)
  })
})

describe("temas_fusion_rechazada", () => {
  it("is read by Coni and written only by the service role", async () => {
    await como(comoConi, async (c) => {
      await c.query("select * from public.temas_fusion_rechazada")
      const error = await fallaCon(
        c,
        "insert into public.temas_fusion_rechazada (tema_a, tema_b) values (gen_random_uuid(), gen_random_uuid())",
      )
      expect(error.code).toBe("42501")
    })
  })

  it("keeps each pair once in order, and drops with either topic", async () => {
    const a = await tema("A", vec({ 0: 1 }))
    const b = await tema("B", vec({ 1: 1 }))
    const [menor, mayor] = [a, b].sort()
    await como(comoServicio, async (c) => {
      const desordenado = await fallaCon(
        c,
        "insert into public.temas_fusion_rechazada (tema_a, tema_b) values ($1, $2)",
        [mayor, menor],
      )
      expect(desordenado.code).toBe("23514")
    })
    await pool.query("insert into public.temas_fusion_rechazada (tema_a, tema_b) values ($1, $2)", [menor, mayor])
    await como(comoServicio, async (c) => {
      const repetido = await fallaCon(c, "insert into public.temas_fusion_rechazada (tema_a, tema_b) values ($1, $2)", [
        menor,
        mayor,
      ])
      expect(repetido.code).toBe("23505")
    })
    await pool.query("delete from public.temas where id = $1", [mayor])
    const { rows } = await pool.query("select 1 from public.temas_fusion_rechazada")
    expect(rows).toHaveLength(0)
  })
})

describe("temas_parecidos", () => {
  it("is for the service role only", async () => {
    await tema("Uno", vec({ 0: 1 }))
    await como(comoConi, async (c) => {
      const error = await fallaCon(c, "select * from public.temas_parecidos(0.5)")
      expect(error.code).toBe("42501")
    })
    await como(comoServicio, async (c) => {
      await asumir(c, comoServicio)
      const { rows } = await c.query("select * from public.temas_parecidos(0.5)")
      expect(rows).toEqual([])
    })
  })
})

describe("temas_parecidos, average cross similarity", () => {
  // Centroids are means of unit vectors: (0.5, 0.5) stands for a topic whose claims split between two directions.
  const centroide = (componentes: Record<number, number>) => {
    const v = Array.from({ length: 1024 }, () => 0)
    for (const [i, x] of Object.entries(componentes)) v[Number(i)] = x
    return v
  }

  it("lists a pair by the inner product of its centroids and ignores pairs that only share a direction", async () => {
    const a = await tema("Mismo eje", centroide({ 0: 1 }))
    const b = await tema("Casi igual", centroide({ 0: 0.9, 1: 0.1 }))
    await tema("Solo dirección", centroide({ 0: 0.5, 1: 0.5 }))
    await como(comoServicio, async (c) => {
      const { rows } = await c.query<{ a: string; b: string; similitud: number }>(
        "select a, b, similitud from public.temas_parecidos(0.6)",
      )
      expect(rows).toHaveLength(1)
      expect([rows[0]?.a, rows[0]?.b].sort()).toEqual([a, b].sort())
      expect(Number(rows[0]?.similitud)).toBeCloseTo(0.9, 4)
    })
  })

  it("keeps leaving out rejected pairs and merged topics", async () => {
    const a = await tema("A", centroide({ 0: 1 }))
    const b = await tema("B", centroide({ 0: 0.9, 1: 0.1 }))
    const fusionado = await tema("C", centroide({ 0: 1 }), { fusionado: a })
    const [x, y] = [a, b].sort()
    await pool.query("insert into public.temas_fusion_rechazada (tema_a, tema_b, origen) values ($1, $2, 'coni')", [
      x,
      y,
    ])
    await como(comoServicio, async (c) => {
      const { rows } = await c.query("select * from public.temas_parecidos(0.6)")
      expect(rows).toEqual([])
    })
    expect(fusionado).toBeTruthy()
  })
})

interface FilaTema {
  id: string
  alias: string[]
  fusionado_en: string | null
  c: string
}

describe("fusionar_par_de_temas", () => {
  // `como` rolls back: merges that depend on each other go in one call.
  const fusionarComoServicio = (ganador: string, perdedor: string, luego?: [string, string]) =>
    como(comoServicio, async (c) => {
      await c.query("select public.fusionar_par_de_temas($1, $2)", [ganador, perdedor])
      if (luego) await c.query("select public.fusionar_par_de_temas($1, $2)", luego)
      const { rows } = await c.query<FilaTema>("select id, alias, fusionado_en, centroide::text as c from public.temas")
      const { rows: a } = await c.query<{ id: string; tema_id: string | null }>(
        "select id, tema_id from public.afirmaciones",
      )
      const tema = (id: string): FilaTema => {
        const fila = rows.find((t) => t.id === id)
        if (!fila) throw new Error(`Falta el tema ${id}`)
        return fila
      }
      return { tema, afirmaciones: a }
    })

  it("moves claims, aliases, marks the loser and recomputes the mean centroid in one call", async () => {
    const g = await tema("Ganador", vec({ 9: 1 }), { alias: ["Ya conocido"] })
    const p = await tema("Perdedor", vec({ 8: 1 }), { alias: ["Ya conocido", "Otro nombre"] })
    await afirmacion(vec({ 0: 1 }), { tema: g })
    await afirmacion(vec({ 1: 1 }), { tema: p })
    await afirmacion(vec({ 2: 1 }), { tema: p, excluida: true })
    const { tema: temaPor, afirmaciones } = await fusionarComoServicio(g, p)
    expect(afirmaciones.filter((x) => x.tema_id === g)).toHaveLength(3)
    const ganador = temaPor(g)
    expect(ganador.alias).toEqual(["Ya conocido", "Perdedor", "Otro nombre"])
    expect(temaPor(p).fusionado_en).toBe(g)
    const c = parsearVector(ganador.c)
    expect(c[0]).toBeCloseTo(0.5, 4)
    expect(c[1]).toBeCloseTo(0.5, 4)
    expect(c[2]).toBeCloseTo(0, 4)
  })

  it("repoints earlier merges: A into B, then B into C leaves both pointing at C", async () => {
    const a = await tema("A", vec({ 0: 1 }))
    const b = await tema("B", vec({ 0: 1 }))
    const c = await tema("C", vec({ 0: 1 }))
    await afirmacion(vec({ 0: 1 }), { tema: a })
    const { tema: temaPor, afirmaciones } = await fusionarComoServicio(b, a, [c, b])
    expect(temaPor(a).fusionado_en).toBe(c)
    expect(temaPor(b).fusionado_en).toBe(c)
    expect(temaPor(c).alias).toEqual(expect.arrayContaining(["B", "A"]))
    expect(afirmaciones.every((x) => x.tema_id === c)).toBe(true)
  })

  it("keeps the winner's centroid when it ends with no claim vectors", async () => {
    const g = await tema("G", vec({ 4: 1 }))
    const p = await tema("P", vec({ 5: 1 }))
    const { tema: temaPor } = await fusionarComoServicio(g, p)
    expect(parsearVector(temaPor(g).c)[4]).toBeCloseTo(1, 4)
  })

  it("moves the loser's pillar rows to the winner: the stronger row wins and a second main pillar becomes a secondary", async () => {
    const g = await tema("Gana pilares", vec({ 6: 1 }))
    const p = await tema("Pierde pilares", vec({ 7: 1 }))
    await pilarDeTema(g, "diagnostico-doble", "alta")
    await pilarDeTema(g, "mi-nueva-partida", "media")
    await pilarDeTema(p, "bienestar-e-impacto", "alta")
    await pilarDeTema(p, "mi-nueva-partida", "alta")
    await pilarDeTema(p, "capa-tdah", null)
    const filas = await como(comoServicio, async (c) => {
      await c.query("select public.fusionar_par_de_temas($1, $2)", [g, p])
      const { rows } = await c.query<{ tema_id: string; slug: string; fuerza: string | null }>(
        `select t.tema_id, c.slug, t.fuerza from public.tema_pilares t join public.categorias c on c.id = t.pilar_id
          where t.tema_id = any($1::uuid[]) order by c.slug`,
        [[g, p]],
      )
      return rows
    })
    expect(filas).toEqual([
      { tema_id: g, slug: "bienestar-e-impacto", fuerza: "media" },
      { tema_id: g, slug: "capa-tdah", fuerza: null },
      { tema_id: g, slug: "diagnostico-doble", fuerza: "alta" },
      { tema_id: g, slug: "mi-nueva-partida", fuerza: "alta" },
    ])
  })

  it("keeps the winner's main pillar when the loser has the same pillar as a secondary", async () => {
    const g = await tema("Gana mismo pilar", vec({ 6: 1 }))
    const p = await tema("Pierde mismo pilar", vec({ 7: 1 }))
    await pilarDeTema(g, "bienestar-e-impacto", "alta")
    await pilarDeTema(p, "bienestar-e-impacto", "media")
    const filas = await como(comoServicio, async (c) => {
      await c.query("select public.fusionar_par_de_temas($1, $2)", [g, p])
      const { rows } = await c.query<{ tema_id: string; fuerza: string | null }>(
        "select tema_id, fuerza from public.tema_pilares where tema_id = any($1::uuid[])",
        [[g, p]],
      )
      return rows
    })
    expect(filas).toEqual([{ tema_id: g, fuerza: "alta" }])
  })

  it("carries a lot's row to the winner, where undoing the lot still removes it", async () => {
    const g = await tema("Gana lote", vec({ 6: 1 }))
    const p = await tema("Pierde lote", vec({ 7: 1 }))
    await pilarDeTema(g, "diagnostico-doble", "alta")
    await como(comoPostgres, async (c) => {
      await c.query("insert into public.lotes_de_pilares (lote) values ('lote-fusion')")
      await c.query(
        `insert into public.tema_pilares (tema_id, pilar_id, red, es_capa, fuerza, origen, lote)
         select $1, c.id, c.red, c.es_capa, 'alta', 'reclasificacion', 'lote-fusion'
         from public.categorias c where c.slug = 'mi-nueva-partida'`,
        [p],
      )
      await asumir(c, comoServicio)
      await c.query("select public.fusionar_par_de_temas($1, $2)", [g, p])
      const llevada = await c.query<{ lote: string | null }>(
        `select t.lote from public.tema_pilares t join public.categorias c on c.id = t.pilar_id
          where t.tema_id = $1 and c.slug = 'mi-nueva-partida'`,
        [g],
      )
      expect(llevada.rows).toEqual([{ lote: "lote-fusion" }])
      await c.query("select public.deshacer_lote_de_pilares('lote-fusion')")
      const { rows } = await c.query<{ slug: string }>(
        `select c.slug from public.tema_pilares t join public.categorias c on c.id = t.pilar_id
          where t.tema_id = any($1::uuid[]) order by c.slug`,
        [[g, p]],
      )
      expect(rows).toEqual([{ slug: "diagnostico-doble" }])
    })
  })

  it("refuses the same topic, a merged one and a missing one, and does nothing", async () => {
    const g = await tema("G", vec({ 4: 1 }))
    const p = await tema("P", vec({ 5: 1 }), { fusionado: g })
    await como(comoPostgres, async (c) => {
      expect((await fallaCon(c, "select public.fusionar_par_de_temas($1, $1)", [g])).message).toBe("temas_iguales")
      expect((await fallaCon(c, "select public.fusionar_par_de_temas($1, $2)", [g, p])).message).toBe(
        "tema_ya_fusionado",
      )
      expect((await fallaCon(c, "select public.fusionar_par_de_temas($1, gen_random_uuid())", [g])).message).toBe(
        "tema_inexistente",
      )
    })
  })

  it("is for the service role only", async () => {
    await como(comoConi, async (c) => {
      const error = await fallaCon(c, "select public.fusionar_par_de_temas(gen_random_uuid(), gen_random_uuid())")
      expect(error.code).toBe("42501")
    })
  })
})
