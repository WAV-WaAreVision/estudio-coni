import type pg from "pg"
import { afterAll, beforeEach, describe, expect, it } from "vitest"
import { asumir, CONI, como, comoConi, comoMantenedor, comoPostgres, fallaCon, pool } from "./db"
import { pilarDeTema } from "./fusiones-comun"
import { afirmacion, reiniciarHuellas, tema, temasDeRelleno, texto, vec } from "./huellas-comun"

interface Conexion {
  afirmacion_id: string
  texto: string
  tema_id: string | null
  tema_nombre: string | null
  oculta: boolean
  tema_puente_id: string
  tema_puente_nombre: string
  salto1: number
  salto2: number
  pertinencia: number
  novedad: number
  otro_pilar: boolean
  otro_autor: boolean
  solida: boolean
}

const FRASE = vec({ 0: 1 })
const VECINA = vec({ 0: 0.6, 1: 1 })
const AUTORA = "Autora conexiones 1b"
const PIEZA = "Pieza 1b"

async function limpiar(): Promise<void> {
  await pool.query("delete from public.busquedas")
  await pool.query("delete from public.piezas where titulo = $1", [PIEZA])
  await reiniciarHuellas()
  await pool.query("delete from public.autores where nombre = $1", [AUTORA])
  await pool.query("update public.ajustes set ritmo_interes_instagram = 3, ritmo_interes_linkedin = 3 where id")
}

beforeEach(limpiar)
afterAll(async () => {
  await limpiar()
  await pool.end()
})

async function conexiones(
  c: pg.PoolClient,
  extra: { filtros?: Record<string, unknown>; ocultas?: boolean; haz?: number } = {},
): Promise<Conexion[]> {
  const { rows } = await c.query<Conexion>(
    "select * from public.conexiones_nuevas($1::extensions.vector, $2::jsonb, $3, $4)",
    [texto(FRASE), JSON.stringify(extra.filtros ?? {}), extra.ocultas ?? false, extra.haz ?? 4],
  )
  return rows
}

const porPuente = (filas: readonly Conexion[], puente: string) => filas.filter((f) => f.tema_puente_id === puente)
const deLaIdea = (filas: readonly Conexion[], puente: string, idea: string) =>
  porPuente(filas, puente).find((f) => f.afirmacion_id === idea)

async function escena() {
  const temaA = await tema("Tema A", vec({ 0: 1, 1: 1 }))
  const temaB = await tema("Tema B", vec({ 1: 1 }))
  // Tema B must not be a bridge itself (deviation 15).
  await temasDeRelleno()
  const a1 = await afirmacion(vec({ 0: 1, 1: 1 }), { tema: temaA, texto: "Idea del tema A." })
  const b1 = await afirmacion(VECINA, { tema: temaB, texto: "Idea del tema B." })
  return { temaA, temaB, a1, b1 }
}

/** A claim in a material of its own (texto_pegado «huellas», so reiniciarHuellas clears it), optionally deleted. */
async function ideaEnOtroMaterial(
  v: readonly number[],
  extra: { tema: string; autor: string; borrado?: boolean; texto?: string },
): Promise<string> {
  const m = await pool.query<{ id: string }>(
    `insert into public.materiales (tipo, autor_id, rol, texto_pegado, declaracion_sin_pacientes_en, subido_por, borrar_desde)
     values ('documento', $1, 'referente', 'huellas', now(), $2, $3) returning id`,
    [extra.autor, CONI, extra.borrado ? new Date().toISOString() : null],
  )
  const { rows } = await pool.query<{ id: string }>(
    `insert into public.afirmaciones
       (material_id, autor_id, tramo, ubicacion, texto, cita, tipo, evidencia, tema_id, vector, modelo_vector)
     values ($1, $2, 0, '{"pagina": 1}', $3, 'cita', 'consejo', 'opinion', $4, $5::extensions.vector, null)
     returning id`,
    [m.rows[0]?.id, extra.autor, extra.texto ?? "Una idea de otro material.", extra.tema, texto(v)],
  )
  return rows[0]?.id ?? ""
}

async function autora(): Promise<string> {
  const { rows } = await pool.query<{ id: string }>(
    "insert into public.autores (nombre, tipo) values ($1, 'persona') returning id",
    [AUTORA],
  )
  return rows[0]?.id ?? ""
}

