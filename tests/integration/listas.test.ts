import type pg from "pg"
import { afterAll, describe, expect, it } from "vitest"
import { asumir, CONI, como, comoConi, comoMantenedor, comoOtra, comoPostgres, fallaCon, pool } from "./db"
import {
  ASIGNAR,
  borrador,
  type Cambio,
  CONFIRMAR_OTROS,
  DESCARTAR,
  DESCARTAR_EN_REVISION,
  GUARDAR,
  guardar,
  PUBLICAR,
  PUBLICAR_EN_REVISION,
  publicar,
  retirar,
  type Valor,
  VOLVER,
  vigente,
} from "./listas-comun"
import { aislar, base, gancho, idea, lote, marca } from "./lote-de-etiquetas-comun"

afterAll(() => pool.end())

const contar = async (c: pg.PoolClient, sql: string): Promise<number> =>
  (await c.query<{ n: number }>(`select count(*)::int as n ${sql}`)).rows[0]?.n ?? 0

describe("guardar_borrador_de_lista and descartar_borrador_de_lista", () => {
  it("let Coni and WAV save and discard one draft per list, and nobody else", async () => {
    await como(comoConi, async (c) => {
      const v = await vigente(c, "gancho")
      const cambios: Cambio[] = [{ accion: "retira", valor: "detras_de_escena", destino: null }]
      const id = await guardar(c, "gancho", "todas", retirar(v.valores, "detras_de_escena"), cambios, "Casi no sale")
      expect(id).toEqual(expect.any(Number))

      await asumir(c, comoMantenedor)
      const deWav = await guardar(
        c,
        "gancho",
        "todas",
        retirar(v.valores, "detras_de_escena"),
        cambios,
        "WAV lo prepara",
      )
      expect(deWav).toBe(id)
      const b = await borrador(c, "gancho")
      expect([b?.estado, b?.motivo, b?.cambios]).toEqual(["propuesta", "WAV lo prepara", cambios])
      expect((await vigente(c, "gancho")).id).toBe(v.id)

      await asumir(c, comoOtra)
      expect((await fallaCon(c, GUARDAR, ["gancho", "todas", "[]", "[]", "", 0])).message).toBe("solo_coni_o_wav")
      expect((await fallaCon(c, DESCARTAR, ["gancho", "todas"])).message).toBe("solo_coni_o_wav")

      await asumir(c, comoMantenedor)
      await c.query(DESCARTAR, ["gancho", "todas"])
      expect(await borrador(c, "gancho")).toBeNull()
    })
  })

  it("keeps one draft per list and network", async () => {
    await como(comoPostgres, async (c) => {
      const v = await vigente(c, "gancho")
      const insertar = `insert into public.versiones_de_vocabulario (lista, red, nombre, motivo, valores, estado)
                        values ('gancho', 'todas', 'x', '', $1::jsonb, 'propuesta')`
      await c.query(insertar, [JSON.stringify(v.valores)])
      expect((await fallaCon(c, insertar, [JSON.stringify(v.valores)])).code).toBe("23505")
    })
  })

  it("drops the draft when no operation is left", async () => {
    await como(comoConi, async (c) => {
      const v = await vigente(c, "gancho")
      await guardar(c, "gancho", "todas", retirar(v.valores, "mito"), [
        { accion: "retira", valor: "mito", destino: null },
      ])
      expect(await guardar(c, "gancho", "todas", v.valores, [])).toBeNull()
      expect(await borrador(c, "gancho")).toBeNull()
    })
  })

  const casos: {
    nombre: string
    lista: string
    red?: string
    valores: (v: Valor[]) => Valor[]
    cambios: Cambio[]
    error: string
  }[] = [
    {
      nombre: "an empty label",
      lista: "gancho",
      valores: (v) => v.map((x) => (x.valor === "escena" ? { ...x, etiqueta: "" } : x)),
      cambios: [{ accion: "edita", valor: "escena", destino: null }],
      error: "valores_invalidos",
    },
    {
      nombre: "a vigente key dropped",
      lista: "gancho",
      valores: (v) => v.filter((x) => x.valor !== "escena"),
      cambios: [{ accion: "retira", valor: "escena", destino: null }],
      error: "valores_invalidos",
    },
    {
      nombre: "a value retired without its operation",
      lista: "gancho",
      valores: (v) => retirar(v, "escena"),
      cambios: [{ accion: "edita", valor: "mito", destino: null }],
      error: "valores_invalidos",
    },
    {
      nombre: "a label changed without its operation",
      lista: "gancho",
      valores: (v) => v.map((x) => (x.valor === "escena" ? { ...x, etiqueta: "Escena viva" } : x)),
      cambios: [{ accion: "edita", valor: "mito", destino: null }],
      error: "valores_invalidos",
    },
    {
      nombre: "a fusion into a retired value",
      lista: "gancho",
      valores: (v) => retirar(retirar(v, "escena"), "mito"),
      cambios: [
        { accion: "retira", valor: "mito", destino: null },
        { accion: "fusiona", valor: "escena", destino: "mito" },
      ],
      error: "destino_invalido",
    },
    {
      nombre: "a fusion chain",
      lista: "gancho",
      valores: (v) => retirar(retirar(v, "escena"), "mito"),
      cambios: [
        { accion: "fusiona", valor: "escena", destino: "mito" },
        { accion: "fusiona", valor: "mito", destino: "confesion" },
      ],
      error: "fusion_en_cadena",
    },
    {
      nombre: "retiring a protected value",
      lista: "emocion",
      valores: (v) => retirar(v, "informativa"),
      cambios: [{ accion: "retira", valor: "informativa", destino: null }],
      error: "valor_protegido",
    },
    {
      nombre: "fusing otra",
      lista: "emocion",
      valores: (v) => retirar(v, "otra"),
      cambios: [{ accion: "fusiona", valor: "otra", destino: "curiosidad" }],
      error: "valor_protegido",
    },
    {
      nombre: "a fusion into otra",
      lista: "emocion",
      valores: (v) => retirar(v, "curiosidad"),
      cambios: [{ accion: "fusiona", valor: "curiosidad", destino: "otra" }],
      error: "destino_invalido",
    },
    {
      nombre: "a new tipo",
      lista: "tipo",
      valores: (v) => [...v, { valor: "pregunta", etiqueta: "Pregunta" }],
      cambios: [{ accion: "agrega", valor: "pregunta", destino: null }],
      error: "lista_cerrada",
    },
    {
      nombre: "a new value with a key the list already has",
      lista: "gancho",
      valores: (v) => v,
      cambios: [{ accion: "agrega", valor: "escena", destino: null }],
      error: "valor_repetido",
    },
    {
      nombre: "an unknown operation",
      lista: "gancho",
      valores: (v) => v,
      cambios: [{ accion: "borra", valor: "escena", destino: null }],
      error: "cambios_invalidos",
    },
    {
      nombre: "an emotion without a valid group",
      lista: "emocion",
      valores: (v) => [...v, { valor: "ternura", etiqueta: "Ternura", grupo: "otro" }],
      cambios: [{ accion: "agrega", valor: "ternura", destino: null }],
      error: "valores_invalidos",
    },
  ]

  it.each(casos)("refuses $nombre with $error", async (caso) => {
    await como(comoConi, async (c) => {
      const red = caso.red ?? "todas"
      const v = await vigente(c, caso.lista, red)
      const error = await fallaCon(c, GUARDAR, [
        caso.lista,
        red,
        JSON.stringify(caso.valores(v.valores)),
        JSON.stringify(caso.cambios),
        "",
        0,
      ])
      expect([error.code, error.message]).toEqual(["22023", caso.error])
    })
  })

  it("refuses a list and network that do not go together", async () => {
    await como(comoConi, async (c) => {
      expect((await fallaCon(c, GUARDAR, ["dolor", "todas", "[]", "[]", "", 0])).message).toBe("lista_desconocida")
      expect((await fallaCon(c, GUARDAR, ["emocion", "linkedin", "[]", "[]", "", 0])).message).toBe("lista_desconocida")
    })
  })

  it("keeps the helpers and the batch's builders private", async () => {
    await como(comoConi, async (c) => {
      const privadas = [
        "select public.lista_valida('gancho', 'todas')",
        "select public.lista_marcas('dolor')",
        "select public.lista_tiene('[]'::jsonb, 'mito')",
        "select public.lista_activo('[]'::jsonb, 'mito')",
        "select public.lista_exigir('gancho', 'todas', false)",
        "select public.lista_validar('gancho', 'todas', '[]'::jsonb, '[]'::jsonb, '[]'::jsonb)",
        "select public.lista_fusionar('gancho', 'todas', 'mito', 'escena', 1, 'x')",
        "select public.lista_asignar('dolor', 'linkedin', array[]::uuid[], 'rrhh_tarde')",
        "select * from public.etiquetas_dudosas()",
        "select public.llenar_lote_de_etiquetas(gen_random_uuid(), current_date)",
      ]
      for (const sql of privadas) expect([sql, (await fallaCon(c, sql)).code]).toEqual([sql, "42501"])
    })
  })

  it("refuses an edit built on a draft that changed since, and takes one built on the draft as it is", async () => {
    await como(comoConi, async (c) => {
      const v = await vigente(c, "gancho")
      const sinMito = retirar(v.valores, "mito")
      const retiraMito: Cambio[] = [{ accion: "retira", valor: "mito", destino: null }]
      await guardar(c, "gancho", "todas", sinMito, retiraMito, "", 0)
      const primera = (await borrador(c, "gancho"))?.revision ?? 0
      expect(primera).toBeGreaterThan(0)
      const datos = (revision: number, cambios: Cambio[], valores: Valor[]) => [
        "gancho",
        "todas",
        JSON.stringify(valores),
        JSON.stringify(cambios),
        "",
        revision,
      ]
      const tambienEscena: Cambio[] = [...retiraMito, { accion: "retira", valor: "escena", destino: null }]
      const sinAmbos = retirar(sinMito, "escena")
      for (const revision of [0, primera + 1]) {
        const error = await fallaCon(c, GUARDAR, datos(revision, tambienEscena, sinAmbos))
        expect([error.code, error.message]).toEqual(["40001", "borrador_cambiado"])
      }
      // Emptying the draft from a stale read would drop what was saved meanwhile, too.
      expect((await fallaCon(c, GUARDAR, datos(0, [], v.valores))).message).toBe("borrador_cambiado")
      expect(await guardar(c, "gancho", "todas", sinAmbos, tambienEscena, "", primera)).toEqual(expect.any(Number))
      const despues = await borrador(c, "gancho")
      expect(despues?.cambios).toEqual(tambienEscena)
      expect(despues?.revision).not.toBe(primera)
    })
  })

  it("gives a draft created again after a discard a revision no earlier draft had", async () => {
    await como(comoConi, async (c) => {
      const v = await vigente(c, "gancho")
      const retiraMito: Cambio[] = [{ accion: "retira", valor: "mito", destino: null }]
      await guardar(c, "gancho", "todas", retirar(v.valores, "mito"), retiraMito)
      const vista = (await borrador(c, "gancho"))?.revision ?? 0
      await c.query(DESCARTAR, ["gancho", "todas"])
      await guardar(c, "gancho", "todas", retirar(v.valores, "escena"), [
        { accion: "retira", valor: "escena", destino: null },
      ])
      // A tab still showing the discarded draft never publishes the new one as if it were the one it showed.
      expect((await borrador(c, "gancho"))?.revision).not.toBe(vista)
      expect((await fallaCon(c, PUBLICAR_EN_REVISION, ["gancho", "todas", "Lo que vi", vista])).message).toBe(
        "borrador_cambiado",
      )
    })
  })

  it("refuses a stale tab after a value added in the draft is retired and another one is added", async () => {
    await como(comoConi, async (c) => {
      const v = await vigente(c, "dolor", "linkedin")
      const nuevo = (valor: string): Valor => ({ valor, etiqueta: valor })
      const retira: Cambio = { accion: "retira", valor: "rrhh_tarde", destino: null }
      const agrega = (valor: string): Cambio => ({ accion: "agrega", valor, destino: null })
      const sinRrhh = retirar(v.valores, "rrhh_tarde")
      await guardar(c, "dolor", "linkedin", [...sinRrhh, nuevo("uno_nuevo")], [retira, agrega("uno_nuevo")])
      const vista = (await borrador(c, "dolor", "linkedin"))?.revision ?? 0
      // Another tab retires the added value (its agrega goes) and adds another: two operations again.
      await guardar(c, "dolor", "linkedin", sinRrhh, [retira])
      await guardar(c, "dolor", "linkedin", [...sinRrhh, nuevo("otro_nuevo")], [retira, agrega("otro_nuevo")])
      expect((await borrador(c, "dolor", "linkedin"))?.cambios).toHaveLength(2)

      const conTercero: Cambio[] = [retira, agrega("otro_nuevo"), agrega("tercero")]
      const datos = ["dolor", "linkedin", JSON.stringify([...sinRrhh, nuevo("otro_nuevo"), nuevo("tercero")])]
      const guardado = await fallaCon(c, GUARDAR, [...datos, JSON.stringify(conTercero), "", vista])
      expect([guardado.code, guardado.message]).toEqual(["40001", "borrador_cambiado"])
      const publicado = await fallaCon(c, PUBLICAR_EN_REVISION, ["dolor", "linkedin", "Lo que vi", vista])
      expect([publicado.code, publicado.message]).toEqual(["40001", "borrador_cambiado"])
    })
  })

  it("refuses a stale tab after a value already edited in the draft is edited again", async () => {
    await como(comoConi, async (c) => {
      const v = await vigente(c, "gancho")
      const renombrar = (etiqueta: string) => v.valores.map((x) => (x.valor === "mito" ? { ...x, etiqueta } : x))
      const edita: Cambio[] = [{ accion: "edita", valor: "mito", destino: null }]
      await guardar(c, "gancho", "todas", renombrar("Mito uno"), edita)
      const vista = (await borrador(c, "gancho"))?.revision ?? 0
      // Another tab edits the same value again: still one operation.
      await guardar(c, "gancho", "todas", renombrar("Mito dos"), edita)
      expect((await borrador(c, "gancho"))?.cambios).toEqual(edita)

      const guardado = await fallaCon(c, GUARDAR, [
        "gancho",
        "todas",
        JSON.stringify(renombrar("Mito tres")),
        JSON.stringify(edita),
        "",
        vista,
      ])
      expect([guardado.code, guardado.message]).toEqual(["40001", "borrador_cambiado"])
      const publicado = await fallaCon(c, PUBLICAR_EN_REVISION, ["gancho", "todas", "Lo que vi", vista])
      expect([publicado.code, publicado.message]).toEqual(["40001", "borrador_cambiado"])
      expect((await vigente(c, "gancho")).id).toBe(v.id)
    })
  })

  it("refuses to publish a draft whose revision is not the one the screen showed", async () => {
    await como(comoConi, async (c) => {
      const v = await vigente(c, "gancho")
      const sinMito = retirar(v.valores, "mito")
      await guardar(c, "gancho", "todas", sinMito, [{ accion: "retira", valor: "mito", destino: null }], "", 0)
      const revision = (await borrador(c, "gancho"))?.revision ?? 0
      for (const otra of [0, revision + 1]) {
        const error = await fallaCon(c, PUBLICAR_EN_REVISION, ["gancho", "todas", "Lo que vi", otra])
        expect([otra, error.code, error.message]).toEqual([otra, "40001", "borrador_cambiado"])
      }
      expect((await vigente(c, "gancho")).id).toBe(v.id)
      await c.query(PUBLICAR_EN_REVISION, ["gancho", "todas", "Lo que vi", revision])
      expect((await vigente(c, "gancho")).motivo).toBe("Lo que vi")
    })
  })

  it("refuses to discard a draft whose revision is not the one the screen showed", async () => {
    await como(comoConi, async (c) => {
      const v = await vigente(c, "gancho")
      await guardar(c, "gancho", "todas", retirar(v.valores, "mito"), [
        { accion: "retira", valor: "mito", destino: null },
      ])
      const revision = (await borrador(c, "gancho"))?.revision ?? 0
      for (const otra of [0, revision + 1]) {
        const error = await fallaCon(c, DESCARTAR_EN_REVISION, ["gancho", "todas", otra])
        expect([otra, error.code, error.message]).toEqual([otra, "40001", "borrador_cambiado"])
      }
      expect(await borrador(c, "gancho")).not.toBeNull()
      await c.query(DESCARTAR_EN_REVISION, ["gancho", "todas", revision])
      expect(await borrador(c, "gancho")).toBeNull()
    })
  })

  it("reads a vigente value with an explicit null as the same value without it", async () => {
    await como(comoPostgres, async (c) => {
      await c.query(
        `update public.versiones_de_vocabulario
            set valores = (select jsonb_agg(case when e->>'valor' = 'escena'
                                                 then e || '{"descripcion": null}'::jsonb else e end order by o)
                             from jsonb_array_elements(valores) with ordinality x(e, o))
          where lista = 'gancho' and estado = 'vigente'`,
      )
      const v = await vigente(c, "gancho")
      expect(v.valores.find((x) => x.valor === "escena")).toHaveProperty("descripcion", null)
      await asumir(c, comoConi)
      // The app's shape: no null, so escena is untouched and needs no operation.
      const sinNulos = v.valores.map((x) =>
        Object.fromEntries(Object.entries(x).filter(([, valor]) => valor !== null)),
      ) as Valor[]
      expect(
        await guardar(c, "gancho", "todas", retirar(sinNulos, "mito"), [
          { accion: "retira", valor: "mito", destino: null },
        ]),
      ).toEqual(expect.any(Number))
      // A null stays accepted, and still needs its operation when the field really changes.
      const conDescripcion = retirar(v.valores, "mito").map((x) =>
        x.valor === "escena" ? { ...x, descripcion: "Una escena" } : x,
      )
      const error = await fallaCon(c, GUARDAR, [
        "gancho",
        "todas",
        JSON.stringify(conDescripcion),
        JSON.stringify([{ accion: "retira", valor: "mito", destino: null }]),
        "",
        (await borrador(c, "gancho"))?.revision ?? 0,
      ])
      expect(error.message).toBe("valores_invalidos")
    })
  })
})

