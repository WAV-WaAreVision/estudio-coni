import { randomUUID } from "node:crypto"
import type pg from "pg"
import { afterAll, describe, expect, it } from "vitest"
import { asumir, CONI, como, comoConi, comoPostgres, comoServicio, fallaCon, pool } from "./db"

afterAll(() => pool.end())

const APLICAR = "select public.aplicar_traduccion($1::uuid, $2::jsonb, $3::jsonb) as aplicada"
const REVERTIR = "select revertidas, omitidas from public.revertir_traduccion($1::timestamptz)"
const FUNCIONES = ["public.aplicar_traduccion(uuid, jsonb, jsonb)", "public.revertir_traduccion(timestamptz)"]

interface Escena {
  autor: string
  material: string
  antigua: string
  conGancho: string
  nueva: string
}

async function uno(c: pg.PoolClient, sql: string, params: unknown[] = []): Promise<string> {
  const { rows } = await c.query<{ id: string }>(sql, params)
  const id = rows[0]?.id
  if (!id) throw new Error(`No se creó: ${sql.slice(0, 60)}`)
  return id
}

const insertarAfirmacion = (
  c: pg.PoolClient,
  e: Pick<Escena, "autor" | "material">,
  texto: string,
  gancho: string | null,
  antigua: boolean,
) =>
  uno(
    c,
    `insert into public.afirmaciones
       (material_id, autor_id, tramo, ubicacion, texto, cita, tipo, evidencia, publico, dolor, emocion, gancho,
        etiquetas_antiguas)
     values ($1, $2, 0, '{"pagina":1}'::jsonb, $3, 'cita', 'dato', 'estudio', 'líderes', 'sobrecarga', 'alivio', $4, $5)
     returning id`,
    [e.material, e.autor, texto, gancho, antigua],
  )

/**
 * As postgres, inside the test's transaction: a visible material with two old claims (one with an old free-text hook,
 * starred by Coni) and one new claim.
 */
async function sembrar(c: pg.PoolClient): Promise<Escena> {
  const sufijo = randomUUID().slice(0, 8)
  const autor = await uno(c, "insert into public.autores (nombre, tipo) values ($1, 'persona') returning id", [
    `Autora 7a ${sufijo}`,
  ])
  const material = await uno(
    c,
    `insert into public.materiales (titulo, tipo, autor_id, rol, texto_pegado, declaracion_sin_pacientes_en, subido_por, estado)
     values ($1, 'documento', $2, 'referente', 'texto', now(), $3, 'listo') returning id`,
    [`Material 7a ${sufijo}`, autor, CONI],
  )
  const base = { autor, material }
  const antigua = await insertarAfirmacion(c, base, "Antigua", null, true)
  const conGancho = await insertarAfirmacion(c, base, "Antigua con gancho", "Nadie te lo dijo.", true)
  const nueva = await insertarAfirmacion(c, base, "Nueva", null, false)
  await c.query("insert into public.ganchos_favoritos (afirmacion_id) values ($1)", [conGancho])
  return { autor, material, antigua, conGancho, nueva }
}

const MARCAS = [
  { marca: "emocion", red: "linkedin", valor: "alivio", frase: null, certeza: "media", por_que: null },
  { marca: "emocion", red: "instagram", valor: "calma", frase: null, certeza: "baja", por_que: null },
  {
    marca: "problema",
    red: "linkedin",
    valor: "rrhh_tarde",
    frase: "RR.HH. llega tarde",
    certeza: "media",
    por_que: null,
  },
  {
    marca: "publico",
    red: "instagram",
    valor: "otro",
    frase: "parejas",
    certeza: "baja",
    por_que: "fuera de la lista: parejas",
  },
  { marca: "dato", red: "todas", valor: "70 %", frase: "El 70 % trabaja solo", certeza: "alta", por_que: null },
]

const GANCHO = {
  frase_exacta: "Nadie te lo dijo.",
  frase_sin_gancho: "Hay algo que no se dice.",
  tipo: "verdad_incomoda",
  certeza: "media",
}

const argumentos = (id: string, marcas: unknown[] = MARCAS, gancho: object | null = null) => [
  id,
  JSON.stringify(marcas),
  gancho === null ? null : JSON.stringify(gancho),
]