describe("conexiones_nuevas, the two hops", () => {
  it("reaches a claim of another topic through the topic nearest the phrase, with its measures", async () => {
    const { temaA, b1 } = await escena()
    await como(comoConi, async (c) => {
      const fila = deLaIdea(await conexiones(c), temaA, b1)
      expect(fila).toMatchObject({
        texto: "Idea del tema B.",
        tema_nombre: "Tema B",
        tema_puente_nombre: "Tema A",
        oculta: false,
        otro_pilar: true,
        otro_autor: false,
        solida: false,
      })
      expect(fila?.salto1).toBeCloseTo(Math.SQRT1_2, 3)
      expect(fila?.salto2).toBeCloseTo(0.9701, 3)
      expect(fila?.pertinencia).toBeCloseTo(0.5145, 3)
      expect(fila?.novedad).toBeCloseTo(1, 4)
    })
  })

  it("never returns a claim of its own bridge topic, provisional topics included", async () => {
    const { temaA } = await escena()
    const provisoria = await afirmacion(vec({ 0: 1, 1: 0.9 }), { texto: "Idea provisoria del tema A." })
    await pool.query(
      "update public.afirmaciones set tema_provisorio_id = $2, parecido_provisorio = 0.8 where id = $1",
      [provisoria, temaA],
    )
    await como(comoConi, async (c) => {
      const filas = await conexiones(c)
      expect(filas.length).toBeGreaterThan(0)
      for (const fila of filas) expect(fila.tema_id).not.toBe(fila.tema_puente_id)
      expect(porPuente(filas, temaA).map((f) => f.afirmacion_id)).not.toContain(provisoria)
    })
  })

  it("never returns a claim of any bridge topic, so a near idea cannot pass as a connection", async () => {
    const temaA = await tema("Tema A", vec({ 0: 1, 1: 1 }))
    const temaB = await tema("Tema B", vec({ 0: 1, 2: 1 }))
    await tema("Tema F", vec({ 0: 1, 3: 1 }))
    const temaC = await tema("Tema C", vec({ 4: 1 }))
    const deB = await afirmacion(vec({ 0: 1, 1: 1, 2: 0.2 }), { tema: temaB, texto: "Idea del puente B." })
    const deC = await afirmacion(vec({ 0: 0.5, 1: 1, 4: 0.3 }), { tema: temaC, texto: "Idea del tema C." })
    await como(comoConi, async (c) => {
      const filas = await conexiones(c, { haz: 3 })
      expect(new Set(filas.map((f) => f.tema_puente_id)).has(temaC)).toBe(false)
      expect(deLaIdea(filas, temaA, deC)).toBeDefined()
      expect(filas.map((f) => f.afirmacion_id)).not.toContain(deB)
    })
  })

  it("respects the filters and shows a hidden claim only when asked", async () => {
    const { temaA, b1 } = await escena()
    await pool.query("update public.afirmaciones set excluida = true where id = $1", [b1])
    await como(comoConi, async (c) => {
      expect(deLaIdea(await conexiones(c), temaA, b1)).toBeUndefined()
      expect(deLaIdea(await conexiones(c, { ocultas: true }), temaA, b1)).toMatchObject({ oculta: true })
    })
    await pool.query("update public.afirmaciones set excluida = false where id = $1", [b1])
    await como(comoConi, async (c) => {
      expect(await conexiones(c, { filtros: { tipo: "dato" } })).toEqual([])
    })
    await pool.query("update public.afirmaciones set tipo = 'dato' where id = $1", [b1])
    await como(comoConi, async (c) => {
      expect((await conexiones(c, { filtros: { tipo: "dato" } })).map((f) => f.afirmacion_id)).toContain(b1)
    })
  })

  it("leaves the topics and claims of another model out", async () => {
    await escena()
    await como(comoPostgres, async (c) => {
      await c.query("update public.calibraciones_de_parecido set vigente = false where vigente")
      await c.query(
        `insert into public.calibraciones_de_parecido (version, modelo, tema, grupo, fusion, puente_min, puente_max, vigente, motivo)
         values (2, 'voyage-4', 0.6, 0.6, 0.6, 0.4, 0.6, true, 'prueba')`,
      )
      await asumir(c, comoConi)
      expect(await conexiones(c)).toEqual([])
    })
  })

  it("returns at most haz × haz rows, in the order of the hops", async () => {
    await escena()
    const temaC = await tema("Tema C", vec({ 0: 1, 2: 2 }))
    await afirmacion(vec({ 0: 1, 2: 2 }), { tema: temaC, texto: "Idea del tema C." })
    await como(comoConi, async (c) => {
      const filas = await conexiones(c, { haz: 3 })
      expect(filas.length).toBeLessThanOrEqual(9)
      expect(new Set(filas.map((f) => f.tema_puente_id)).size).toBe(3)
      const orden = filas.map((f) => [f.salto1, f.salto2])
      expect(orden).toEqual(orden.toSorted((x, y) => (y[0] ?? 0) - (x[0] ?? 0) || (y[1] ?? 0) - (x[1] ?? 0)))
    })
  })
  it("never uses a merged topic as a bridge", async () => {
    const { temaA } = await escena()
    const fusionado = await tema("Tema fusionado", FRASE, { fusionado: temaA })
    await como(comoConi, async (c) => {
      const filas = await conexiones(c)
      expect(filas.length).toBeGreaterThan(0)
      expect(porPuente(filas, fusionado)).toEqual([])
    })
  })

  it("never returns a claim of a deleted material", async () => {
    const { temaA, temaB } = await escena()
    const borrada = await ideaEnOtroMaterial(VECINA, { tema: temaB, autor: await autora(), borrado: true })
    await como(comoConi, async (c) => {
      const filas = await conexiones(c)
      expect(porPuente(filas, temaA).length).toBeGreaterThan(0)
      expect(filas.map((f) => f.afirmacion_id)).not.toContain(borrada)
    })
  })
})