describe("publicar_lista", () => {
  it("lets only Coni publish, and needs a draft and a motivo", async () => {
    await como(comoConi, async (c) => {
      expect((await fallaCon(c, PUBLICAR, ["gancho", "todas", "x"])).message).toBe("sin_borrador")
      const v = await vigente(c, "gancho")
      await guardar(c, "gancho", "todas", retirar(v.valores, "detras_de_escena"), [
        { accion: "retira", valor: "detras_de_escena", destino: null },
      ])
      expect((await fallaCon(c, PUBLICAR, ["gancho", "todas", "  "])).message).toBe("falta_motivo")
      await asumir(c, comoMantenedor)
      const error = await fallaCon(c, PUBLICAR, ["gancho", "todas", "x"])
      expect([error.code, error.message]).toEqual(["42501", "solo_coni_publica"])
      expect((await fallaCon(c, VOLVER, [v.id])).message).toBe("solo_coni_publica")
    })
  })

  it("swaps the versions and moves every fused mark of that list and network, logging each one", async () => {
    await como(comoPostgres, async (c) => {
      await aislar(c)
      const b = await base(c)
      const a = await idea(c, b)
      const problema = await marca(c, a, { marca: "problema", red: "linkedin", valor: "rrhh_tarde" })
      const solucion = await marca(c, a, { marca: "solucion", red: "linkedin", valor: "rrhh_tarde", certeza: "alta" })
      const otraRed = await marca(c, a, { marca: "problema", red: "instagram", valor: "techo_profesional" })
      const esperadas = await contar(
        c,
        "from public.afirmacion_marcas where marca in ('problema', 'solucion') and red = 'linkedin' and valor = 'rrhh_tarde'",
      )
      await asumir(c, comoConi)
      const antes = await vigente(c, "dolor", "linkedin")
      const id = await guardar(c, "dolor", "linkedin", retirar(antes.valores, "rrhh_tarde"), [
        { accion: "fusiona", valor: "rrhh_tarde", destino: "liderar_incertidumbre" },
      ])
      expect(await publicar(c, "dolor", "linkedin", "Son lo mismo")).toEqual([
        { accion: "fusiona", valor: "rrhh_tarde", destino: "liderar_incertidumbre", movidas: esperadas },
      ])
      const ahora = await vigente(c, "dolor", "linkedin")
      expect([ahora.id, ahora.motivo, ahora.aprobada_por, ahora.aprobada_en !== null]).toEqual([
        id,
        "Son lo mismo",
        CONI,
        true,
      ])
      expect(await borrador(c, "dolor", "linkedin")).toBeNull()

      await asumir(c, comoPostgres)
      const { rows: estado } = await c.query("select estado from public.versiones_de_vocabulario where id = $1", [
        antes.id,
      ])
      expect(estado).toEqual([{ estado: "anterior" }])
      const { rows: marcas } = await c.query(
        `select id, valor, version_id, certeza, origen from public.afirmacion_marcas
          where afirmacion_id = $1 order by marca, red`,
        [a],
      )
      expect(marcas).toEqual([
        { id: otraRed, valor: "techo_profesional", version_id: null, certeza: "media", origen: "extraccion" },
        { id: problema, valor: "liderar_incertidumbre", version_id: id, certeza: "media", origen: "extraccion" },
        { id: solucion, valor: "liderar_incertidumbre", version_id: id, certeza: "alta", origen: "extraccion" },
      ])
      const { rows: registro } = await c.query(
        `select campo, red, accion, antes, despues, por_que, certeza_antes, version_id, marca_id
           from public.correcciones_de_etiqueta where afirmacion_id = $1 order by campo`,
        [a],
      )
      const fila = { red: "linkedin", accion: "fusiona", antes: "rrhh_tarde", despues: "liderar_incertidumbre" }
      const porQue = "Fusión al publicar la lista dolor de linkedin"
      expect(registro).toEqual([
        { ...fila, campo: "problema", por_que: porQue, certeza_antes: "media", version_id: id, marca_id: problema },
        { ...fila, campo: "solucion", por_que: porQue, certeza_antes: "alta", version_id: id, marca_id: solucion },
      ])
    })
  })

  it("moves hook types, tipo and evidencia when their lists fuse", async () => {
    await como(comoPostgres, async (c) => {
      await aislar(c)
      const b = await base(c)
      const a = await idea(c, b, { tipo: "limite", evidencia: "testimonio" })
      await c.query(
        `insert into public.ganchos (afirmacion_id, frase_exacta, frase_sin_gancho, tipo, certeza, version_id, origen)
         select $1, 'Así se hizo.', 'Cómo se hizo.', 'detras_de_escena', 'media', id, 'extraccion'
           from public.versiones_de_vocabulario where lista = 'gancho' and estado = 'vigente'`,
        [a],
      )
      const fusiones = [
        ["gancho", "detras_de_escena", "escena", "from public.ganchos where tipo = 'detras_de_escena'"],
        ["tipo", "limite", "consejo", "from public.afirmaciones where tipo = 'limite'"],
        ["evidencia", "testimonio", "opinion", "from public.afirmaciones where evidencia = 'testimonio'"],
      ] as const
      const esperadas = []
      for (const [, , , desde] of fusiones) esperadas.push(await contar(c, desde))
      await asumir(c, comoConi)
      for (const [i, [lista, valor, destino]] of fusiones.entries()) {
        const v = await vigente(c, lista)
        await guardar(c, lista, "todas", retirar(v.valores, valor), [{ accion: "fusiona", valor, destino }])
        expect(await publicar(c, lista, "todas")).toEqual([
          { accion: "fusiona", valor, destino, movidas: esperadas[i] },
        ])
      }
      await asumir(c, comoPostgres)
      const { rows } = await c.query(
        `select a.tipo, a.evidencia, g.tipo as gancho,
                g.version_id = (select id from public.versiones_de_vocabulario
                                 where lista = 'gancho' and estado = 'vigente') as al_dia
           from public.afirmaciones a join public.ganchos g on g.afirmacion_id = a.id where a.id = $1`,
        [a],
      )
      expect(rows).toEqual([{ tipo: "consejo", evidencia: "opinion", gancho: "escena", al_dia: true }])
      const { rows: registro } = await c.query(
        `select campo, red, accion, antes, despues, certeza_antes from public.correcciones_de_etiqueta
          where afirmacion_id = $1 order by campo`,
        [a],
      )
      expect(registro).toEqual([
        {
          campo: "evidencia",
          red: "todas",
          accion: "fusiona",
          antes: "testimonio",
          despues: "opinion",
          certeza_antes: null,
        },
        { campo: "tipo", red: "todas", accion: "fusiona", antes: "limite", despues: "consejo", certeza_antes: null },
        {
          campo: "tipo_de_gancho",
          red: "todas",
          accion: "fusiona",
          antes: "detras_de_escena",
          despues: "escena",
          certeza_antes: "media",
        },
      ])
    })
  })

  it("keeps one mark when the claim already has the target in that field and network, logging every fused one", async () => {
    await como(comoPostgres, async (c) => {
      await aislar(c)
      const b = await base(c)
      const a = await idea(c, b)
      const conDestino = await marca(c, a, { marca: "problema", red: "linkedin", valor: "liderar_incertidumbre" })
      const repetida = await marca(c, a, { marca: "problema", red: "linkedin", valor: "rrhh_tarde", certeza: "baja" })
      const sola1 = await marca(c, a, { marca: "solucion", red: "linkedin", valor: "rrhh_tarde" })
      const sola2 = await marca(c, a, { marca: "solucion", red: "linkedin", valor: "rrhh_tarde" })
      const otraRed = await marca(c, a, { marca: "problema", red: "instagram", valor: "techo_profesional" })
      // The weekly batch points at the mark that goes: its item keeps its row, done (6c-2's on delete set null).
      await asumir(c, comoConi)
      expect((await lote(c)).map((f) => f.marca_id)).toEqual([repetida])
      await asumir(c, comoPostgres)
      const esperadas = await contar(
        c,
        "from public.afirmacion_marcas where marca in ('problema', 'solucion') and red = 'linkedin' and valor = 'rrhh_tarde'",
      )
      await asumir(c, comoConi)
      const antes = await vigente(c, "dolor", "linkedin")
      const id = await guardar(c, "dolor", "linkedin", retirar(antes.valores, "rrhh_tarde"), [
        { accion: "fusiona", valor: "rrhh_tarde", destino: "liderar_incertidumbre" },
      ])
      expect(await publicar(c, "dolor", "linkedin")).toEqual([
        { accion: "fusiona", valor: "rrhh_tarde", destino: "liderar_incertidumbre", movidas: esperadas },
      ])
      await asumir(c, comoPostgres)
      const { rows: marcas } = await c.query(
        "select id, marca, red, valor from public.afirmacion_marcas where afirmacion_id = $1 order by marca, red, id",
        [a],
      )
      const solaQueda = [sola1, sola2].sort()[0]
      expect(marcas).toEqual([
        { id: otraRed, marca: "problema", red: "instagram", valor: "techo_profesional" },
        { id: conDestino, marca: "problema", red: "linkedin", valor: "liderar_incertidumbre" },
        { id: solaQueda, marca: "solucion", red: "linkedin", valor: "liderar_incertidumbre" },
      ])
      const { rows: registro } = await c.query(
        `select campo, accion, antes, despues, version_id, marca_id from public.correcciones_de_etiqueta
          where afirmacion_id = $1 order by campo, marca_id`,
        [a],
      )
      const fila = { accion: "fusiona", antes: "rrhh_tarde", despues: "liderar_incertidumbre", version_id: id }
      expect(registro).toEqual([
        { ...fila, campo: "problema", marca_id: repetida },
        ...[sola1, sola2].sort().map((m) => ({ ...fila, campo: "solucion", marca_id: m })),
      ])
      const { rows: items } = await c.query(
        "select marca_id from public.lote_de_etiquetas_items where afirmacion_id = $1",
        [a],
      )
      expect(items).toEqual([{ marca_id: null }])
    })
  })

  it("keeps Coni's decision when the fused mark is hers and the claim's target mark is not", async () => {
    await como(comoPostgres, async (c) => {
      await aislar(c)
      const b = await base(c)
      const a = await idea(c, b)
      // problema: her fused mark against the extraction's target. solucion: both hers.
      const deExtraccion = await marca(c, a, { marca: "problema", red: "linkedin", valor: "liderar_incertidumbre" })
      const suya = await marca(c, a, { marca: "problema", red: "linkedin", valor: "rrhh_tarde", origen: "coni" })
      const suyaDestino = await marca(c, a, {
        marca: "solucion",
        red: "linkedin",
        valor: "liderar_incertidumbre",
        origen: "coni",
      })
      const suyaFusionada = await marca(c, a, {
        marca: "solucion",
        red: "linkedin",
        valor: "rrhh_tarde",
        origen: "coni",
      })
      await asumir(c, comoConi)
      const antes = await vigente(c, "dolor", "linkedin")
      const id = await guardar(c, "dolor", "linkedin", retirar(antes.valores, "rrhh_tarde"), [
        { accion: "fusiona", valor: "rrhh_tarde", destino: "liderar_incertidumbre" },
      ])
      const [movida] = await publicar(c, "dolor", "linkedin")
      expect(movida?.movidas).toBeGreaterThanOrEqual(2)
      await asumir(c, comoPostgres)
      const { rows: marcas } = await c.query(
        `select id, marca, valor, origen, version_id from public.afirmacion_marcas where afirmacion_id = $1
          order by marca, id`,
        [a],
      )
      expect(marcas).toEqual([
        { id: suya, marca: "problema", valor: "liderar_incertidumbre", origen: "coni", version_id: id },
        { id: suyaDestino, marca: "solucion", valor: "liderar_incertidumbre", origen: "coni", version_id: null },
      ])
      expect(marcas.map((m) => m.id)).not.toContain(deExtraccion)
      const { rows: registro } = await c.query(
        `select campo, accion, marca_id from public.correcciones_de_etiqueta where afirmacion_id = $1 order by campo`,
        [a],
      )
      expect(registro).toEqual([
        { campo: "problema", accion: "fusiona", marca_id: suya },
        { campo: "solucion", accion: "fusiona", marca_id: suyaFusionada },
      ])
    })
  })

  it("keeps a fused hook type in Coni's «Mis tipos», as its target, once and in her order", async () => {
    await como(comoPostgres, async (c) => {
      await c.query(
        "update public.ajustes set tipos_de_gancho_preferidos = array['mito', 'detras_de_escena', 'confesion', 'escena']",
      )
      await asumir(c, comoConi)
      const v = await vigente(c, "gancho")
      await guardar(c, "gancho", "todas", retirar(v.valores, "detras_de_escena"), [
        { accion: "fusiona", valor: "detras_de_escena", destino: "escena" },
      ])
      await publicar(c, "gancho", "todas")
      await asumir(c, comoPostgres)
      expect((await c.query("select tipos_de_gancho_preferidos as t from public.ajustes")).rows).toEqual([
        { t: ["mito", "escena", "confesion"] },
      ])
    })
  })

  it("logs fusions under their own action, which the log takes only with both values", async () => {
    await como(comoPostgres, async (c) => {
      await aislar(c)
      const b = await base(c)
      const a = await idea(c, b)
      const insertar = `insert into public.correcciones_de_etiqueta (afirmacion_id, campo, red, accion, antes, despues)
                        values ($1, 'tipo', 'todas', 'fusiona', $2, $3)`
      await c.query(insertar, [a, "limite", "consejo"])
      expect((await fallaCon(c, insertar, [a, null, "consejo"])).code).toBe("23514")
      expect((await fallaCon(c, insertar, [a, "limite", null])).code).toBe("23514")
      expect((await fallaCon(c, insertar.replace("'fusiona'", "'mueve'"), [a, "limite", "consejo"])).code).toBe("23514")
    })
  })

  it("keeps a doubtful mark pending in the week's batch after its value fuses: a fusion is not Coni's action", async () => {
    await como(comoPostgres, async (c) => {
      await aislar(c)
      const b = await base(c)
      const a = await idea(c, b)
      const m = await marca(c, a, { marca: "emocion", red: "linkedin", valor: "escepticismo", certeza: "baja" })
      await asumir(c, comoConi)
      expect((await lote(c)).map((f) => [f.marca_id, f.motivo, f.hecha])).toEqual([[m, "certeza_baja", false]])
      const v = await vigente(c, "emocion")
      await guardar(c, "emocion", "todas", retirar(v.valores, "escepticismo"), [
        { accion: "fusiona", valor: "escepticismo", destino: "confusion" },
      ])
      await publicar(c, "emocion", "todas")
      expect((await lote(c)).map((f) => [f.marca_id, f.motivo, f.hecha])).toEqual([[m, "certeza_baja", false]])
      await asumir(c, comoPostgres)
      expect(
        (await c.query("select valor, origen, certeza from public.afirmacion_marcas where id = $1", [m])).rows,
      ).toEqual([{ valor: "confusion", origen: "extraccion", certeza: "baja" }])
    })
  })

  it("keeps retired marks, puts them in the batch as retirado after otro, and 6c-1 refuses the retired value", async () => {
    await como(comoPostgres, async (c) => {
      await aislar(c)
      const b = await base(c)
      const deConi = await idea(c, b, { minutos: 0 })
      const retirada = await idea(c, b, { minutos: 1 })
      const traducida = await idea(c, b, { minutos: 2 })
      const conGancho = await idea(c, b, { minutos: 3 })
      const conOtro = await idea(c, b, { minutos: 4 })
      await marca(c, deConi, {
        marca: "emocion",
        red: "linkedin",
        valor: "escepticismo",
        origen: "coni",
        certeza: "alta",
      })
      const mRetirada = await marca(c, retirada, { marca: "emocion", red: "linkedin", valor: "escepticismo" })
      const mTraducida = await marca(c, traducida, {
        marca: "emocion",
        red: "instagram",
        valor: "escepticismo",
        origen: "traduccion",
      })
      await gancho(c, conGancho, "media")
      const mOtro = await marca(c, conOtro, { marca: "problema", red: "linkedin", valor: "otro", porQue: "Nada calza" })
      await asumir(c, comoConi)
      const v = await vigente(c, "emocion")
      await guardar(c, "emocion", "todas", retirar(v.valores, "escepticismo"), [
        { accion: "retira", valor: "escepticismo", destino: null },
      ])
      await publicar(c, "emocion", "todas")
      expect((await lote(c)).map((f) => [f.afirmacion_id, f.motivo, f.marca_id])).toEqual([
        [conOtro, "otro", mOtro],
        [retirada, "retirado", mRetirada],
        [traducida, "retirado", mTraducida],
        [conGancho, "gancho", null],
      ])
      const error = await fallaCon(
        c,
        "select public.corregir_etiqueta($1::uuid, 'emocion', 'linkedin', 'escepticismo', null, null, $2::uuid)",
        [retirada, mRetirada],
      )
      expect(error.message).toBe("valor_fuera_de_lista")
      await asumir(c, comoPostgres)
      const { rows } = await c.query("select valor, version_id from public.afirmacion_marcas where id = $1", [
        mRetirada,
      ])
      expect(rows).toEqual([{ valor: "escepticismo", version_id: null }])
    })
  })

  it("moves the marks chosen from Lo que no calzó to the new value when the list is published", async () => {
    await como(comoPostgres, async (c) => {
      await aislar(c)
      const b = await base(c)
      const a = await idea(c, b)
      const m1 = await marca(c, a, {
        marca: "problema",
        red: "instagram",
        valor: "otro",
        porQue: "Salud mental materna",
      })
      const m2 = await marca(c, a, {
        marca: "solucion",
        red: "instagram",
        valor: "otro",
        porQue: "Salud mental materna",
      })
      const decidida = await marca(c, a, {
        marca: "problema",
        red: "instagram",
        valor: "otro",
        porQue: "Ya la dejé en Otro",
        origen: "coni",
        certeza: "alta",
      })
      const otraRed = await marca(c, a, { marca: "problema", red: "linkedin", valor: "otro", porQue: "Otra red" })
      await asumir(c, comoConi)
      const v = await vigente(c, "dolor", "instagram")
      const id = await guardar(
        c,
        "dolor",
        "instagram",
        [...v.valores, { valor: "salud_mental_materna", etiqueta: "Salud mental materna" }],
        [{ accion: "agrega", valor: "salud_mental_materna", destino: null, marcas: [m1, m2, decidida, otraRed] }],
      )
      expect(await publicar(c, "dolor", "instagram")).toEqual([
        { accion: "agrega", valor: "salud_mental_materna", destino: null, movidas: 2 },
      ])
      await asumir(c, comoPostgres)
      const { rows } = await c.query(
        "select id, valor, origen, certeza, por_que from public.afirmacion_marcas where id = any($1::uuid[]) order by id",
        [[m1, m2, decidida, otraRed]],
      )
      const porId = new Map(rows.map((r) => [r.id, r]))
      expect(porId.get(m1)).toEqual({
        id: m1,
        valor: "salud_mental_materna",
        origen: "coni",
        certeza: "alta",
        por_que: null,
      })
      expect(porId.get(m2)?.valor).toBe("salud_mental_materna")
      expect(porId.get(decidida)?.valor).toBe("otro")
      expect(porId.get(otraRed)?.valor).toBe("otro")
      const { rows: registro } = await c.query(
        `select accion, antes, despues, version_id, marca_id from public.correcciones_de_etiqueta
          where afirmacion_id = $1 order by marca_id`,
        [a],
      )
      expect(registro).toEqual(
        [m1, m2].sort().map((m) => ({
          accion: "corrige",
          antes: "otro",
          despues: "salud_mental_materna",
          version_id: id,
          marca_id: m,
        })),
      )
    })
  })
})

