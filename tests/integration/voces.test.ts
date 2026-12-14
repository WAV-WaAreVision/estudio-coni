import type pg from "pg"
import { afterAll, describe, expect, it } from "vitest"
import {
  asumir,
  CONI,
  como,
  comoConi,
  comoMantenedor,
  comoOtra,
  comoPostgres,
  comoServicio,
  fallaCon,
  pool,
} from "./db"

afterAll(() => pool.end())

type Cliente = pg.PoolClient

async function id(c: Cliente, sql: string, params: unknown[] = []): Promise<string> {
  const { rows } = await c.query<{ id: string }>(sql, params)
  const valor = rows[0]?.id
  if (!valor) throw new Error(`Sin id para: ${sql}`)
  return valor
}

const crearAutor = (c: Cliente, nombre: string) =>
  id(c, "insert into public.autores (nombre, tipo) values ($1, 'persona') returning id", [nombre])

const crearMaterial = (c: Cliente, autor: string) =>
  id(
    c,
    `insert into public.materiales (tipo, autor_id, texto_pegado, declaracion_sin_pacientes_en, subido_por)
     values ('audio', $1, 'hola', now(), $2) returning id`,
    [autor, CONI],
  )

interface Voz {
  etiqueta?: string
  rol?: string
  estado?: string
  autor?: string | null
}

const crearVoz = (c: Cliente, material: string, voz: Voz = {}) =>
  id(
    c,
    `insert into public.voces (material_id, etiqueta, rol, nombre_propuesto, certeza, autor_id, estado)
     values ($1, $2, $3, 'Expositor 1 de este material', 'media', $4, $5) returning id`,
    [material, voz.etiqueta ?? "speaker_0", voz.rol ?? "expositor", voz.autor ?? null, voz.estado ?? "propuesta"],
  )

const crearAfirmacion = (
  c: Cliente,
  material: string,
  autor: string | null,
  voz: string | null,
  extra: { tema?: string } = {},
) =>
  id(
    c,
    `insert into public.afirmaciones (material_id, autor_id, voz_id, tramo, ubicacion, texto, cita, tipo, evidencia, tema_id)
     values ($1, $2, $3, 0, '{"segundo": 1, "hablante": "speaker_0"}', 'Idea', 'cita', 'consejo', 'estudio', $4)
     returning id`,
    [material, autor, voz, extra.tema ?? null],
  )

/** The seeds go in as the database owner; the test then becomes the actor it checks. */
async function sembrar(c: Cliente): Promise<{ autor: string; otro: string; material: string; voz: string }> {
  await asumir(c, comoPostgres)
  const autor = await crearAutor(c, "Ana Voz")
  const otro = await crearAutor(c, "Luis Voz")
  const material = await crearMaterial(c, autor)
  const voz = await crearVoz(c, material)
  return { autor, otro, material, voz }
}

async function vozDe(c: Cliente, voz: string) {
  const { rows } = await c.query<{
    estado: string
    rol: string
    autor_id: string | null
    confirmada_en: Date | null
    afirmaciones: number
  }>("select estado, rol, autor_id, confirmada_en, afirmaciones from public.voces where id = $1", [voz])
  return rows[0]
}

async function autoresDe(c: Cliente, material: string): Promise<(string | null)[]> {
  const { rows } = await c.query<{ autor_id: string | null }>(
    "select autor_id from public.afirmaciones where material_id = $1 order by voz_id nulls first, id",
    [material],
  )
  return rows.map((fila) => fila.autor_id)
}