const aplicar = async (c: pg.PoolClient, id: string, marcas: unknown[] = MARCAS, gancho: object | null = null) =>
  (await c.query<{ aplicada: boolean }>(APLICAR, argumentos(id, marcas, gancho))).rows[0]?.aplicada

const revertir = async (c: pg.PoolClient, desde: string) =>
  (await c.query<{ revertidas: number; omitidas: number }>(REVERTIR, [desde])).rows[0]

const version = async (c: pg.PoolClient, lista: string, red = "todas") =>
  Number(
    await uno(
      c,
      "select id::text as id from public.versiones_de_vocabulario where lista = $1 and red = $2 and estado = 'vigente'",
      [lista, red],
    ),
  )

const proponerVersion = async (c: pg.PoolClient, lista: string, red = "todas") => {
  const { rowCount } = await c.query(
    `insert into public.versiones_de_vocabulario (lista, red, nombre, motivo, valores, estado)
     select lista, red, 'Propuesta de prueba', 'Prueba 7a', valores, 'propuesta'
       from public.versiones_de_vocabulario where lista = $1 and red = $2 and estado = 'vigente'`,
    [lista, red],
  )
  if (rowCount !== 1) throw new Error(`No se propuso una versión de ${lista} ${red}`)
}

const contar = async (c: pg.PoolClient, sql: string, params: unknown[]) =>
  (await c.query<{ n: number }>(sql, params)).rows[0]?.n

const marcasDe = (c: pg.PoolClient, id: string) =>
  contar(c, "select count(*)::int as n from public.afirmacion_marcas where afirmacion_id = $1", [id])

const esAntigua = async (c: pg.PoolClient, id: string) =>
  (
    await c.query<{ antigua: boolean }>("select etiquetas_antiguas as antigua from public.afirmaciones where id = $1", [
      id,
    ])
  ).rows[0]?.antigua

const ahora = async (c: pg.PoolClient) =>
  (await c.query<{ ahora: string }>("select now()::text as ahora")).rows[0]?.ahora ?? ""

describe("who can translate", () => {
  it("lets only service_role run both functions", async () => {
    const puede = async (rol: string, funcion: string) =>
      (
        await pool.query<{ puede: boolean }>("select has_function_privilege($1, $2, 'execute') as puede", [
          rol,
          funcion,
        ])
      ).rows[0]?.puede
    for (const funcion of FUNCIONES) {
      expect(await puede("service_role", funcion), funcion).toBe(true)
      expect(await puede("authenticated", funcion), funcion).toBe(false)
      expect(await puede("anon", funcion), funcion).toBe(false)
    }
  })

  it("refuses Coni's session before the function runs", async () => {
    await como(comoPostgres, async (c) => {
      const e = await sembrar(c)
      await asumir(c, comoConi)
      expect((await fallaCon(c, APLICAR, argumentos(e.antigua))).code).toBe("42501")
      expect((await fallaCon(c, REVERTIR, [new Date().toISOString()])).code).toBe("42501")
    })
  })
})

