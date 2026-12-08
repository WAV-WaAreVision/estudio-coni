import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { ZONA_DE_LA_BIBLIOTECA } from "@/lib/dominio/biblioteca/fechas"
import { lunesDeLaSemana } from "@/lib/dominio/metricas"
import { CONI, como, comoConi, comoMantenedor, comoOtra, fallaCon, pool } from "./db"
import { LUNES, limpiarTaller, sembrarCuatroTemas, sembrarPar, sugerencia, tema } from "./taller-siembra"

beforeEach(limpiarTaller)
afterEach(limpiarTaller)

const GUARDAR = "select public.guardar_sugerencias($1::jsonb) as n"

describe("taller_sugerencias", () => {
  it("stores a week's pair once, sorted, when two tabs save the same suggestions", async () => {
    const { impostor, tdah } = await sembrarPar()
    const lista = JSON.stringify([
      {
        temas: [tdah, impostor],
        razon: "Combinas seguido impostor con TDAH.",
        exploracion: false,
        origen: "aprendizaje",
        puntaje: 0.8,
      },
    ])
    await como(comoConi, async (c) => {
      expect((await c.query(GUARDAR, [lista])).rows[0].n).toBe(1)
      expect((await c.query(GUARDAR, [lista])).rows[0].n).toBe(0)
      const { rows } = await c.query("select temas, estado, exploracion from public.taller_sugerencias")
      expect(rows).toEqual([{ temas: [impostor, tdah].sort(), estado: "nueva", exploracion: false }])
    })
  })

  it("keeps the week's first set when a second tab saves a different set the same week", async () => {
    const { impostor, tdah, liderazgo, autocuidado } = await sembrarCuatroTemas()
    const primera = JSON.stringify([{ temas: [impostor, tdah], razon: "Primera pestaña." }])
    const segunda = JSON.stringify([{ temas: [liderazgo, autocuidado], razon: "Segunda pestaña." }])
    await como(comoConi, async (c) => {
      expect((await c.query(GUARDAR, [primera])).rows[0].n).toBe(1)
      expect((await c.query(GUARDAR, [segunda])).rows[0].n).toBe(0)
      const { rows } = await c.query("select razon from public.taller_sugerencias")
      expect(rows).toEqual([{ razon: "Primera pestaña." }])
    })
  })

  it("stores the suggestions under the current week in Santiago, whatever week the client believes", async () => {
    const { impostor, tdah } = await sembrarPar()
    const lista = JSON.stringify([{ temas: [impostor, tdah], razon: "r", semana: "2020-01-06" }])
    const lunes = lunesDeLaSemana(Date.now(), ZONA_DE_LA_BIBLIOTECA)
    await como(comoConi, async (c) => {
      await c.query(GUARDAR, [lista])
      const { rows } = await c.query("select semana::text as semana from public.taller_sugerencias")
      expect(rows).toEqual([{ semana: lunes }])
      expect((await c.query("select public.semana_del_taller()::text as s")).rows[0].s).toBe(lunes)
    })
  })

  it("stores every suggestion as learned, whatever origin the client sends", async () => {
    const { impostor, tdah } = await sembrarPar()
    const lista = JSON.stringify([{ temas: [impostor, tdah], razon: "r", origen: "vigilancia" }])
    await como(comoConi, async (c) => {
      await c.query(GUARDAR, [lista])
      expect((await c.query("select origen from public.taller_sugerencias")).rows).toEqual([{ origen: "aprendizaje" }])
    })
  })

  it("refuses the whole list when a pair has a merged or unknown topic, or is not two different topics", async () => {
    const { impostor, tdah } = await sembrarPar()
    const fusionado = await tema("Tema tres", 4, [{ slug: "mujeres-lideres", fuerza: "baja" }])
    await pool.query("update public.temas set fusionado_en = $1 where id = $2", [tdah, fusionado])
    const desconocido = "00000000-0000-4000-8000-000000000099"
    const pares = [
      [impostor, fusionado],
      [impostor, desconocido],
      [impostor, impostor],
      [impostor],
      [impostor, tdah, fusionado],
    ]
    for (const temas of pares) {
      const lista = JSON.stringify([
        { temas: [impostor, tdah], razon: "buena" },
        { temas, razon: "mala" },
      ])
      const error = await como(comoConi, (c) => fallaCon(c, GUARDAR, [lista]))
      expect({ temas, mensaje: error.message }).toEqual({ temas, mensaje: "sugerencias_invalidas" })
    }
    const { rows } = await pool.query("select count(*)::int as n from public.taller_sugerencias")
    expect(rows[0].n).toBe(0)
  })

  it("refuses the maintainer when she saves suggestions, and a direct insert from Coni", async () => {
    const { impostor, tdah } = await sembrarPar()
    const lista = JSON.stringify([{ temas: [impostor, tdah], razon: "r" }])
    const mantenedor = await como(comoMantenedor, (c) => fallaCon(c, GUARDAR, [lista]))
    expect(mantenedor.code).toBe("42501")
    const directo = await como(comoConi, (c) =>
      fallaCon(c, "insert into public.taller_sugerencias (semana, temas, razon) values ($1, $2, 'r')", [
        LUNES,
        [impostor, tdah].sort(),
      ]),
    )
    expect(directo.code).toBe("42501")
  })

  it("lets Coni and the maintainer read the suggestions and hides them from anyone else", async () => {
    const { impostor, tdah } = await sembrarPar()
    await sugerencia([impostor, tdah])
    const leer = "select count(*)::int as n from public.taller_sugerencias"
    expect((await como(comoConi, (c) => c.query(leer))).rows[0].n).toBe(1)
    expect((await como(comoMantenedor, (c) => c.query(leer))).rows[0].n).toBe(1)
    expect((await como(comoOtra, (c) => c.query(leer))).rows[0].n).toBe(0)
  })

  it("rejects a day that is not a Monday, a blank reason, a repeated topic and an unsorted pair", async () => {
    const { impostor, tdah } = await sembrarPar()
    const par = [impostor, tdah].sort()
    const insertar = "insert into public.taller_sugerencias (semana, temas, razon) values ($1, $2, $3)"
    const casos: unknown[][] = [
      ["2026-12-08", par, "r"],
      [LUNES, par, "  "],
      [LUNES, [impostor, impostor], "r"],
      [LUNES, [...par].reverse(), "r"],
    ]
    for (const params of casos) {
      const error = await como({ tipo: "postgres" }, (c) => fallaCon(c, insertar, params))
      expect(error.code).toBe("23514")
    }
  })

  it("keeps only the key and the unique week and pair as indexes: discards are read whole, not by an index", async () => {
    const { rows } = await pool.query(
      "select indexname from pg_indexes where schemaname = 'public' and tablename = 'taller_sugerencias' order by 1",
    )
    expect(rows.map((r) => r.indexname)).toEqual(["taller_sugerencias_pkey", "taller_sugerencias_semana_temas_key"])
  })

  it("marks a new suggestion descartada and refuses it once it is no longer new", async () => {
    const { impostor, tdah } = await sembrarPar()
    const id = await sugerencia([impostor, tdah])
    await como(comoConi, async (c) => {
      await c.query("select public.descartar_sugerencia($1)", [id])
      const { rows } = await c.query("select estado from public.taller_sugerencias where id = $1", [id])
      expect(rows[0].estado).toBe("descartada")
      const otra = await fallaCon(c, "select public.descartar_sugerencia($1)", [id])
      expect(otra.message).toBe("sugerencia_no_disponible")
    })
  })

  it("keeps a combination when its suggestion is deleted, and links only combinations proposed by a suggestion", async () => {
    const { impostor, tdah } = await sembrarPar()
    const id = await sugerencia([impostor, tdah], "combinada")
    const { rows } = await pool.query<{ id: string }>(
      `insert into public.combinaciones (temas, entrada, propuesta_por, sugerencia_id, creada_por)
       values ($1, 'sugerencia', 'sugerencia', $2, $3) returning id`,
      [[impostor, tdah], id, CONI],
    )
    await pool.query("delete from public.taller_sugerencias where id = $1", [id])
    const despues = await pool.query("select sugerencia_id, propuesta_por from public.combinaciones where id = $1", [
      rows[0]?.id,
    ])
    expect(despues.rows[0]).toEqual({ sugerencia_id: null, propuesta_por: "sugerencia" })
    const otra = await sugerencia([impostor, tdah], "nueva", "2026-12-14")
    const error = await como({ tipo: "postgres" }, (c) =>
      fallaCon(
        c,
        "insert into public.combinaciones (temas, entrada, sugerencia_id, creada_por) values ($1, 'taller', $2, $3)",
        [[impostor, tdah], otra, CONI],
      ),
    )
    expect(error.constraint).toBe("combinaciones_sugerencia_propuesta")
  })
})

describe("21b's functions: one signature each, closed to anonymous callers", () => {
  it("keeps exactly one pedir_combinacion in public", async () => {
    const { rows } = await pool.query(
      `select count(*)::int as n from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public' and p.proname = 'pedir_combinacion'`,
    )
    expect(rows[0].n).toBe(1)
  })

  it("refuses anon on every function 21b adds or changes", async () => {
    const firmas = [
      "public.pedir_combinacion(uuid[], text, uuid, uuid)",
      "public.guardar_sugerencias(jsonb)",
      "public.descartar_sugerencia(uuid)",
      "public.taller_pares(int)",
      "public.semana_del_taller()",
    ]
    for (const firma of firmas) {
      const { rows } = await pool.query("select has_function_privilege('anon', $1, 'execute') as puede", [firma])
      expect({ firma, puede: rows[0].puede }).toEqual({ firma, puede: false })
    }
  })
})