describe("voces", () => {
  it("lets Coni and the maintainer read voices and hides them from other members", async () => {
    await como(comoConi, async (c) => {
      await sembrar(c)
      for (const [sesion, filas] of [
        [comoConi, 1],
        [comoMantenedor, 1],
        [comoOtra, 0],
      ] as const) {
        await asumir(c, sesion)
        expect((await c.query("select 1 from public.voces")).rowCount).toBe(filas)
      }
    })
  })

  it("does not let members write voices directly and lets the service role", async () => {
    await como(comoConi, async (c) => {
      const { material, voz } = await sembrar(c)
      await asumir(c, comoConi)
      const insertar = await fallaCon(
        c,
        "insert into public.voces (material_id, etiqueta, rol, nombre_propuesto, certeza, estado) values ($1, 'x', 'expositor', 'X', 'baja', 'propuesta')",
        [material],
      )
      expect(insertar.code).toBe("42501")
      expect((await fallaCon(c, "update public.voces set rol = 'coni'")).code).toBe("42501")
      expect((await fallaCon(c, "delete from public.voces")).code).toBe("42501")
      await asumir(c, comoServicio)
      await c.query("update public.voces set nombre_propuesto = 'Ana' where id = $1", [voz])
    })
  })

  it("refuses confirmar_voz to the maintainer, another member and anon", async () => {
    for (const sesion of [comoMantenedor, comoOtra]) {
      await como(sesion, async (c) => {
        const error = await fallaCon(c, "select public.confirmar_voz(gen_random_uuid(), null, 'publico')")
        expect(error).toMatchObject({ code: "42501", message: "solo_coni" })
      })
    }
    await como(comoConi, async (c) => {
      await c.query("set local role anon")
      const error = await fallaCon(c, "select public.confirmar_voz(gen_random_uuid(), null, 'publico')")
      expect(error.code).toBe("42501")
    })
  })

  it("rejects a confirmed voice without author unless it is the audience", async () => {
    await como(comoPostgres, async (c) => {
      const autor = await crearAutor(c, "Ana Voz")
      const material = await crearMaterial(c, autor)
      const error = await fallaCon(
        c,
        "insert into public.voces (material_id, etiqueta, rol, nombre_propuesto, certeza, estado) values ($1, 's', 'expositor', 'X', 'alta', 'confirmada')",
        [material],
      )
      expect(error.code).toBe("23514")
      await crearVoz(c, material, { etiqueta: "publico", rol: "publico", estado: "confirmada" })
    })
  })

  it("moves only the claims without a voice when the material's author changes", async () => {
    await como(comoConi, async (c) => {
      const { autor, otro, material, voz } = await sembrar(c)
      await c.query("update public.voces set autor_id = $2, estado = 'confirmada' where id = $1", [voz, autor])
      await crearAfirmacion(c, material, autor, null)
      await crearAfirmacion(c, material, autor, voz)
      await c.query("update public.materiales set autor_id = $2 where id = $1", [material, otro])
      expect(await autoresDe(c, material)).toEqual([otro, autor])
    })
  })

  it("confirms a voice with its author and role and gives its claims that author", async () => {
    await como(comoConi, async (c) => {
      const { autor, otro, material, voz } = await sembrar(c)
      await crearAfirmacion(c, material, autor, null)
      await crearAfirmacion(c, material, null, voz)
      await asumir(c, comoConi)
      await c.query("select public.confirmar_voz($1, $2, 'moderador')", [voz, otro])
      expect(await vozDe(c, voz)).toMatchObject({ estado: "confirmada", rol: "moderador", autor_id: otro })
      expect((await vozDe(c, voz))?.confirmada_en).toBeInstanceOf(Date)
      expect(await autoresDe(c, material)).toEqual([autor, otro])
    })
  })

  it("confirms the audience keeping its claims without author, and gives them back to a person later", async () => {
    await como(comoConi, async (c) => {
      const { autor, otro, material, voz } = await sembrar(c)
      await crearAfirmacion(c, material, autor, null)
      await crearAfirmacion(c, material, null, voz)
      await asumir(c, comoConi)
      await c.query("select public.confirmar_voz($1, $2, 'expositor')", [voz, otro])
      await c.query("select public.confirmar_voz($1, null, 'publico')", [voz])
      expect(await vozDe(c, voz)).toMatchObject({ estado: "confirmada", rol: "publico", autor_id: null })
      expect(await autoresDe(c, material)).toEqual([autor, null])
      await c.query("select public.confirmar_voz($1, $2, 'moderador')", [voz, otro])
      expect(await autoresDe(c, material)).toEqual([autor, otro])
    })
  })

  it("asks for an author, a known voice and a known author", async () => {
    await como(comoConi, async (c) => {
      const { voz } = await sembrar(c)
      await asumir(c, comoConi)
      expect(await fallaCon(c, "select public.confirmar_voz($1, null, 'expositor')", [voz])).toMatchObject({
        code: "22023",
        message: "autor_requerido",
      })
      expect(await fallaCon(c, "select public.confirmar_voz(gen_random_uuid(), null, 'publico')")).toMatchObject({
        code: "P0002",
        message: "voz_no_existe",
      })
      expect(await fallaCon(c, "select public.confirmar_voz($1, gen_random_uuid(), 'expositor')", [voz])).toMatchObject(
        { code: "P0002", message: "autor_no_existe" },
      )
    })
  })

  it("treats the voice of a material marked for deletion as gone", async () => {
    await como(comoConi, async (c) => {
      const { autor, material, voz } = await sembrar(c)
      await c.query("update public.materiales set borrar_desde = now() where id = $1", [material])
      await asumir(c, comoConi)
      expect(await fallaCon(c, "select public.confirmar_voz($1, $2, 'expositor')", [voz, autor])).toMatchObject({
        code: "P0002",
        message: "voz_no_existe",
      })
    })
  })

  it("leaves a claim with no author out of the engine and the backing", async () => {
    await como(comoPostgres, async (c) => {
      const autor = await crearAutor(c, "Ana Voz")
      const material = await crearMaterial(c, autor)
      const voz = await crearVoz(c, material)
      const tema = await id(
        c,
        "insert into public.temas (nombre, descripcion, centroide) values ('Voces', 'd', array_fill(0.01, array[1024])::extensions.vector) returning id",
      )
      const conAutor = await crearAfirmacion(c, material, autor, null, { tema })
      const sinAutor = await crearAfirmacion(c, material, null, voz, { tema })
      const motor = await c.query<{ id: string }>("select id from public.motor_afirmaciones_de_tema($1, 10)", [tema])
      expect(motor.rows.map((fila) => fila.id)).toEqual([conAutor])

      const teoria = await id(
        c,
        "insert into public.teorias (titulo, tesis, origen, temas) values ('T', 'Tesis', 'motor', array[$1]::uuid[]) returning id",
        [tema],
      )
      const idea = await id(
        c,
        `insert into public.ideas (pilar, gancho, formato, fuerza, estado, origen, teoria_id)
         values ('bienestar-e-impacto', 'G', 'Carrusel', 'alta', 'idea', 'motor', $1) returning id`,
        [teoria],
      )
      await c.query(
        "insert into public.teoria_afirmaciones (teoria_id, afirmacion_id, aporte) values ($1, $2, 'a'), ($1, $3, 'b')",
        [teoria, conAutor, sinAutor],
      )
      const { rows } = await c.query<{ r: { afirmaciones: { id: string }[] } }>(
        "select public.respaldo_de_idea($1, 10) as r",
        [idea],
      )
      expect(rows[0]?.r.afirmaciones.map((a) => a.id)).toEqual([conAutor])
    })
  })

  it("leaves a claim with no author out of the topic counts", async () => {
    await como(comoPostgres, async (c) => {
      const autor = await crearAutor(c, "Ana Voz")
      const material = await crearMaterial(c, autor)
      const voz = await crearVoz(c, material)
      const tema = await id(
        c,
        "insert into public.temas (nombre, descripcion, centroide) values ('Voces', 'd', array_fill(0.01, array[1024])::extensions.vector) returning id",
      )
      await crearAfirmacion(c, material, autor, null, { tema })
      await crearAfirmacion(c, material, null, voz, { tema })
      const { rows } = await c.query(
        "select afirmaciones, autores, evidencia from public.temas_resumen where id = $1",
        [tema],
      )
      expect(rows).toEqual([{ afirmaciones: 1, autores: 1, evidencia: { estudio: 1 } }])
    })
  })

  it("leaves a claim with no author out of the hooks library and the workshop counts", async () => {
    await como(comoPostgres, async (c) => {
      const autor = await crearAutor(c, "Ana Voz")
      const material = await crearMaterial(c, autor)
      const voz = await crearVoz(c, material)
      const tema = await id(
        c,
        "insert into public.temas (nombre, descripcion, centroide) values ('Voces', 'd', array_fill(0.01, array[1024])::extensions.vector) returning id",
      )
      const conAutor = await crearAfirmacion(c, material, autor, null, { tema })
      const sinAutor = await crearAfirmacion(c, material, null, voz, { tema })
      await c.query("update public.afirmaciones set gancho = 'Un gancho' where id = any($1::uuid[])", [
        [conAutor, sinAutor],
      ])
      const ganchos = await c.query("select afirmacion_id from public.biblioteca_de_ganchos where material_id = $1", [
        material,
      ])
      expect(ganchos.rows).toEqual([{ afirmacion_id: conAutor }])
      const comun = await c.query("select public.taller_comun(array[$1::uuid]) -> 'afirmaciones' as a", [tema])
      expect(comun.rows[0]?.a).toEqual({ total: 1, fuertes: 1, autores: 1 })
    })
  })

  it("gives the claims of a material the authors their voices hold now, at the end of processing", async () => {
    await como(comoPostgres, async (c) => {
      const autor = await crearAutor(c, "Ana Voz")
      const otro = await crearAutor(c, "Luis Voz")
      const material = await crearMaterial(c, autor)
      const confirmada = await crearVoz(c, material, { etiqueta: "speaker_0", estado: "confirmada", autor: otro })
      const publico = await crearVoz(c, material, { etiqueta: "speaker_1", rol: "publico", estado: "confirmada" })
      const propuesta = await crearVoz(c, material, { etiqueta: "speaker_2" })
      // Written with what processing read before Coni's change: stale authors.
      await crearAfirmacion(c, material, null, confirmada)
      await crearAfirmacion(c, material, autor, publico)
      await crearAfirmacion(c, material, autor, propuesta)
      const sinVoz = await crearAfirmacion(c, material, autor, null)
      await asumir(c, comoServicio)
      await c.query("select public.contar_afirmaciones_de_voces($1)", [material])
      await asumir(c, comoPostgres)
      const { rows } = await c.query(
        "select voz_id, autor_id from public.afirmaciones where material_id = $1 order by voz_id nulls last",
        [material],
      )
      expect(new Map(rows.map((r) => [r.voz_id, r.autor_id]))).toEqual(
        new Map([
          [confirmada, otro],
          [publico, null],
          [propuesta, null],
          [null, autor],
        ]),
      )
      expect(sinVoz).toBeTruthy()
    })
  })

  it("matches a typed name to a visible author, exact name first, never one marked for deletion", async () => {
    await como(comoPostgres, async (c) => {
      const autor = await crearAutor(c, "Mesa")
      const material = await crearMaterial(c, autor)
      const marcada = await crearAutor(c, "Paula Díaz")
      await c.query("update public.autores set borrar_desde = now() where id = $1", [marcada])
      const porAlias = await crearAutor(c, "Paulina Díaz Soto")
      await c.query("update public.autores set alias = array['Ana Ruiz'] where id = $1", [porAlias])
      const exacta = await crearAutor(c, "Ana Ruiz")
      await asumir(c, comoServicio)
      const voz = (etiqueta: string, crear: string) => ({
        etiqueta,
        rol: "expositor",
        nombre_propuesto: crear,
        frase: null,
        frase_segundo: null,
        certeza: "alta",
        estado: "confirmada",
        autor_id: null,
        crear,
      })
      const { rows } = await c.query(
        "select etiqueta, autor_id, estado from public.guardar_voces($1, $2::jsonb) order by etiqueta",
        [material, JSON.stringify([voz("speaker_0", "paula diaz"), voz("speaker_1", "ANA RUIZ")])],
      )
      expect(rows).toEqual([
        { etiqueta: "speaker_0", autor_id: null, estado: "propuesta" },
        { etiqueta: "speaker_1", autor_id: exacta, estado: "confirmada" },
      ])
    })
  })

  it("writes where a voice's name came from and when the voice is first heard, which Coni cannot change", async () => {
    await como(comoPostgres, async (c) => {
      const autor = await crearAutor(c, "Mesa")
      const material = await crearMaterial(c, autor)
      await asumir(c, comoServicio)
      const voz = (etiqueta: string, origen: string | null, segundo: number | null) => ({
        etiqueta,
        rol: "expositor",
        nombre_propuesto: "Vaile Wright",
        frase: null,
        frase_segundo: null,
        certeza: "media",
        estado: "propuesta",
        autor_id: null,
        crear: null,
        origen_del_nombre: origen,
        primer_segundo: segundo,
      })
      await c.query("select public.guardar_voces($1, $2::jsonb)", [
        material,
        JSON.stringify([voz("Hablante 1", "pantalla", 1250.6), voz("Hablante 2", null, null)]),
      ])
      const { rows } = await c.query(
        "select etiqueta, origen_del_nombre, primer_segundo from public.voces where material_id = $1 order by etiqueta",
        [material],
      )
      expect(rows).toEqual([
        { etiqueta: "Hablante 1", origen_del_nombre: "pantalla", primer_segundo: 1251 },
        { etiqueta: "Hablante 2", origen_del_nombre: null, primer_segundo: null },
      ])
      const invalido = await fallaCon(c, "select public.guardar_voces($1, $2::jsonb)", [
        material,
        JSON.stringify([voz("Hablante 1", "inventado", 3)]),
      ])
      expect(invalido.code).toBe("23514")
    })
    await como(comoConi, async (c) => {
      const { voz } = await sembrar(c)
      await asumir(c, comoConi)
      const sinPermiso = await fallaCon(
        c,
        "update public.voces set origen_del_nombre = 'dicho', primer_segundo = 0 where id = $1",
        [voz],
      )
      expect(sinPermiso.code).toBe("42501")
    })
  })

  it("writes a voice name taken from the video description (#166)", async () => {
    await como(comoPostgres, async (c) => {
      const autor = await crearAutor(c, "Mesa")
      const material = await crearMaterial(c, autor)
      await asumir(c, comoServicio)
      await c.query("select public.guardar_voces($1, $2::jsonb)", [
        material,
        JSON.stringify([
          {
            etiqueta: "Hablante 1",
            rol: "expositor",
            nombre_propuesto: "H. Andrew Schwartz",
            frase: null,
            frase_segundo: null,
            certeza: "alta",
            estado: "propuesta",
            autor_id: null,
            crear: null,
            origen_del_nombre: "descripcion",
            primer_segundo: 20,
          },
        ]),
      ])
      const { rows } = await c.query(
        "select etiqueta, origen_del_nombre, primer_segundo from public.voces where material_id = $1",
        [material],
      )
      expect(rows).toEqual([{ etiqueta: "Hablante 1", origen_del_nombre: "descripcion", primer_segundo: 20 }])
    })
  })

  it("moves voices to the destination when two authors merge", async () => {
    await como(comoConi, async (c) => {
      const { autor, otro, material, voz } = await sembrar(c)
      await c.query("update public.voces set autor_id = $2, estado = 'confirmada' where id = $1", [voz, otro])
      await crearAfirmacion(c, material, otro, voz)
      await asumir(c, comoConi)
      await c.query("select public.fusionar_autores($1, $2)", [otro, autor])
      expect(await vozDe(c, voz)).toMatchObject({ estado: "confirmada", autor_id: autor })
      expect(await autoresDe(c, material)).toEqual([autor])
    })
  })

  it("returns a voice to proposed when its author is deleted", async () => {
    await como(comoConi, async (c) => {
      const { otro, voz } = await sembrar(c)
      await c.query(
        "update public.voces set autor_id = $2, estado = 'confirmada', confirmada_en = now() where id = $1",
        [voz, otro],
      )
      await asumir(c, comoConi)
      await c.query("select public.borrar_autor($1)", [otro])
      expect(await vozDe(c, voz)).toMatchObject({ estado: "propuesta", autor_id: null, confirmada_en: null })
    })
  })

  it("keeps an author that still has claims in a voice", async () => {
    await como(comoConi, async (c) => {
      const { otro, material, voz } = await sembrar(c)
      await c.query("update public.voces set autor_id = $2, estado = 'confirmada' where id = $1", [voz, otro])
      await crearAfirmacion(c, material, otro, voz)
      await asumir(c, comoConi)
      expect(await fallaCon(c, "select public.borrar_autor($1)", [otro])).toMatchObject({
        message: "autor_con_materiales",
      })
    })
  })

  it("audits voices", async () => {
    await como(comoConi, async (c) => {
      // The local log holds millions of rows: only the ones written after this point are read (primary key).
      const antes = await c.query<{ id: string }>("select coalesce(max(id), 0) as id from public.eventos")
      const { voz } = await sembrar(c)
      const { rows } = await c.query(
        "select 1 from public.eventos where id > $1 and tabla = 'voces' and datos ->> 'id' = $2",
        [antes.rows[0]?.id, voz],
      )
      expect(rows.length).toBe(1)
    })
  })
})