describe("volver_a_version", () => {
  it("approves an older version again and leaves the fused tags where the fusion put them", async () => {
    await como(comoPostgres, async (c) => {
      await aislar(c)
      const b = await base(c)
      const a = await idea(c, b)
      const m = await marca(c, a, { marca: "publico", red: "instagram", valor: "se_reinventa" })
      await asumir(c, comoConi)
      const antes = await vigente(c, "publico", "instagram")
      const nueva = await guardar(c, "publico", "instagram", retirar(antes.valores, "se_reinventa"), [
        { accion: "fusiona", valor: "se_reinventa", destino: "se_descubre_tarde" },
      ])
      await publicar(c, "publico", "instagram")
      expect((await fallaCon(c, VOLVER, [nueva])).message).toBe("version_no_disponible")
      await c.query(VOLVER, [antes.id])
      const ahora = await vigente(c, "publico", "instagram")
      expect([ahora.id, ahora.aprobada_por]).toEqual([antes.id, CONI])
      await asumir(c, comoPostgres)
      expect((await c.query("select estado from public.versiones_de_vocabulario where id = $1", [nueva])).rows).toEqual(
        [{ estado: "anterior" }],
      )
      expect((await c.query("select valor, version_id from public.afirmacion_marcas where id = $1", [m])).rows).toEqual(
        [{ valor: "se_descubre_tarde", version_id: nueva }],
      )
    })
  })

  it("refuses to go back while the list has a draft", async () => {
    await como(comoConi, async (c) => {
      const antes = await vigente(c, "gancho")
      await guardar(c, "gancho", "todas", retirar(antes.valores, "mito"), [
        { accion: "retira", valor: "mito", destino: null },
      ])
      await publicar(c, "gancho", "todas")
      const ahora = await vigente(c, "gancho")
      await guardar(c, "gancho", "todas", retirar(ahora.valores, "escena"), [
        { accion: "retira", valor: "escena", destino: null },
      ])
      expect((await fallaCon(c, VOLVER, [antes.id])).message).toBe("hay_borrador")
    })
  })
})