describe("conexiones_nuevas, novelty", () => {
  it("is low for a claim she opened from a search", async () => {
    const { temaA, b1 } = await escena()
    await como(comoConi, async (c) => {
      const { rows } = await c.query<{ id: string }>(
        `insert into public.busquedas (frase, filtros, ver_ocultas, modo, con_reranker, costo_usd)
         values ('soledad', '{}', false, 'completo', false, 0) returning id`,
      )
      const busqueda = rows[0]?.id
      await c.query(
        `insert into public.busqueda_resultados (busqueda_id, afirmacion_id, puesto, puesto_sin_reranker, via)
         values ($1, $2, 1, 1, 'significado')`,
        [busqueda, b1],
      )
      await c.query(
        "insert into public.busqueda_eventos (busqueda_id, afirmacion_id, tipo) values ($1, $2, 'abierto')",
        [busqueda, b1],
      )
      expect(deLaIdea(await conexiones(c), temaA, b1)?.novedad).toBeCloseTo(0, 4)
    })
  })

  it("is low for a claim in the backing of one of her pieces", async () => {
    const { temaA, b1 } = await escena()
    await pool.query("insert into public.piezas (titulo, respaldo) values ($1, $2::jsonb)", [
      PIEZA,
      JSON.stringify({ teoria: "t", afirmaciones: [{ id: b1, texto: "Idea del tema B." }] }),
    ])
    await como(comoConi, async (c) => {
      expect(deLaIdea(await conexiones(c), temaA, b1)?.novedad).toBeCloseTo(0, 4)
    })
  })

  it("is low near a topic of current high interest, and an old rating no longer counts", async () => {
    const { temaA, b1 } = await escena()
    const temaC = await tema("Tema C", VECINA)
    await pool.query(
      "insert into public.tema_calificaciones (tema_id, red, nivel, origen) values ($1, 'linkedin', 'alto', 'temas')",
      [temaC],
    )
    await como(comoConi, async (c) => {
      expect(deLaIdea(await conexiones(c), temaA, b1)?.novedad).toBeCloseTo(0, 4)
    })
    await pool.query("delete from public.tema_calificaciones where tema_id = $1", [temaC])
    // 200 days at a 3-month rhythm: weight 0.5 ^ (200 / 90) ≈ 0.21, under 0.5.
    await pool.query(
      `insert into public.tema_calificaciones (tema_id, red, nivel, origen, creada_en)
       values ($1, 'linkedin', 'alto', 'temas', now() - interval '200 days')`,
      [temaC],
    )
    await como(comoConi, async (c) => {
      expect(deLaIdea(await conexiones(c), temaA, b1)?.novedad).toBeCloseTo(1, 4)
    })
  })
})

