import type pg from "pg"
import { afterAll, beforeEach, describe, expect, it } from "vitest"
import { asumir, como, comoConi, comoMantenedor, comoPostgres, fallaCon, pool } from "./db"
import { conAlias, pilarDeTema } from "./fusiones-comun"
import { afirmacion, reiniciarHuellas, tema, texto, vec } from "./huellas-comun"

interface Fila {
  afirmacion_id: string
  texto: string
  material_id: string
  material_titulo: string | null
  autor_nombre: string | null
  tema_id: string | null
  tema_nombre: string | null
  tipo: string
  evidencia: string
  oculta: boolean
  similitud: number | null
  puesto_significado: number | null
  puesto_palabras: number | null
  via: string
  puntaje_rrf: number
}

const AUTORA = "Autora filtro 1a"

async function limpiar(): Promise<void> {
  await reiniciarHuellas()
  await pool.query("delete from public.autores where nombre = $1", [AUTORA])
}

beforeEach(limpiar)
afterAll(async () => {
  await limpiar()
  await pool.end()
})

async function buscar(
  c: pg.PoolClient,
  frase: string,
  extra: { filtros?: Record<string, unknown>; ocultas?: boolean; vector?: readonly number[] } = {},
): Promise<Fila[]> {
  const { rows } = await c.query<Fila>("select * from public.buscar_ideas($1, $2::jsonb, $3, $4::extensions.vector)", [
    frase,
    JSON.stringify(extra.filtros ?? {}),
    extra.ocultas ?? false,
    extra.vector ? texto(extra.vector) : null,
  ])
  return rows
}

const ids = (filas: readonly Fila[]) => filas.map((fila) => fila.afirmacion_id)

async function materialDe(afirmacionId: string): Promise<string> {
  const { rows } = await pool.query<{ material_id: string }>(
    "select material_id from public.afirmaciones where id = $1",
    [afirmacionId],
  )
  const id = rows[0]?.material_id
  if (!id) throw new Error("La idea no tiene material")
  return id
}

async function pilar(slug: string): Promise<string> {
  const { rows } = await pool.query<{ id: string }>("select id from public.categorias where slug = $1", [slug])
  const id = rows[0]?.id
  if (!id) throw new Error(`No existe el pilar ${slug}`)
  return id
}

describe("buscar_ideas, word channel", () => {
  it("finds a claim by an acronym that is only in its quote", async () => {
    const id = await afirmacion(null, { texto: "La salud mental importa." })
    await pool.query("update public.afirmaciones set cita = $2 where id = $1", [
      id,
      "Según la OMS, una de cada ocho personas vive con un trastorno mental.",
    ])
    await como(comoConi, async (c) => {
      const [fila, ...resto] = await buscar(c, "OMS")
      expect(resto).toEqual([])
      expect(fila).toMatchObject({
        afirmacion_id: id,
        via: "palabra",
        similitud: null,
        puesto_significado: null,
        puesto_palabras: 1,
        oculta: false,
        texto: "La salud mental importa.",
        autor_nombre: "Autor huellas",
      })
    })
  })

  it("names neither an author being deleted nor a merged topic", async () => {
    const vivo = await tema("Tema vivo 1a", vec({ 50: 1 }))
    const fusionado = await tema("Tema fusionado 1a", vec({ 51: 1 }))
    const id = await afirmacion(null, { tema: fusionado, texto: "Una idea sobre el burnout." })
    await pool.query("update public.temas set fusionado_en = $2 where id = $1", [fusionado, vivo])
    await pool.query("update public.autores set borrar_desde = now() where nombre = 'Autor huellas'")
    await como(comoConi, async (c) => {
      expect(await buscar(c, "burnout")).toMatchObject([
        { afirmacion_id: id, autor_nombre: null, tema_id: null, tema_nombre: null },
      ])
    })
  })

  it("ignores accents and capitals", async () => {
    const id = await afirmacion(null, { texto: "La depresión postparto se trata." })
    await como(comoConi, async (c) => {
      expect(ids(await buscar(c, "DEPRESION"))).toEqual([id])
    })
  })

  it("finds the claims of a topic by the topic's alias, and the topic itself", async () => {
    const soledad = await tema("Soledad 1a", vec({ 7: 1 }))
    await conAlias(soledad, ["aislamiento social"])
    const id = await afirmacion(null, { tema: soledad, texto: "Vivir solo después de los 70." })
    await como(comoConi, async (c) => {
      expect(ids(await buscar(c, "aislamiento"))).toEqual([id])
      const { rows } = await c.query("select * from public.temas_por_palabras($1)", ["aislamiento"])
      expect(rows).toEqual([{ id: soledad, nombre: "Soledad 1a" }])
    })
  })
})