describe("asignar_otro and confirmar_otros", () => {
  it("move otro marks to a vigente value as Coni's corrections, and confirm others as hers", async () => {
    await como(comoPostgres, async (c) => {
      await aislar(c)
      const b = await base(c)
      const a = await idea(c, b)
      const m1 = await marca(c, a, { marca: "problema", red: "instagram", valor: "otro", porQue: "Maternidad" })
      const m2 = await marca(c, a, { marca: "publico", red: "instagram", valor: "otro", porQue: "Madres" })
      const m3 = await marca(c, a, { marca: "emocion", red: "linkedin", valor: "otra", porQue: "Ternura" })
      await asumir(c, comoMantenedor)
      expect((await fallaCon(c, ASIGNAR, [[m1], "techo_profesional"])).message).toBe("solo_coni_corrige")
      expect((await fallaCon(c, CONFIRMAR_OTROS, [[m2]])).message).toBe("solo_coni_corrige")
      await asumir(c, comoConi)
      expect((await c.query(ASIGNAR, [[m1], "techo_profesional"])).rows).toEqual([{ n: 1 }])
      expect((await fallaCon(c, ASIGNAR, [[m1], "techo_profesional"])).message).toBe("no_es_otro")
      expect((await fallaCon(c, ASIGNAR, [[m2], "otro"])).message).toBe("valor_fuera_de_lista")
      expect((await c.query(CONFIRMAR_OTROS, [[m2, m3]])).rows).toEqual([{ n: 2 }])
      await asumir(c, comoPostgres)
      const { rows } = await c.query(
        "select id, valor, origen, certeza, por_que from public.afirmacion_marcas where afirmacion_id = $1",
        [a],
      )
      const porId = new Map(rows.map((r) => [r.id, r]))
      expect(porId.get(m1)).toEqual({
        id: m1,
        valor: "techo_profesional",
        origen: "coni",
        certeza: "alta",
        por_que: null,
      })
      expect(porId.get(m2)).toEqual({ id: m2, valor: "otro", origen: "coni", certeza: "alta", por_que: "Madres" })
      expect(porId.get(m3)).toEqual({ id: m3, valor: "otra", origen: "coni", certeza: "alta", por_que: "Ternura" })
      const { rows: registro } = await c.query(
        "select marca_id, accion, antes, despues from public.correcciones_de_etiqueta where afirmacion_id = $1",
        [a],
      )
      expect(new Map(registro.map((r) => [r.marca_id, [r.accion, r.antes, r.despues]]))).toEqual(
        new Map([
          [m1, ["corrige", "otro", "techo_profesional"]],
          [m2, ["confirma", "otro", "otro"]],
          [m3, ["confirma", "otra", "otra"]],
        ]),
      )
    })
  })
})

