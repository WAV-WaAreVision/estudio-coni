import type { SupabaseClient } from "@supabase/supabase-js"
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest"
import { leerCombinacionOrdenada } from "@/lib/datos/taller"
import type { Database } from "@/lib/supabase/database.types"
import { CONI, pool } from "./db"
import { clienteDeConi } from "./sesion-coni"
import { limpiarTaller, sembrarCuatroTemas, sembrarHistorial, uno } from "./taller-siembra"

/** Every address PostgREST is asked, so a test can tell whether the history was read. */
const pedidas: string[] = []
const registrar: typeof fetch = (entrada, opciones) => {
  pedidas.push(entrada instanceof Request ? entrada.url : String(entrada))
  return fetch(entrada, opciones)
}
const leyoElHistorial = () => pedidas.some((url) => url.includes("/combinaciones?") && url.includes("propuesta_por"))

let coni: SupabaseClient<Database>
beforeAll(async () => {
  coni = await clienteDeConi({ fetch: registrar })
})
beforeEach(() => {
  pedidas.length = 0
})
beforeEach(limpiarTaller)
afterEach(limpiarTaller)

/** A combination with a ready round whose options come in `enfoques` order, each with its reaction or none. */
async function combinacionConRonda(
  temas: string[],
  opciones: { enfoque: string; reaccion?: "guardada" | "debil" }[],
): Promise<string> {
  const combinacion = await uno(
    "insert into public.combinaciones (temas, entrada, creada_por) values ($1, 'taller', $2) returning id",
    [temas, CONI],
  )
  const ronda = await uno(
    "insert into public.rondas_taller (combinacion_id, numero, estado, terminada_en) values ($1, 1, 'lista', now()) returning id",
    [combinacion],
  )
  for (const [i, o] of opciones.entries()) {
    await pool.query(
      `insert into public.opciones_taller
         (ronda_id, orden, enfoque, red, formato, pilar, nivel_evidencia, gancho, desarrollo, visible, reaccion,
          motivo_descarte, reaccionada_en)
       values ($1, $2, $3, 'instagram', 'reel', 'game-over-impostora', 'medio', $4, 'D', true,
               case $5 when 'guardada' then 'guardada' when 'debil' then 'descartada' end,
               case $5 when 'debil' then 'debil' end,
               case when $5::text is null then null else now() end)`,
      [ronda, i + 1, o.enfoque, `Gancho ${i + 1}`, o.reaccion ?? null],
    )
  }
  return combinacion
}

const enfoques = async (id: string) =>
  (await leerCombinacionOrdenada(coni, id, Date.now()))?.rondas[0]?.opciones.map((o) => o.enfoque)

describe("leerCombinacionOrdenada", () => {
  it("keeps Claude's order while she has fewer than 5 reactions in other combinations", async () => {
    const { impostor, tdah, liderazgo } = await sembrarCuatroTemas()
    await sembrarHistorial([impostor, liderazgo], 2)
    const id = await combinacionConRonda(
      [impostor, tdah],
      [{ enfoque: "escena" }, { enfoque: "caso" }, { enfoque: "contraste" }],
    )
    expect(await enfoques(id)).toEqual(["escena", "caso", "contraste"])
  })

  it("puts the angle she keeps first once she has 5 reactions in other combinations", async () => {
    const { impostor, tdah, liderazgo } = await sembrarCuatroTemas()
    await sembrarHistorial([impostor, liderazgo], 3)
    const id = await combinacionConRonda(
      [impostor, tdah],
      [{ enfoque: "escena" }, { enfoque: "caso" }, { enfoque: "contraste" }],
    )
    expect(await enfoques(id)).toEqual(["contraste", "caso", "escena"])
  })

  it("reads no history for a combination that does not exist", async () => {
    expect(await leerCombinacionOrdenada(coni, "99999999-9999-4999-8999-999999999999", Date.now())).toBeNull()
    expect(pedidas.some((url) => url.includes("/combinaciones?"))).toBe(true)
    expect(leyoElHistorial()).toBe(false)
  })

  it("reads no history while no round has options to show", async () => {
    const { impostor, tdah } = await sembrarCuatroTemas()
    const id = await uno(
      "insert into public.combinaciones (temas, entrada, creada_por) values ($1, 'taller', $2) returning id",
      [[impostor, tdah], CONI],
    )
    await pool.query("insert into public.rondas_taller (combinacion_id, numero, estado) values ($1, 1, 'pedida')", [id])
    expect((await leerCombinacionOrdenada(coni, id, Date.now()))?.rondas.map((r) => r.opciones)).toEqual([[]])
    expect(leyoElHistorial()).toBe(false)
  })

  it("does not learn from the combination on screen, so its cards stay put while she reacts", async () => {
    const { impostor, tdah } = await sembrarCuatroTemas()
    const id = await combinacionConRonda(
      [impostor, tdah],
      [
        { enfoque: "contraste", reaccion: "debil" },
        { enfoque: "caso" },
        { enfoque: "escena", reaccion: "guardada" },
        { enfoque: "serie", reaccion: "guardada" },
        { enfoque: "pregunta_espejo", reaccion: "guardada" },
        { enfoque: "mito_y_evidencia", reaccion: "guardada" },
      ],
    )
    expect(await enfoques(id)).toEqual(["contraste", "caso", "escena", "serie", "pregunta_espejo", "mito_y_evidencia"])
  })
})