describe("aplicar_traduccion", () => {
  it("writes the marks and hook of an old claim with origen traduccion and the vigente versions, and makes it new", async () => {
    await como(comoPostgres, async (c) => {
      const e = await sembrar(c)
      // A newer, non-vigente version of each list: a write that took the latest id instead of the vigente one fails.
      await proponerVersion(c, "emocion")
      await proponerVersion(c, "dolor", "linkedin")
      await proponerVersion(c, "gancho")
      await asumir(c, comoServicio)
      expect(await aplicar(c, e.conGancho, MARCAS, GANCHO)).toBe(true)
      await asumir(c, comoPostgres)
      const { rows } = await c.query<{
        marca: string
        red: string
        valor: string
        frase: string | null
        certeza: string
        por_que: string | null
        version_id: number | null
        origen: string
      }>(
        `select marca, red, valor, frase, certeza, por_que, version_id, origen
           from public.afirmacion_marcas where afirmacion_id = $1 order by marca, red`,
        [e.conGancho],
      )
      expect(rows).toEqual([
        {
          marca: "dato",
          red: "todas",
          valor: "70 %",
          frase: "El 70 % trabaja solo",
          certeza: "alta",
          por_que: null,
          version_id: null,
          origen: "traduccion",
        },
        {
          marca: "emocion",
          red: "instagram",
          valor: "calma",
          frase: null,
          certeza: "baja",
          por_que: null,
          version_id: await version(c, "emocion"),
          origen: "traduccion",
        },
        {
          marca: "emocion",
          red: "linkedin",
          valor: "alivio",
          frase: null,
          certeza: "media",
          por_que: null,
          version_id: await version(c, "emocion"),
          origen: "traduccion",
        },
        {
          marca: "problema",
          red: "linkedin",
          valor: "rrhh_tarde",
          frase: "RR.HH. llega tarde",
          certeza: "media",
          por_que: null,
          version_id: await version(c, "dolor", "linkedin"),
          origen: "traduccion",
        },
        {
          marca: "publico",
          red: "instagram",
          valor: "otro",
          frase: "parejas",
          certeza: "baja",
          por_que: "fuera de la lista: parejas",
          version_id: await version(c, "publico", "instagram"),
          origen: "traduccion",
        },
      ])
      const gancho = await c.query(
        `select frase_exacta, frase_sin_gancho, tipo, certeza, version_id, origen
           from public.ganchos where afirmacion_id = $1`,
        [e.conGancho],
      )
      expect(gancho.rows).toEqual([{ ...GANCHO, version_id: await version(c, "gancho"), origen: "traduccion" }])
      expect(await esAntigua(c, e.conGancho)).toBe(false)
    })
  })

  it("writes nothing on a new claim, a missing claim or a second call", async () => {
    await como(comoPostgres, async (c) => {
      const e = await sembrar(c)
      await asumir(c, comoServicio)
      expect(await aplicar(c, e.nueva)).toBe(false)
      expect(await aplicar(c, "00000000-0000-4000-8000-000000000000")).toBe(false)
      expect(await aplicar(c, e.antigua)).toBe(true)
      expect(await aplicar(c, e.antigua, MARCAS, GANCHO)).toBe(false)
      await asumir(c, comoPostgres)
      expect(await marcasDe(c, e.nueva)).toBe(0)
      expect(await marcasDe(c, e.antigua)).toBe(MARCAS.length)
      expect(
        await contar(c, "select count(*)::int as n from public.ganchos where afirmacion_id = $1", [e.antigua]),
      ).toBe(0)
    })
  })

  it("rolls the whole claim back on a value outside the list, for a mark or for the hook type", async () => {
    await como(comoPostgres, async (c) => {
      const e = await sembrar(c)
      await asumir(c, comoServicio)
      const malaMarca = [
        MARCAS[0],
        { marca: "emocion", red: "instagram", valor: "feliz", frase: null, certeza: "baja", por_que: null },
      ]
      const error = await fallaCon(c, APLICAR, argumentos(e.antigua, malaMarca))
      expect({ code: error.code, message: error.message }).toEqual({ code: "22023", message: "valor_fuera_de_lista" })
      const malGancho = await fallaCon(c, APLICAR, argumentos(e.conGancho, MARCAS, { ...GANCHO, tipo: "inventado" }))
      expect({ code: malGancho.code, message: malGancho.message }).toEqual({
        code: "22023",
        message: "valor_fuera_de_lista",
      })
      await asumir(c, comoPostgres)
      expect(await marcasDe(c, e.antigua)).toBe(0)
      expect(await marcasDe(c, e.conGancho)).toBe(0)
      expect(await esAntigua(c, e.antigua)).toBe(true)
      expect(await esAntigua(c, e.conGancho)).toBe(true)
    })
  })

  it("refuses an unknown mark and a network that does not fit the mark", async () => {
    await como(comoPostgres, async (c) => {
      const e = await sembrar(c)
      await asumir(c, comoServicio)
      const marca = (m: Record<string, unknown>) =>
        fallaCon(c, APLICAR, argumentos(e.antigua, [{ ...MARCAS[0], ...m }]))
      expect((await marca({ marca: "titulo" })).message).toBe("campo_desconocido")
      expect((await marca({ red: "todas" })).message).toBe("red_invalida")
      expect((await fallaCon(c, APLICAR, argumentos(e.antigua, [{ ...MARCAS[4], red: "linkedin" }]))).message).toBe(
        "red_invalida",
      )
    })
  })

  it("takes a dato or caso value from its phrase when the value is blank, and refuses one with neither", async () => {
    await como(comoPostgres, async (c) => {
      const e = await sembrar(c)
      await asumir(c, comoServicio)
      const caso = {
        marca: "caso",
        red: "todas",
        frase: "Una líder que dejó de delegar",
        certeza: "media",
        por_que: null,
      }
      const vacio = await fallaCon(c, APLICAR, argumentos(e.conGancho, [{ ...caso, valor: "  ", frase: " " }]))
      expect({ code: vacio.code, message: vacio.message }).toEqual({ code: "22023", message: "falta_frase" })
      expect(await aplicar(c, e.antigua, [{ ...caso, valor: "  " }])).toBe(true)
      await asumir(c, comoPostgres)
      const { rows } = await c.query("select valor, frase from public.afirmacion_marcas where afirmacion_id = $1", [
        e.antigua,
      ])
      expect(rows).toEqual([{ valor: caso.frase, frase: caso.frase }])
      expect(await esAntigua(c, e.conGancho)).toBe(true)
    })
  })

  it("refuses a mark with an unknown certainty or an otro without its reason, by name", async () => {
    await como(comoPostgres, async (c) => {
      const e = await sembrar(c)
      await asumir(c, comoServicio)
      const marca = async (m: Record<string, unknown>) => {
        const error = await fallaCon(c, APLICAR, argumentos(e.antigua, [{ ...MARCAS[3], ...m }]))
        return { code: error.code, message: error.message }
      }
      expect(await marca({ certeza: "segura" })).toEqual({ code: "22023", message: "certeza_invalida" })
      expect(await marca({ certeza: null })).toEqual({ code: "22023", message: "certeza_invalida" })
      expect(await marca({ por_que: "  " })).toEqual({ code: "22023", message: "falta_por_que" })
      await asumir(c, comoPostgres)
      expect(await esAntigua(c, e.antigua)).toBe(true)
    })
  })

  it("accepts otra for an emotion even when the list no longer carries it, and still asks its reason", async () => {
    await como(comoPostgres, async (c) => {
      const e = await sembrar(c)
      await c.query(
        `update public.versiones_de_vocabulario v
            set valores = (select jsonb_agg(x) from jsonb_array_elements(v.valores) x where x->>'valor' <> 'otra')
          where v.lista = 'emocion' and v.estado = 'vigente'`,
      )
      await asumir(c, comoServicio)
      const otra = { marca: "emocion", red: "linkedin", valor: "otra", frase: "nostalgia", certeza: "baja" }
      const sinMotivo = await fallaCon(c, APLICAR, argumentos(e.conGancho, [{ ...otra, por_que: " " }]))
      expect({ code: sinMotivo.code, message: sinMotivo.message }).toEqual({ code: "22023", message: "falta_por_que" })
      const enPublico = await fallaCon(
        c,
        APLICAR,
        argumentos(e.conGancho, [{ ...MARCAS[3], valor: "otra", por_que: "fuera de la lista: parejas" }]),
      )
      expect(enPublico.message).toBe("valor_fuera_de_lista")
      expect(await aplicar(c, e.antigua, [{ ...otra, por_que: "fuera de la lista: nostalgia" }])).toBe(true)
      await asumir(c, comoPostgres)
      const { rows } = await c.query(
        "select valor, por_que, version_id from public.afirmacion_marcas where afirmacion_id = $1",
        [e.antigua],
      )
      expect(rows).toEqual([
        { valor: "otra", por_que: "fuera de la lista: nostalgia", version_id: await version(c, "emocion") },
      ])
    })
  })

  it("refuses a hook that is not an object, has a blank phrase or an unknown certainty, by name", async () => {
    await como(comoPostgres, async (c) => {
      const e = await sembrar(c)
      await asumir(c, comoServicio)
      const gancho = async (valor: string) => {
        const error = await fallaCon(c, APLICAR, [e.conGancho, JSON.stringify(MARCAS), valor])
        return { code: error.code, message: error.message }
      }
      expect(await gancho('"Nadie te lo dijo."')).toEqual({ code: "22023", message: "gancho_invalido" })
      expect(await gancho(JSON.stringify([GANCHO]))).toEqual({ code: "22023", message: "gancho_invalido" })
      expect(await gancho(JSON.stringify({ ...GANCHO, frase_exacta: " " }))).toEqual({
        code: "22023",
        message: "falta_frase",
      })
      expect(await gancho(JSON.stringify({ ...GANCHO, frase_sin_gancho: null }))).toEqual({
        code: "22023",
        message: "falta_frase",
      })
      expect(await gancho(JSON.stringify({ ...GANCHO, certeza: "segura" }))).toEqual({
        code: "22023",
        message: "certeza_invalida",
      })
      await asumir(c, comoPostgres)
      expect(await marcasDe(c, e.conGancho)).toBe(0)
      expect(await esAntigua(c, e.conGancho)).toBe(true)
    })
  })

  it("reads a JSON null hook as no hook", async () => {
    await como(comoPostgres, async (c) => {
      const e = await sembrar(c)
      await asumir(c, comoServicio)
      expect((await c.query(APLICAR, [e.conGancho, JSON.stringify(MARCAS), "null"])).rows[0]?.aplicada).toBe(true)
      await asumir(c, comoPostgres)
      expect(
        await contar(c, "select count(*)::int as n from public.ganchos where afirmacion_id = $1", [e.conGancho]),
      ).toBe(0)
    })
  })

  it("makes the hooks library show the translated hook as classified, with its favorite intact", async () => {
    await como(comoPostgres, async (c) => {
      const e = await sembrar(c)
      const fila = async () =>
        (
          await c.query(
            "select frase_exacta, tipo, clasificado, favorito from public.biblioteca_de_ganchos where afirmacion_id = $1",
            [e.conGancho],
          )
        ).rows
      expect(await fila()).toEqual([
        { frase_exacta: "Nadie te lo dijo.", tipo: "sin_clasificar", clasificado: false, favorito: true },
      ])
      await asumir(c, comoServicio)
      await aplicar(c, e.conGancho, MARCAS, GANCHO)
      await asumir(c, comoPostgres)
      expect(await fila()).toEqual([
        { frase_exacta: "Nadie te lo dijo.", tipo: "verdad_incomoda", clasificado: true, favorito: true },
      ])
    })
  })
})