describe("buscar_ideas, the fallback to any word", () => {
  it("finds by the phrase's significant words when no claim has them all, more of them first", async () => {
    const dos = await afirmacion(null, { texto: "La adopción de herramientas en los equipos." })
    const una = await afirmacion(null, { texto: "La IA ya llegó a la consulta." })
    await afirmacion(null, { texto: "Una receta de cocina." })
    await como(comoConi, async (c) => {
      const filas = await buscar(c, "por qué fracasa la adopción de IA en equipos")
      expect(ids(filas)).toEqual([dos, una])
      expect(filas[0]).toMatchObject({ via: "palabra", puesto_palabras: 1 })
    })
  })

  it("keeps the claims with every word ahead of those with some", async () => {
    const todas = await afirmacion(null, { texto: "La adopción de IA en equipos fracasa sin formación." })
    const algunas = await afirmacion(null, { texto: "La adopción de herramientas en los equipos." })
    await como(comoConi, async (c) => {
      expect(ids(await buscar(c, "adopción equipos fracasa"))).toEqual([todas, algunas])
    })
  })

  it("finds nothing when the phrase has no significant word and no claim has all its words", async () => {
    // «de» and «en» but no «la»: the AND pass misses it, and «de la en» has no word for the second pass.
    await afirmacion(null, { texto: "Adopción de herramientas en los equipos." })
    await como(comoConi, async (c) => {
      expect(await buscar(c, "de la en")).toEqual([])
      const { rows } = await c.query("select public.palabras_sueltas('de la en') as consulta")
      expect(rows).toEqual([{ consulta: null }])
    })
  })

  it("still matches an acronym, and reads one in a longer phrase", async () => {
    const id = await afirmacion(null, { texto: "La salud mental importa." })
    await pool.query("update public.afirmaciones set cita = 'Según la OMS, importa.' where id = $1", [id])
    await como(comoConi, async (c) => {
      expect(ids(await buscar(c, "OMS"))).toEqual([id])
      expect(ids(await buscar(c, "qué dice la OMS de esto"))).toEqual([id])
    })
  })

  it("skips the any-word pass when five claims have every word", async () => {
    const todas: string[] = []
    for (const n of [1, 2, 3, 4, 5]) {
      todas.push(await afirmacion(null, { texto: `La adopción en equipos fracasa, caso ${n}.` }))
    }
    await afirmacion(null, { texto: "La adopción de herramientas en los equipos." })
    await como(comoConi, async (c) => {
      expect(ids(await buscar(c, "adopción equipos fracasa")).sort()).toEqual(todas.sort())
    })
  })

  it("lists only topics with every word when five of them have it", async () => {
    const completos: string[] = []
    for (const n of [1, 2, 3, 4, 5]) completos.push(await tema(`Adopción equipos fracasa ${n}`, vec({ [30 + n]: 1 })))
    await tema("Adopción de herramientas", vec({ 40: 1 }))
    await como(comoConi, async (c) => {
      const { rows } = await c.query<{ id: string }>("select id from public.temas_por_palabras($1)", [
        "adopción equipos fracasa",
      ])
      expect(rows.map((fila) => fila.id).sort()).toEqual(completos.sort())
    })
  })

  it("lists a topic that has only some of the words, after one that has them all", async () => {
    const parcial = await tema("Adopción de herramientas", vec({ 8: 1 }))
    const completo = await tema("Adopción de IA en equipos", vec({ 9: 1 }))
    await como(comoConi, async (c) => {
      const { rows } = await c.query<{ id: string }>("select id from public.temas_por_palabras($1)", [
        "adopción de IA en equipos",
      ])
      expect(rows.map((fila) => fila.id)).toEqual([completo, parcial])
    })
  })
})

