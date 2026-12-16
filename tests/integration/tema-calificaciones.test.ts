import type pg from "pg"
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest"
import { asumir, como, comoConi, comoMantenedor, comoOtra, comoPostgres, comoServicio, fallaCon, pool } from "./db"
import { escenaDeFusion, limpiarFusiones, propuesta, tema, vec } from "./fusiones-comun"

afterAll(() => pool.end())
beforeEach(limpiarFusiones)
afterEach(limpiarFusiones)

const calificar = (c: pg.PoolClient, temaId: string, red: string, nivel: string) =>
  c.query("select public.calificar_tema($1, $2, $3)", [temaId, red, nivel])

async function historial(c: pg.PoolClient, temaId: string, red: string): Promise<string[]> {
  await asumir(c, comoPostgres)
  const { rows } = await c.query<{ nivel: string; origen: string }>(
    "select nivel, origen from public.tema_calificaciones where tema_id = $1 and red = $2 order by creada_en, id",
    [temaId, red],
  )
  return rows.map((r) => `${r.nivel}:${r.origen}`)
}

async function vigente(c: pg.PoolClient, temaId: string, red: string): Promise<string | null> {
  await asumir(c, comoPostgres)
  const { rows } = await c.query<{ nivel: string }>(
    "select nivel from public.tema_interes_vigente where tema_id = $1 and red = $2",
    [temaId, red],
  )
  return rows[0]?.nivel ?? null
}

describe("calificar_tema", () => {
  it("keeps every tap as history and the view shows the latest level per network", async () => {
    const t = await tema("Carga mental", vec({ 0: 1 }))
    await como(comoConi, async (c) => {
      await calificar(c, t, "linkedin", "alto")
      await calificar(c, t, "linkedin", "bajo")
      await calificar(c, t, "instagram", "medio")
      expect(await historial(c, t, "linkedin")).toEqual(["alto:temas", "bajo:temas"])
      expect(await vigente(c, t, "linkedin")).toBe("bajo")
      expect(await vigente(c, t, "instagram")).toBe("medio")
    })
  })

  it("writes nothing when she taps the level she already has, also «sin» with no rating", async () => {
    const t = await tema("Carga mental", vec({ 0: 1 }))
    await como(comoConi, async (c) => {
      await calificar(c, t, "linkedin", "sin")
      await calificar(c, t, "linkedin", "medio")
      await asumir(c, comoConi)
      await calificar(c, t, "linkedin", "medio")
      expect(await historial(c, t, "linkedin")).toEqual(["medio:temas"])
    })
  })

  it("removes a rating with a «sin» row the view leaves out", async () => {
    const t = await tema("Carga mental", vec({ 0: 1 }))
    await como(comoConi, async (c) => {
      await calificar(c, t, "linkedin", "alto")
      await calificar(c, t, "linkedin", "sin")
      expect(await historial(c, t, "linkedin")).toEqual(["alto:temas", "sin:temas"])
      expect(await vigente(c, t, "linkedin")).toBeNull()
    })
  })

  it("is only Coni's: WAV and another account are refused with solo_coni", async () => {
    const t = await tema("Carga mental", vec({ 0: 1 }))
    for (const sesion of [comoMantenedor, comoOtra]) {
      await como(sesion, async (c) => {
        const error = await fallaCon(c, "select public.calificar_tema($1, 'linkedin', 'alto')", [t])
        expect([error.code, error.message]).toEqual(["42501", "solo_coni"])
      })
    }
  })

  it("refuses a merged or missing topic with tema_no_disponible, and values outside the checks", async () => {
    const ganador = await tema("Ganador", vec({ 0: 1 }))
    const fusionado = await tema("Fusionado", vec({ 0: 1 }), { fusionado: ganador })
    await como(comoConi, async (c) => {
      for (const id of [fusionado, "00000000-0000-4000-8000-000000000000"]) {
        const error = await fallaCon(c, "select public.calificar_tema($1, 'linkedin', 'alto')", [id])
        expect([error.code, error.message]).toEqual(["P0002", "tema_no_disponible"])
      }
      expect((await fallaCon(c, "select public.calificar_tema($1, 'tiktok', 'alto')", [ganador])).message).toBe(
        "red_invalida",
      )
      expect((await fallaCon(c, "select public.calificar_tema($1, 'linkedin', 'mucho')", [ganador])).message).toBe(
        "nivel_invalido",
      )
    })
  })

  it("lets Coni and WAV read, never write directly; the view hides merged topics", async () => {
    const vivo = await tema("Vivo", vec({ 0: 1 }))
    const fusionado = await tema("Fusionado", vec({ 0: 1 }), { fusionado: vivo })
    await pool.query(
      `insert into public.tema_calificaciones (tema_id, red, nivel, origen)
       values ($1, 'linkedin', 'alto', 'temas'), ($2, 'linkedin', 'bajo', 'temas')`,
      [vivo, fusionado],
    )
    for (const sesion of [comoConi, comoMantenedor]) {
      await como(sesion, async (c) => {
        expect((await c.query("select tema_id from public.tema_calificaciones")).rows).toHaveLength(2)
        expect((await c.query("select tema_id from public.tema_interes_vigente")).rows).toEqual([{ tema_id: vivo }])
        const error = await fallaCon(
          c,
          "insert into public.tema_calificaciones (tema_id, red, nivel, origen) values ($1, 'linkedin', 'alto', 'temas')",
          [vivo],
        )
        expect(error.code).toBe("42501")
      })
    }
    await como(comoOtra, async (c) => {
      expect((await c.query("select 1 from public.tema_calificaciones")).rows).toEqual([])
    })
  })

  it("writes one row when two tabs tap the same level at the same time", async () => {
    const t = await tema("Dos pestañas", vec({ 0: 1 }))
    const a = await pool.connect()
    const b = await pool.connect()
    try {
      for (const c of [a, b]) {
        await c.query("begin")
        await asumir(c, comoConi)
      }
      await calificar(a, t, "linkedin", "alto")
      const segunda = calificar(b, t, "linkedin", "alto")
      // The second tab waits on the first one's lock on the topic until it commits.
      await new Promise((listo) => setTimeout(listo, 150))
      await a.query("commit")
      await segunda
      await b.query("commit")
    } finally {
      for (const c of [a, b]) {
        await c.query("rollback")
        c.release()
      }
    }
    const { rows } = await pool.query("select nivel from public.tema_calificaciones where tema_id = $1", [t])
    expect(rows).toEqual([{ nivel: "alto" }])
  })

  it("goes away with its topic", async () => {
    const t = await tema("Se borra", vec({ 0: 1 }))
    await pool.query(
      "insert into public.tema_calificaciones (tema_id, red, nivel, origen) values ($1, 'linkedin', 'alto', 'temas')",
      [t],
    )
    await pool.query("delete from public.temas where id = $1", [t])
    expect((await pool.query("select 1 from public.tema_calificaciones")).rows).toEqual([])
  })
})