describe("revertir_traduccion", () => {
  it("deletes the translated marks and hook and makes the claims old again, favorites kept", async () => {
    await como(comoPostgres, async (c) => {
      const e = await sembrar(c)
      const desde = await ahora(c)
      await asumir(c, comoServicio)
      await aplicar(c, e.antigua)
      await aplicar(c, e.conGancho, MARCAS, GANCHO)
      expect(await revertir(c, desde)).toEqual({ revertidas: 2, omitidas: 0 })
      await asumir(c, comoPostgres)
      for (const id of [e.antigua, e.conGancho]) {
        expect(await marcasDe(c, id)).toBe(0)
        expect(await esAntigua(c, id)).toBe(true)
      }
      expect(
        await contar(c, "select count(*)::int as n from public.ganchos where afirmacion_id = $1", [e.conGancho]),
      ).toBe(0)
      expect(
        await contar(c, "select count(*)::int as n from public.ganchos_favoritos where afirmacion_id = $1", [
          e.conGancho,
        ]),
      ).toBe(1)
    })
  })

  it("skips a claim Coni corrected, confirmed or removed a mark of since desde", async () => {
    await como(comoPostgres, async (c) => {
      const e = await sembrar(c)
      const corregida = await insertarAfirmacion(c, e, "Corregida", null, true)
      const confirmada = await insertarAfirmacion(c, e, "Confirmada", null, true)
      const quitada = await insertarAfirmacion(c, e, "Con marca quitada", null, true)
      const desde = await ahora(c)
      await asumir(c, comoServicio)
      for (const id of [corregida, confirmada, quitada, e.antigua]) await aplicar(c, id)
      await asumir(c, comoConi)
      await c.query("select public.corregir_etiqueta($1::uuid, 'emocion', 'linkedin', 'calma', null, null, null)", [
        corregida,
      ])
      await c.query("select public.confirmar_etiqueta($1::uuid, 'emocion', 'linkedin', null)", [confirmada])
      await c.query("select public.quitar_marca($1::uuid, 'problema', 'linkedin', null)", [quitada])
      await asumir(c, comoServicio)
      expect(await revertir(c, desde)).toEqual({ revertidas: 1, omitidas: 3 })
      await asumir(c, comoPostgres)
      for (const id of [corregida, confirmada, quitada]) expect(await esAntigua(c, id)).toBe(false)
      expect(await esAntigua(c, e.antigua)).toBe(true)
    })
  })

  it("skips a claim with a mark or a hook of Coni's even with no row in the log", async () => {
    await como(comoPostgres, async (c) => {
      const e = await sembrar(c)
      const desde = await ahora(c)
      await asumir(c, comoServicio)
      await aplicar(c, e.antigua)
      await aplicar(c, e.conGancho, MARCAS, GANCHO)
      await asumir(c, comoPostgres)
      await c.query("update public.afirmacion_marcas set origen = 'coni' where afirmacion_id = $1 and marca = 'dato'", [
        e.antigua,
      ])
      await c.query("update public.ganchos set origen = 'coni' where afirmacion_id = $1", [e.conGancho])
      await asumir(c, comoServicio)
      expect(await revertir(c, desde)).toEqual({ revertidas: 0, omitidas: 2 })
      await asumir(c, comoPostgres)
      expect(await esAntigua(c, e.antigua)).toBe(false)
      expect(await esAntigua(c, e.conGancho)).toBe(false)
      expect(await marcasDe(c, e.antigua)).toBe(MARCAS.length)
    })
  })

  it("refuses a missing desde", async () => {
    await como(comoServicio, async (c) => {
      const error = await fallaCon(c, REVERTIR, [null])
      expect({ code: error.code, message: error.message }).toEqual({ code: "22023", message: "falta_desde" })
    })
  })

  it("reverts a claim whose only log row is older than desde", async () => {
    await como(comoPostgres, async (c) => {
      const e = await sembrar(c)
      await c.query(
        `insert into public.correcciones_de_etiqueta (afirmacion_id, campo, red, accion, antes, despues, creada_en)
         values ($1, 'tipo', 'todas', 'confirma', 'dato', 'dato', now() - interval '1 hour')`,
        [e.antigua],
      )
      const desde = (await c.query<{ t: string }>("select (now() - interval '30 minutes')::text as t")).rows[0]?.t ?? ""
      await asumir(c, comoServicio)
      await aplicar(c, e.antigua)
      expect(await revertir(c, desde)).toEqual({ revertidas: 1, omitidas: 0 })
      await asumir(c, comoPostgres)
      expect(await esAntigua(c, e.antigua)).toBe(true)
    })
  })

  it("leaves what was translated before desde", async () => {
    await como(comoPostgres, async (c) => {
      const e = await sembrar(c)
      await asumir(c, comoServicio)
      await aplicar(c, e.antigua)
      const despues = (await c.query<{ t: string }>("select (now() + interval '1 minute')::text as t")).rows[0]?.t ?? ""
      expect(await revertir(c, despues)).toEqual({ revertidas: 0, omitidas: 0 })
      await asumir(c, comoPostgres)
      expect(await esAntigua(c, e.antigua)).toBe(false)
    })
  })

  it("leaves a weekly batch item of a deleted mark with a null mark id", async () => {
    await como(comoPostgres, async (c) => {
      const e = await sembrar(c)
      const desde = await ahora(c)
      await asumir(c, comoServicio)
      await aplicar(c, e.antigua)
      await asumir(c, comoPostgres)
      const marca = await uno(
        c,
        "select id from public.afirmacion_marcas where afirmacion_id = $1 and marca = 'emocion' and red = 'instagram'",
        [e.antigua],
      )
      const lote = await uno(c, "insert into public.lotes_de_etiquetas (semana) values ('2000-01-03') returning id")
      await c.query(
        `insert into public.lote_de_etiquetas_items (lote_id, posicion, afirmacion_id, campo, red, marca_id, motivo)
         values ($1, 1, $2, 'emocion', 'instagram', $3, 'certeza_baja')`,
        [lote, e.antigua, marca],
      )
      await asumir(c, comoServicio)
      expect(await revertir(c, desde)).toEqual({ revertidas: 1, omitidas: 0 })
      await asumir(c, comoPostgres)
      const item = await c.query("select marca_id from public.lote_de_etiquetas_items where lote_id = $1", [lote])
      expect(item.rows).toEqual([{ marca_id: null }])
    })
  })
})