describe("buscar_ideas, both channels", () => {
  it("fuses both channels by reciprocal rank and says how each claim arrived", async () => {
    const ambas = await afirmacion(vec({ 0: 1 }), { texto: "Soledad en la vejez." })
    const significado = await afirmacion(vec({ 0: 1, 1: 0.1 }), { texto: "Aislamiento en la tercera edad." })
    const palabra = await afirmacion(null, { texto: "La soledad duele." })
    await como(comoConi, async (c) => {
      const filas = await buscar(c, "soledad", { vector: vec({ 0: 1 }) })
      expect(filas[0]).toMatchObject({ afirmacion_id: ambas, via: "ambas", puesto_significado: 1 })
      expect(filas[0]?.puntaje_rrf).toBeGreaterThan(filas[1]?.puntaje_rrf ?? 1)
      const porId = new Map(filas.map((fila) => [fila.afirmacion_id, fila]))
      expect(porId.get(significado)).toMatchObject({ via: "significado", puesto_palabras: null, puesto_significado: 2 })
      expect(porId.get(significado)?.similitud).toBeGreaterThan(0.99)
      expect(porId.get(palabra)).toMatchObject({ via: "palabra", similitud: null, puesto_significado: null })
    })
  })

  it("leaves the claims of another model out of the meaning channel", async () => {
    const id = await afirmacion(vec({ 0: 1 }), { texto: "Una idea sin palabras en común." })
    await como(comoPostgres, async (c) => {
      await asumir(c, comoConi)
      expect(ids(await buscar(c, "zzz", { vector: vec({ 0: 1 }) }))).toEqual([id])
      await asumir(c, comoPostgres)
      await c.query("update public.calibraciones_de_parecido set vigente = false where vigente")
      await c.query(
        `insert into public.calibraciones_de_parecido (version, modelo, tema, grupo, fusion, puente_min, puente_max, vigente, motivo)
         values (2, 'voyage-4', 0.6, 0.6, 0.6, 0.4, 0.6, true, 'prueba')`,
      )
      await asumir(c, comoConi)
      expect(await buscar(c, "zzz", { vector: vec({ 0: 1 }) })).toEqual([])
    })
  })
})