describe("usos_de_lista and lo_que_no_calzo", () => {
  it("count each value's tags and list the otro marks Coni has not decided", async () => {
    await como(comoPostgres, async (c) => {
      await aislar(c)
      const b = await base(c)
      const a = await idea(c, b, { minutos: 1 })
      const oculta = await idea(c, b, { minutos: 2, excluida: true })
      const mOtro = await marca(c, a, {
        marca: "problema",
        red: "linkedin",
        valor: "otro",
        porQue: "Salud mental materna",
      })
      await c.query("update public.afirmacion_marcas set frase = 'Depresión posparto' where id = $1", [mOtro])
      await marca(c, a, { marca: "emocion", red: "instagram", valor: "otra", porQue: "Ternura", origen: "coni" })
      await marca(c, oculta, { marca: "publico", red: "linkedin", valor: "otro", porQue: "Oculta" })
      await marca(c, a, { marca: "solucion", red: "linkedin", valor: "rrhh_tarde" })
      const esperadas = await contar(
        c,
        "from public.afirmacion_marcas where marca in ('problema', 'solucion') and red = 'linkedin' and valor = 'rrhh_tarde'",
      )
      await asumir(c, comoConi)
      const { rows: usos } = await c.query<{ valor: string; usos: number }>(
        "select valor, usos from public.usos_de_lista('dolor', 'linkedin')",
      )
      expect(usos.find((u) => u.valor === "rrhh_tarde")?.usos).toBe(esperadas)
      const { rows } = await c.query(
        "select marca_id, afirmacion_id, lista, red, marca, red_de_marca, frase, por_que, texto from public.lo_que_no_calzo()",
      )
      expect(rows).toEqual([
        {
          marca_id: mOtro,
          afirmacion_id: a,
          lista: "dolor",
          red: "linkedin",
          marca: "problema",
          red_de_marca: "linkedin",
          frase: "Depresión posparto",
          por_que: "Salud mental materna",
          texto: "Una idea",
        },
      ])
      await asumir(c, comoMantenedor)
      expect((await c.query("select marca_id from public.lo_que_no_calzo()")).rowCount).toBe(1)
      await asumir(c, comoOtra)
      expect((await fallaCon(c, "select * from public.lo_que_no_calzo()")).message).toBe("solo_coni_o_wav")
      expect((await fallaCon(c, "select * from public.usos_de_lista('gancho', 'todas')")).message).toBe(
        "solo_coni_o_wav",
      )
    })
  })
})
