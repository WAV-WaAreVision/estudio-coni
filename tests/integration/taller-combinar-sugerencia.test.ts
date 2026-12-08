import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { como, comoConi, fallaCon, pool } from "./db"
import { limpiarTaller, sembrarCuatroTemas, sugerencia, tema } from "./taller-siembra"

beforeEach(limpiarTaller)
afterEach(limpiarTaller)

const PEDIR = "select public.pedir_combinacion($1, 'taller', null, $2) as r"

describe("pedir_combinacion with a suggestion", () => {
  it("records a combination from a suggestion and marks the suggestion combinada", async () => {
    const { impostor, liderazgo } = await sembrarCuatroTemas()
    const id = await sugerencia([impostor, liderazgo])
    await como(comoConi, async (c) => {
      const r = (await c.query(PEDIR, [[impostor, liderazgo], id])).rows[0].r
      const { rows } = await c.query(
        "select entrada, propuesta_por, sugerencia_id from public.combinaciones where id = $1",
        [r.combinacion_id],
      )
      expect(rows[0]).toEqual({ entrada: "sugerencia", propuesta_por: "sugerencia", sugerencia_id: id })
      const s = await c.query("select estado from public.taller_sugerencias where id = $1", [id])
      expect(s.rows[0].estado).toBe("combinada")
    })
  })

  it("accepts a third topic beside the suggested pair", async () => {
    const { impostor, liderazgo, autocuidado } = await sembrarCuatroTemas()
    const id = await sugerencia([impostor, liderazgo])
    await como(comoConi, async (c) => {
      const r = (await c.query(PEDIR, [[impostor, liderazgo, autocuidado], id])).rows[0].r
      expect(r.combinacion_id).toBeTruthy()
    })
  })

  it("refuses a suggestion when it was already combined or discarded", async () => {
    const { impostor, liderazgo } = await sembrarCuatroTemas()
    for (const estado of ["combinada", "descartada"] as const) {
      const id = await sugerencia([impostor, liderazgo], estado, estado === "combinada" ? "2026-12-07" : "2026-12-14")
      const error = await como(comoConi, (c) => fallaCon(c, PEDIR, [[impostor, liderazgo], id]))
      expect(error.message).toBe("sugerencia_no_disponible")
    }
  })

  it("refuses a suggestion when its pair is not in the selection", async () => {
    const { impostor, tdah, liderazgo } = await sembrarCuatroTemas()
    const id = await sugerencia([impostor, liderazgo])
    const error = await como(comoConi, (c) => fallaCon(c, PEDIR, [[impostor, tdah], id]))
    expect(error.message).toBe("sugerencia_no_disponible")
  })

  it("refuses a suggestion when one of its topics was deleted", async () => {
    const { impostor, tdah } = await sembrarCuatroTemas()
    const tres = await tema("Tema tres", 4, [{ slug: "mujeres-lideres", fuerza: "baja" }])
    const id = await sugerencia([impostor, tres])
    await pool.query("delete from public.temas where id = $1", [tres])
    const error = await como(comoConi, (c) => fallaCon(c, PEDIR, [[impostor, tdah], id]))
    expect(error.message).toBe("sugerencia_no_disponible")
  })

  it("refuses a suggestion when one of its topics was merged into the other", async () => {
    const { impostor, tdah, liderazgo } = await sembrarCuatroTemas()
    const id = await sugerencia([impostor, liderazgo])
    await pool.query("update public.temas set fusionado_en = $1 where id = $2", [impostor, liderazgo])
    const error = await como(comoConi, (c) => fallaCon(c, PEDIR, [[impostor, tdah], id]))
    expect(error.message).toBe("sugerencia_no_disponible")
  })

  it("keeps Coni's own entry and proposer when no suggestion comes", async () => {
    const { impostor, tdah } = await sembrarCuatroTemas()
    await como(comoConi, async (c) => {
      const r = (await c.query("select public.pedir_combinacion($1, 'temas', null) as r", [[impostor, tdah]])).rows[0].r
      const { rows } = await c.query(
        "select entrada, propuesta_por, sugerencia_id from public.combinaciones where id = $1",
        [r.combinacion_id],
      )
      expect(rows[0]).toEqual({ entrada: "temas", propuesta_por: "coni", sugerencia_id: null })
    })
  })
})