describe("buscar_ideas, the candidates", () => {
  it("shows a hidden claim only when asked, marked as hidden", async () => {
    const id = await afirmacion(null, { texto: "Una idea sobre el burnout.", excluida: true })
    await como(comoConi, async (c) => {
      expect(await buscar(c, "burnout")).toEqual([])
      expect(await buscar(c, "burnout", { ocultas: true })).toMatchObject([{ afirmacion_id: id, oculta: true }])
    })
  })

  it("leaves out the claims of a material being deleted", async () => {
    const id = await afirmacion(null, { texto: "Una idea sobre el burnout." })
    await pool.query("update public.materiales set borrar_desde = now() where id = $1", [await materialDe(id)])
    await como(comoConi, async (c) => {
      expect(await buscar(c, "burnout")).toEqual([])
    })
  })

  it("narrows with each filter", async () => {
    const enLinkedin = await tema("Tema linkedin 1a", vec({ 3: 1 }))
    const enInstagram = await tema("Tema instagram 1a", vec({ 4: 1 }))
    await pilarDeTema(enLinkedin, "diagnostico-doble", "alta")
    await pilarDeTema(enInstagram, "mi-nueva-partida", "alta")
    const x = await afirmacion(null, { tema: enLinkedin, texto: "El burnout de los líderes." })
    const y = await afirmacion(null, { tema: enInstagram, texto: "El burnout de las que se reinventan." })
    const z = await afirmacion(null, { texto: "El burnout sin tema." })
    const { rows: autora } = await pool.query<{ id: string }>(
      "insert into public.autores (nombre, tipo) values ($1, 'persona') returning id",
      [AUTORA],
    )
    const autoraId = autora[0]?.id ?? ""
    await pool.query(
      "update public.afirmaciones set tipo = 'dato', evidencia = 'estudio', autor_id = $2 where id = $1",
      [x, autoraId],
    )
    await pool.query(
      `insert into public.afirmacion_marcas (afirmacion_id, marca, red, valor, certeza, origen) values
         ($1, 'publico', 'linkedin', 'gerencia', 'alta', 'coni'),
         ($1, 'problema', 'instagram', 'no_merecer_logros', 'alta', 'coni'),
         ($1, 'emocion', 'todas', 'culpa', 'alta', 'coni')`,
      [x],
    )
    await pool.query(
      `insert into public.ganchos (afirmacion_id, frase_exacta, frase_sin_gancho, tipo, certeza, version_id, origen)
       select $1, 'Confieso que', 'Que', 'confesion', 'alta', v.id, 'coni'
         from public.versiones_de_vocabulario v where v.lista = 'gancho' and v.estado = 'vigente' limit 1`,
      [x],
    )
    // z has no topic: its material's category is its pillar.
    const acceso = await pilar("acceso-salud-publica")
    await pool.query("update public.materiales set categoria_id = $2 where id = $1", [await materialDe(z), acceso])

    await como(comoConi, async (c) => {
      const con = async (filtros: Record<string, unknown>) => ids(await buscar(c, "burnout", { filtros })).sort()
      expect(await con({})).toEqual([x, y, z].sort())
      expect(await con({ tipo: "dato" })).toEqual([x])
      expect(await con({ evidencia: "estudio" })).toEqual([x])
      expect(await con({ autor_id: autoraId })).toEqual([x])
      expect(await con({ publico: "gerencia" })).toEqual([x])
      expect(await con({ red: "instagram", publico: "gerencia" })).toEqual([])
      expect(await con({ dolor: "no_merecer_logros" })).toEqual([x])
      expect(await con({ emocion: "culpa" })).toEqual([x])
      expect(await con({ gancho: "confesion" })).toEqual([x])
      expect(await con({ pilar_id: await pilar("diagnostico-doble") })).toEqual([x])
      expect(await con({ pilar_id: await pilar("mi-nueva-partida") })).toEqual([y])
      expect(await con({ pilar_id: acceso })).toEqual([z])
      expect(await con({ red: "linkedin" })).toEqual([x])
      expect(await con({ red: "instagram" })).toEqual([y])
      expect(await con({ tipo: "no_existe" })).toEqual([])
    })
  })

  it("reads the pillar of a claim's provisional topic", async () => {
    const cercano = await tema("Tema cercano 1a", vec({ 5: 1 }))
    await pilarDeTema(cercano, "diagnostico-doble", "alta")
    const id = await afirmacion(null, { texto: "El burnout provisorio." })
    await pool.query(
      "update public.afirmaciones set tema_provisorio_id = $2, parecido_provisorio = 0.8 where id = $1",
      [id, cercano],
    )
    await como(comoConi, async (c) => {
      expect(ids(await buscar(c, "burnout", { filtros: { pilar_id: await pilar("diagnostico-doble") } }))).toEqual([id])
    })
  })
})

describe("buscar_ideas, the pillar of a claim", () => {
  it("ignores a layer and falls back to the material's category", async () => {
    const conCapa = await tema("Tema con capa 1a", vec({ 60: 1 }))
    await pilarDeTema(conCapa, "capa-tdah", null)
    const id = await afirmacion(null, { tema: conCapa, texto: "El burnout con capa." })
    await pool.query("update public.materiales set categoria_id = $2 where id = $1", [
      await materialDe(id),
      await pilar("diagnostico-doble"),
    ])
    await como(comoConi, async (c) => {
      const con = async (slug: string) => ids(await buscar(c, "burnout", { filtros: { pilar_id: await pilar(slug) } }))
      expect(await con("diagnostico-doble")).toEqual([id])
      expect(await con("capa-tdah")).toEqual([])
      expect(ids(await buscar(c, "burnout", { filtros: { red: "linkedin" } }))).toEqual([id])
    })
  })

  it("ignores an inactive pillar of the topic", async () => {
    const t = await tema("Tema con pilar 1a", vec({ 63: 1 }))
    await pilarDeTema(t, "mujeres-lideres", "alta")
    const id = await afirmacion(null, { tema: t, texto: "El burnout de las líderes." })
    await pool.query("update public.materiales set categoria_id = $2 where id = $1", [
      await materialDe(id),
      await pilar("diagnostico-doble"),
    ])
    const lideres = await pilar("mujeres-lideres")
    const diagnostico = await pilar("diagnostico-doble")
    await como(comoPostgres, async (c) => {
      await asumir(c, comoConi)
      expect(ids(await buscar(c, "burnout", { filtros: { pilar_id: lideres } }))).toEqual([id])
      expect(ids(await buscar(c, "burnout", { filtros: { pilar_id: diagnostico } }))).toEqual([])
      await asumir(c, comoPostgres)
      await c.query("update public.categorias set activa = false where id = $1", [lideres])
      await asumir(c, comoConi)
      expect(ids(await buscar(c, "burnout", { filtros: { pilar_id: lideres } }))).toEqual([])
      expect(ids(await buscar(c, "burnout", { filtros: { pilar_id: diagnostico } }))).toEqual([id])
    })
  })

  it("ignores a merged provisional topic", async () => {
    const vivo = await tema("Tema vivo prov 1a", vec({ 61: 1 }))
    const fusionado = await tema("Tema fusionado prov 1a", vec({ 62: 1 }), { fusionado: vivo })
    await pilarDeTema(fusionado, "mi-nueva-partida", "alta")
    const id = await afirmacion(null, { texto: "El burnout provisorio fusionado." })
    await pool.query(
      "update public.afirmaciones set tema_provisorio_id = $2, parecido_provisorio = 0.8 where id = $1",
      [id, fusionado],
    )
    await pool.query("update public.materiales set categoria_id = $2 where id = $1", [
      await materialDe(id),
      await pilar("diagnostico-doble"),
    ])
    await como(comoConi, async (c) => {
      const con = async (slug: string) => ids(await buscar(c, "burnout", { filtros: { pilar_id: await pilar(slug) } }))
      expect(await con("mi-nueva-partida")).toEqual([])
      expect(await con("diagnostico-doble")).toEqual([id])
    })
  })
})