describe("conexiones_nuevas, the bonus marks", () => {
  it("says when the claim's topic shares no pillar with the bridge topic", async () => {
    const { temaA, temaB, b1 } = await escena()
    await pilarDeTema(temaA, "diagnostico-doble", "alta")
    await pilarDeTema(temaB, "diagnostico-doble", "alta")
    await como(comoConi, async (c) => {
      expect(deLaIdea(await conexiones(c), temaA, b1)?.otro_pilar).toBe(false)
    })
    await pool.query("delete from public.tema_pilares where tema_id = $1", [temaB])
    await pilarDeTema(temaB, "mi-nueva-partida", "alta")
    await como(comoConi, async (c) => {
      expect(deLaIdea(await conexiones(c), temaA, b1)?.otro_pilar).toBe(true)
    })
  })

  it("says when no claim of the bridge topic has the claim's author", async () => {
    const { temaA, b1 } = await escena()
    await pool.query("update public.afirmaciones set autor_id = $2 where id = $1", [b1, await autora()])
    await como(comoConi, async (c) => {
      expect(deLaIdea(await conexiones(c), temaA, b1)?.otro_autor).toBe(true)
    })
  })

  it("marks solid evidence: estudio, guia_consenso and clinica", async () => {
    const { temaA, b1 } = await escena()
    for (const [evidencia, solida] of [
      ["estudio", true],
      ["guia_consenso", true],
      ["clinica", true],
      ["opinion", false],
    ] as const) {
      await pool.query("update public.afirmaciones set evidencia = $2 where id = $1", [b1, evidencia])
      await como(comoConi, async (c) => {
        expect(deLaIdea(await conexiones(c), temaA, b1)?.solida, evidencia).toBe(solida)
      })
    }
  })
  it("ignores layers and inactive pillars when comparing pillars", async () => {
    const { temaA, temaB, b1 } = await escena()
    await pilarDeTema(temaA, "capa-tdah", null)
    await pilarDeTema(temaB, "capa-tdah", null)
    await pilarDeTema(temaA, "mi-nueva-partida", "alta")
    await pilarDeTema(temaB, "mi-nueva-partida", "alta")
    // The seeded inactive pillars have no network, so they cannot sit in tema_pilares: switch one off for the test.
    await pool.query("update public.categorias set activa = false where slug = 'mi-nueva-partida'")
    try {
      await como(comoConi, async (c) => {
        expect(deLaIdea(await conexiones(c), temaA, b1)?.otro_pilar).toBe(true)
      })
    } finally {
      await pool.query("update public.categorias set activa = true where slug = 'mi-nueva-partida'")
    }
  })

  it("does not lend the pillars of a merged provisional topic", async () => {
    const { temaA, b1 } = await escena()
    const fusionado = await tema("Tema X", vec({ 5: 1 }), { fusionado: temaA })
    await pilarDeTema(temaA, "diagnostico-doble", "alta")
    await pilarDeTema(fusionado, "diagnostico-doble", "alta")
    await pool.query(
      "update public.afirmaciones set tema_id = null, tema_provisorio_id = $2, parecido_provisorio = 0.8 where id = $1",
      [b1, fusionado],
    )
    await como(comoConi, async (c) => {
      expect(deLaIdea(await conexiones(c), temaA, b1)?.otro_pilar).toBe(true)
    })
  })

  it("does not count a deleted material of the same author in the bridge topic", async () => {
    const { temaA, b1 } = await escena()
    const id = await autora()
    await pool.query("update public.afirmaciones set autor_id = $2 where id = $1", [b1, id])
    await ideaEnOtroMaterial(vec({ 0: 1, 1: 1, 3: 0.1 }), { tema: temaA, autor: id, borrado: true })
    await como(comoConi, async (c) => {
      expect(deLaIdea(await conexiones(c), temaA, b1)?.otro_autor).toBe(true)
    })
  })
})

describe("conexiones_nuevas, the guards", () => {
  it("is for Coni only", async () => {
    await como(comoMantenedor, async (c) => {
      const error = await fallaCon(c, "select * from public.conexiones_nuevas($1::extensions.vector)", [texto(FRASE)])
      expect([error.code, error.message]).toEqual(["42501", "solo_coni"])
    })
    const { rows } = await pool.query<{ anon: boolean; autenticada: boolean }>(
      `select has_function_privilege('anon', 'public.conexiones_nuevas(extensions.vector, jsonb, boolean, integer)', 'execute') as anon,
              has_function_privilege('authenticated', 'public.conexiones_nuevas(extensions.vector, jsonb, boolean, integer)', 'execute') as autenticada`,
    )
    expect(rows[0]).toEqual({ anon: false, autenticada: true })
  })

  it("refuses a beam outside 3 to 5, a wrong vector and a wrong filter", async () => {
    await como(comoConi, async (c) => {
      for (const haz of [2, 6]) {
        const error = await fallaCon(
          c,
          "select * from public.conexiones_nuevas($1::extensions.vector, '{}', false, $2)",
          [texto(FRASE), haz],
        )
        expect([error.code, error.message]).toEqual(["22023", "haz_invalido"])
      }
      for (const vector of ["[1,0,0]", null]) {
        const error = await fallaCon(c, "select * from public.conexiones_nuevas($1::extensions.vector)", [vector])
        expect([error.code, error.message]).toEqual(["22023", "vector_invalido"])
      }
      const error = await fallaCon(c, "select * from public.conexiones_nuevas($1::extensions.vector, $2::jsonb)", [
        texto(FRASE),
        JSON.stringify({ color: "rojo" }),
      ])
      expect([error.code, error.message]).toEqual(["22023", "filtro_invalido"])
    })
  })
})
