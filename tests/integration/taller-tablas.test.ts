import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { CONI, como, comoConi, comoMantenedor, comoOtra, fallaCon, pool } from "./db"
import { limpiarTaller, sembrarPar } from "./taller-siembra"

beforeEach(limpiarTaller)
afterEach(limpiarTaller)

async function combinacionYRonda(temas: string[]): Promise<{ combinacion: string; ronda: string }> {
  const { rows } = await pool.query<{ id: string }>(
    "insert into public.combinaciones (temas, entrada, creada_por) values ($1, 'temas', $2) returning id",
    [temas, CONI],
  )
  const combinacion = rows[0]?.id ?? ""
  const ronda = await pool.query<{ id: string }>(
    "insert into public.rondas_taller (combinacion_id, numero) values ($1, 1) returning id",
    [combinacion],
  )
  return { combinacion, ronda: ronda.rows[0]?.id ?? "" }
}

describe("taller tables", () => {
  it("handles a combination of two topics when Coni and the maintainer read it and another user does not", async () => {
    const { impostor, tdah } = await sembrarPar()
    await combinacionYRonda([impostor, tdah])
    const leer = "select count(*)::int as n from public.combinaciones"
    expect((await como(comoConi, (c) => c.query(leer))).rows[0].n).toBe(1)
    expect((await como(comoMantenedor, (c) => c.query(leer))).rows[0].n).toBe(1)
    expect((await como(comoOtra, (c) => c.query(leer))).rows[0].n).toBe(0)
  })

  it("rejects a direct insert when Coni writes a table without an RPC", async () => {
    const { impostor, tdah } = await sembrarPar()
    const error = await como(comoConi, (c) =>
      fallaCon(c, "insert into public.combinaciones (temas, entrada, creada_por) values ($1, 'temas', auth.uid())", [
        [impostor, tdah],
      ]),
    )
    expect(error.code).toBe("42501")
  })

  it("rejects a combination when it has one topic or a repeated one", async () => {
    const { impostor, tdah } = await sembrarPar()
    for (const temas of [[impostor], [impostor, impostor], [impostor, tdah, impostor, tdah]]) {
      const error = await como({ tipo: "postgres" }, (c) =>
        fallaCon(
          c,
          "insert into public.combinaciones (temas, entrada, creada_por) values ($1, 'temas', gen_random_uuid())",
          [temas],
        ),
      )
      expect(error.code).toBe("23514")
    }
  })

  it("rejects a visible option when it has no network, and a discard when it has no reason", async () => {
    const { impostor, tdah } = await sembrarPar()
    const { ronda } = await combinacionYRonda([impostor, tdah])
    const sinRed = await como({ tipo: "postgres" }, (c) =>
      fallaCon(
        c,
        `insert into public.opciones_taller (ronda_id, orden, enfoque, gancho, desarrollo, visible)
         values ($1, 1, 'contraste', 'g', 'd', true)`,
        [ronda],
      ),
    )
    expect(sinRed.constraint).toBe("opciones_taller_visible_completa")
    const sinMotivo = await como({ tipo: "postgres" }, (c) =>
      fallaCon(
        c,
        `insert into public.opciones_taller
           (ronda_id, orden, enfoque, red, formato, pilar, nivel_evidencia, gancho, desarrollo, visible, reaccion, reaccionada_en)
         values ($1, 1, 'contraste', 'instagram', 'reel', 'game-over-impostora', 'medio', 'g', 'd', true, 'descartada', now())`,
        [ronda],
      ),
    )
    expect(sinMotivo.constraint).toBe("opciones_taller_descarte_con_motivo")
  })

  it("accepts origen taller when an idea and a theory come from the Taller", async () => {
    await como({ tipo: "postgres" }, async (c) => {
      await c.query("insert into public.teorias (titulo, origen, estado) values ('t', 'taller', 'guardada')")
      await c.query(
        `insert into public.ideas (pilar, gancho, tema, formato, fuerza, estado, origen)
         values ('game-over-impostora', 'g', 't', 'Contraste', 'media', 'idea', 'taller')`,
      )
    })
  })
})