describe("buscar_ideas and temas_por_palabras, the guards", () => {
  it("refuses WAV", async () => {
    await como(comoMantenedor, async (c) => {
      expect((await fallaCon(c, "select * from public.buscar_ideas('burnout')")).message).toBe("solo_coni")
      expect((await fallaCon(c, "select * from public.temas_por_palabras('burnout')")).message).toBe("solo_coni")
    })
  })

  it("refuses an empty or too long text and any malformed filter", async () => {
    await como(comoConi, async (c) => {
      const falla = async (frase: string, filtros: unknown) =>
        (await fallaCon(c, "select * from public.buscar_ideas($1, $2::jsonb)", [frase, JSON.stringify(filtros)]))
          .message
      expect(await falla("   ", {})).toBe("texto_invalido")
      expect(await falla("a".repeat(301), {})).toBe("texto_invalido")
      expect(await falla("burnout", { color: "rojo" })).toBe("filtro_invalido")
      expect(await falla("burnout", { red: "tiktok" })).toBe("filtro_invalido")
      expect(await falla("burnout", { pilar_id: "no-es-un-uuid" })).toBe("filtro_invalido")
      expect(await falla("burnout", { tipo: "DATO; drop" })).toBe("filtro_invalido")
      expect(await falla("burnout", { tipo: 3 })).toBe("filtro_invalido")
      expect(await falla("burnout", [])).toBe("filtro_invalido")
    })
  })

  it("lists at most five topics", async () => {
    for (const n of [1, 2, 3, 4, 5, 6]) await tema(`Burnout ${n}`, vec({ [10 + n]: 1 }))
    await como(comoConi, async (c) => {
      const { rows } = await c.query<{ nombre: string }>("select * from public.temas_por_palabras('burnout')")
      expect(rows).toHaveLength(5)
    })
  })

  it("leaves a merged topic out of the list", async () => {
    const vivo = await tema("Burnout vivo", vec({ 20: 1 }))
    const otro = await tema("Burnout agudo", vec({ 22: 1 }))
    await tema("Burnout fusionado", vec({ 21: 1 }), { fusionado: vivo })
    await como(comoConi, async (c) => {
      const { rows } = await c.query<{ id: string }>("select id from public.temas_por_palabras('burnout')")
      expect(rows.map((fila) => fila.id).sort()).toEqual([vivo, otro].sort())
    })
  })

  it("refuses a vector that is not 1024 numbers long", async () => {
    await como(comoConi, async (c) => {
      const error = await fallaCon(
        c,
        "select * from public.buscar_ideas('burnout', '{}'::jsonb, false, '[1,0,0]'::extensions.vector)",
      )
      expect(error.code).toBe("22023")
      expect(error.message).toBe("vector_invalido")
    })
  })
})