async function fusionar(c: pg.PoolClient, ganador: string, perdedor: string): Promise<string> {
  await asumir(c, comoServicio)
  const { rows } = await c.query<{ id: string }>("select public.fusionar_par_de_temas($1, $2) as id", [
    ganador,
    perdedor,
  ])
  return rows[0]?.id ?? ""
}

async function deshacer(c: pg.PoolClient, fusion: string): Promise<void> {
  await asumir(c, comoConi)
  await c.query("select public.deshacer_fusion($1)", [fusion])
}

describe("ratings across a merge", () => {
  it("gives the winner the loser's rating where only the loser had one, and the view drops the loser", async () => {
    const e = await escenaDeFusion()
    await como(comoConi, async (c) => {
      await calificar(c, e.perdedor, "linkedin", "alto")
      await fusionar(c, e.ganador, e.perdedor)
      expect(await historial(c, e.ganador, "linkedin")).toEqual(["alto:fusion"])
      expect(await vigente(c, e.ganador, "linkedin")).toBe("alto")
      expect(await vigente(c, e.perdedor, "linkedin")).toBeNull()
      expect(await historial(c, e.ganador, "instagram")).toEqual([])
    })
  })

  it("keeps the newer of the two: the loser's when it is newer, the winner's own when it is", async () => {
    const e = await escenaDeFusion()
    await como(comoConi, async (c) => {
      await calificar(c, e.ganador, "linkedin", "bajo")
      await calificar(c, e.perdedor, "linkedin", "alto")
      await calificar(c, e.perdedor, "instagram", "medio")
      await calificar(c, e.ganador, "instagram", "alto")
      await fusionar(c, e.ganador, e.perdedor)
      expect(await historial(c, e.ganador, "linkedin")).toEqual(["bajo:temas", "alto:fusion"])
      expect(await historial(c, e.ganador, "instagram")).toEqual(["alto:temas"])
    })
  })

  it("does not bring back a rating the winner removed after the loser's", async () => {
    const e = await escenaDeFusion()
    await como(comoConi, async (c) => {
      await calificar(c, e.perdedor, "linkedin", "alto")
      await calificar(c, e.ganador, "linkedin", "medio")
      await asumir(c, comoConi)
      await calificar(c, e.ganador, "linkedin", "sin")
      await fusionar(c, e.ganador, e.perdedor)
      expect(await vigente(c, e.ganador, "linkedin")).toBeNull()
    })
  })

  it("undoing the merge puts both topics back as they were, adding rows instead of deleting", async () => {
    const e = await escenaDeFusion()
    await como(comoConi, async (c) => {
      await calificar(c, e.ganador, "linkedin", "bajo")
      await calificar(c, e.perdedor, "linkedin", "alto")
      await calificar(c, e.perdedor, "instagram", "medio")
      const fusion = await fusionar(c, e.ganador, e.perdedor)
      await deshacer(c, fusion)
      expect(await historial(c, e.ganador, "linkedin")).toEqual(["bajo:temas", "alto:fusion", "bajo:deshacer_fusion"])
      expect(await historial(c, e.ganador, "instagram")).toEqual(["medio:fusion", "sin:deshacer_fusion"])
      expect(await vigente(c, e.ganador, "linkedin")).toBe("bajo")
      expect(await vigente(c, e.ganador, "instagram")).toBeNull()
      expect(await vigente(c, e.perdedor, "linkedin")).toBe("alto")
      expect(await vigente(c, e.perdedor, "instagram")).toBe("medio")
      const { rows } = await c.query(
        "select distinct fusion_id from public.tema_calificaciones where fusion_id is not null",
      )
      expect(rows).toEqual([{ fusion_id: fusion }])
    })
  })

  it("undoing keeps a rating Coni gave the winner after the merge", async () => {
    const e = await escenaDeFusion()
    await como(comoConi, async (c) => {
      await calificar(c, e.perdedor, "linkedin", "alto")
      const fusion = await fusionar(c, e.ganador, e.perdedor)
      await asumir(c, comoConi)
      await calificar(c, e.ganador, "linkedin", "medio")
      await deshacer(c, fusion)
      expect(await vigente(c, e.ganador, "linkedin")).toBe("medio")
      expect(await historial(c, e.ganador, "linkedin")).toEqual(["alto:fusion", "medio:temas"])
    })
  })

  it("follows the merges Coni decides and the pairs she joins by hand", async () => {
    const e = await escenaDeFusion()
    const id = await propuesta(e.ganador, e.perdedor)
    await como(comoConi, async (c) => {
      await calificar(c, e.perdedor, "instagram", "bajo")
      await c.query("select public.decidir_fusion($1, 'mismo')", [id])
      expect(await vigente(c, e.ganador, "instagram")).toBe("bajo")
    })

    await limpiarFusiones()
    const otra = await escenaDeFusion()
    await pool.query("insert into public.temas_fusion_rechazada (tema_a, tema_b) values ($1, $2)", [
      ...[otra.ganador, otra.perdedor].sort(),
    ])
    await como(comoConi, async (c) => {
      await calificar(c, otra.ganador, "linkedin", "alto")
      await calificar(c, otra.perdedor, "linkedin", "alto")
      await asumir(c, comoConi)
      const { rows } = await c.query<{ id: string }>("select public.unir_temas_a_mano($1, $2) as id", [
        otra.ganador,
        otra.perdedor,
      ])
      await asumir(c, comoPostgres)
      const { rows: fila } = await c.query<{ ganador_id: string }>(
        "select ganador_id from public.fusiones where id = $1",
        [rows[0]?.id],
      )
      expect(await vigente(c, fila[0]?.ganador_id ?? "", "linkedin")).toBe("alto")
    })
  })

  it("undoing writes nothing when the merge carried no rating", async () => {
    const e = await escenaDeFusion()
    await como(comoConi, async (c) => {
      await calificar(c, e.perdedor, "linkedin", "alto")
      await calificar(c, e.ganador, "linkedin", "bajo")
      const fusion = await fusionar(c, e.ganador, e.perdedor)
      await deshacer(c, fusion)
      expect(await historial(c, e.ganador, "linkedin")).toEqual(["bajo:temas"])
      expect(await historial(c, e.ganador, "instagram")).toEqual([])
      expect((await c.query("select 1 from public.tema_calificaciones where fusion_id is not null")).rows).toEqual([])
    })
  })

  it("writes nothing when a proposal is rejected or expires, or another column of a merge changes", async () => {
    const e = await escenaDeFusion()
    const rechazada = await propuesta(e.ganador, e.perdedor)
    await como(comoConi, async (c) => {
      await calificar(c, e.perdedor, "linkedin", "alto")
      await asumir(c, comoPostgres)
      await c.query("update public.fusiones set estado = 'rechazada' where id = $1", [rechazada])
      await c.query("update public.fusiones set razon = 'Otra razón.' where id = $1", [rechazada])
      expect(await historial(c, e.ganador, "linkedin")).toEqual([])

      const vencida = await c.query<{ id: string }>(
        `insert into public.fusiones (ganador_id, perdedor_id, origen, veredicto, seguro, razon, delicada, motivo_delicada)
         values ($1, $2, 'claude', 'mismo', false, 'Hablan de lo mismo.', true, 'No está seguro.') returning id`,
        [e.ganador, e.perdedor],
      )
      await c.query("update public.fusiones set estado = 'vencida', decidida_en = now() where id = $1", [
        vencida.rows[0]?.id,
      ])
      expect(await historial(c, e.ganador, "linkedin")).toEqual([])

      const fusion = await fusionar(c, e.ganador, e.perdedor)
      expect(await historial(c, e.ganador, "linkedin")).toEqual(["alto:fusion"])
      await asumir(c, comoPostgres)
      await c.query("update public.fusiones set razon = 'Cambió la razón.' where id = $1", [fusion])
      expect(await historial(c, e.ganador, "linkedin")).toEqual(["alto:fusion"])
    })
  })
})
