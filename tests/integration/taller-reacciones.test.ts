import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { como, comoConi, fallaCon, pool } from "./db"
import { limpiarTaller, sembrarPar } from "./taller-siembra"

beforeEach(limpiarTaller)
afterEach(limpiarTaller)

/** A ready round with one visible option backed by two claims, written as the task would. */
async function opcionLista(): Promise<{ opcion: string; afirmaciones: string[]; combinacion: string }> {
  const { impostor, tdah, afirmaciones } = await sembrarPar()
  const { rows: c } = await pool.query<{ id: string }>(
    "insert into public.combinaciones (temas, entrada, creada_por) values ($1, 'temas', 'c0000000-0000-4000-8000-000000000001') returning id",
    [[impostor, tdah]],
  )
  const combinacion = c[0]?.id ?? ""
  const { rows: r } = await pool.query<{ id: string }>(
    "insert into public.rondas_taller (combinacion_id, numero, estado, terminada_en) values ($1, 1, 'lista', now()) returning id",
    [combinacion],
  )
  const { rows: o } = await pool.query<{ id: string }>(
    `insert into public.opciones_taller
       (ronda_id, orden, enfoque, red, formato, pilar, nivel_evidencia, gancho, desarrollo, visible)
     values ($1, 1, 'mito_y_evidencia', 'instagram', 'reel', 'game-over-impostora', 'medio',
             'No eres un fraude: tu cerebro funciona distinto', 'Desarrollo de la opción', true) returning id`,
    [r[0]?.id],
  )
  const opcion = o[0]?.id ?? ""
  for (const a of afirmaciones.slice(0, 2)) {
    await pool.query(
      "insert into public.opcion_afirmaciones (opcion_id, afirmacion_id, aporte) values ($1, $2, 'aporta')",
      [opcion, a],
    )
  }
  return { opcion, afirmaciones, combinacion }
}

const reaccionar = (opcion: string, reaccion: string, motivo: string | null, gancho: string | null) =>
  como(comoConi, async (c) => {
    const { rows } = await c.query("select public.reaccionar_opcion($1, $2, $3, $4) as idea", [
      opcion,
      reaccion,
      motivo,
      gancho,
    ])
    await c.query("commit")
    await c.query("begin")
    return rows[0].idea as string | null
  })

describe("reactions in the Taller", () => {
  it("handles «Guardar» when Coni edits the hook: a theory and a pinned idea with origen taller and support", async () => {
    const { opcion, combinacion } = await opcionLista()
    const idea = await reaccionar(opcion, "guardada", null, "Mi gancho editado")
    const { rows } = await pool.query(
      `select i.origen, i.gancho, i.tema, i.formato, i.fuerza, i.pilar, i.combinacion_id, i.fijada_en is not null as fijada,
              t.origen as origen_teoria, (select count(*)::int from public.teoria_afirmaciones ta where ta.teoria_id = t.id) as respaldo,
              o.reaccion, o.idea_id, o.gancho as gancho_de_claude
         from public.ideas i join public.teorias t on t.id = i.teoria_id
         join public.opciones_taller o on o.idea_id = i.id
        where i.id = $1`,
      [idea],
    )
    expect(rows[0]).toMatchObject({
      origen: "taller",
      gancho: "Mi gancho editado",
      tema: "Síndrome del impostor + TDAH en adultas",
      formato: "Mito y evidencia",
      fuerza: "media",
      pilar: "game-over-impostora",
      combinacion_id: combinacion,
      fijada: true,
      origen_teoria: "taller",
      respaldo: 2,
      reaccion: "guardada",
      gancho_de_claude: "No eres un fraude: tu cerebro funciona distinto",
    })
  })

  it("handles «Descartar» when the reason is one of the five, and refuses it without one", async () => {
    const { opcion } = await opcionLista()
    const sin = await como(comoConi, (c) =>
      fallaCon(c, "select public.reaccionar_opcion($1, 'descartada', null, null)", [opcion]),
    )
    expect(sin.message).toBe("motivo_invalido")
    await reaccionar(opcion, "descartada", "no_es_mi_tono", null)
    const { rows } = await pool.query(
      "select reaccion, motivo_descarte, idea_id from public.opciones_taller where id = $1",
      [opcion],
    )
    expect(rows[0]).toEqual({ reaccion: "descartada", motivo_descarte: "no_es_mi_tono", idea_id: null })
  })

  it("refuses a second reaction when the option already has one", async () => {
    const { opcion } = await opcionLista()
    await reaccionar(opcion, "descartada", "debil", null)
    const otra = await como(comoConi, (c) =>
      fallaCon(c, "select public.reaccionar_opcion($1, 'guardada', null, null)", [opcion]),
    )
    expect(otra.message).toBe("opcion_no_disponible")
  })

  it("handles «Deshacer» within the window: the idea and its theory are gone and the option is open again", async () => {
    const { opcion } = await opcionLista()
    const idea = await reaccionar(opcion, "guardada", null, null)
    await como(comoConi, (c) =>
      c
        .query("select public.deshacer_reaccion($1)", [opcion])
        .then(() => c.query("commit"))
        .then(() => c.query("begin")),
    )
    const { rows } = await pool.query(
      "select (select count(*)::int from public.ideas where id = $2) as ideas, reaccion, idea_id from public.opciones_taller where id = $1",
      [opcion, idea],
    )
    expect(rows[0]).toEqual({ ideas: 0, reaccion: null, idea_id: null })
    expect((await pool.query("select count(*)::int as n from public.teorias where origen = 'taller'")).rows[0].n).toBe(
      0,
    )
  })

  it("refuses «Deshacer» when more than 20 seconds have passed", async () => {
    const { opcion } = await opcionLista()
    await reaccionar(opcion, "descartada", "repetida", null)
    await pool.query("update public.opciones_taller set reaccionada_en = now() - interval '21 seconds' where id = $1", [
      opcion,
    ])
    const tarde = await como(comoConi, (c) => fallaCon(c, "select public.deshacer_reaccion($1)", [opcion]))
    expect(tarde.message).toBe("fuera_de_plazo")
  })

  it("handles the bank's support when the idea comes from the Taller", async () => {
    const { opcion } = await opcionLista()
    const idea = await reaccionar(opcion, "guardada", null, null)
    const { rows } = await pool.query("select public.respaldo_de_idea($1, 8) as r", [idea])
    expect(rows[0].r.afirmaciones).toHaveLength(2)
    expect(rows[0].r.teoria.titulo).toBe("No eres un fraude: tu cerebro funciona distinto")
  })
})
