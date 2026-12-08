import type { SupabaseClient } from "@supabase/supabase-js"
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest"
import type { Database } from "@/lib/supabase/database.types"
import { leerPanelDelTaller } from "@/lib/taller/panel"
import { pool } from "./db"
import { clienteDeConi } from "./sesion-coni"
import { limpiarTaller, sembrarCuatroTemas, sembrarHistorial, sembrarPar } from "./taller-siembra"

let coni: SupabaseClient<Database>
/**
 * The week is the database's (`semana_del_taller()`), so the test cannot move the clock: it expects the current week
 * and fakes «last week» by moving stored rows back seven days. Both come from the database, so a Node clock that
 * disagrees about Monday in Santiago cannot fail the test.
 */
let estaSemana: string
let semanaPasada: string
beforeAll(async () => {
  coni = await clienteDeConi()
  const { rows } = await pool.query<{ esta: string; pasada: string }>(
    "select public.semana_del_taller()::text as esta, (public.semana_del_taller() - 7)::text as pasada",
  )
  const semanas = rows[0]
  if (!semanas) throw new Error("La base no dijo qué semana es")
  estaSemana = semanas.esta
  semanaPasada = semanas.pasada
})
beforeEach(limpiarTaller)
afterEach(limpiarTaller)

async function contar(): Promise<{ semana: string; n: number }[]> {
  const { rows } = await pool.query(
    "select semana::text as semana, count(*)::int as n from public.taller_sugerencias group by semana order by semana",
  )
  return rows
}

describe("leerPanelDelTaller", () => {
  it("says how many of her own combinations she has while she has fewer than 10, and stores nothing", async () => {
    const { impostor, tdah } = await sembrarCuatroTemas()
    await sembrarHistorial([impostor, tdah], 9)
    await sembrarHistorial([impostor, tdah], 2, "sugerencia")
    const panel = await leerPanelDelTaller(coni, Date.now())
    expect(panel.sugerencias).toEqual({
      tipo: "umbral",
      texto: "Cuando lleves 10 combinaciones te sugiero pares. Llevas 9.",
    })
    expect(await contar()).toEqual([])
  })

  it("suggests three pairs and one exploration after 10, stores them for the week and reuses them", async () => {
    const { impostor, tdah } = await sembrarCuatroTemas()
    await sembrarHistorial([impostor, tdah], 10)
    const panel = await leerPanelDelTaller(coni, Date.now())
    if (panel.sugerencias.tipo !== "listas") throw new Error("Se esperaban sugerencias")
    const lista = panel.sugerencias.lista
    expect(lista).toHaveLength(4)
    expect(lista.filter((s) => s.exploracion).map((s) => s.razon)).toEqual([
      "Algo distinto a lo habitual: Autocuidado con Liderazgo femenino.",
    ])
    expect(lista.filter((s) => !s.exploracion).every((s) => s.razon.startsWith("Combinas seguido "))).toBe(true)
    const pares = lista.map((s) =>
      s.temas
        .map((t) => t.id)
        .sort()
        .join("|"),
    )
    expect(pares).not.toContain([impostor, tdah].sort().join("|"))
    expect(await contar()).toEqual([{ semana: estaSemana, n: 4 }])

    const otraVez = await leerPanelDelTaller(coni, Date.now())
    expect(otraVez.sugerencias).toEqual(panel.sugerencias)
    expect(await contar()).toEqual([{ semana: estaSemana, n: 4 }])
  })

  it("tells a week that never had suggestions from one she already went through", async () => {
    // Two topics only, combined 10 times: there is no free pair, so nothing is stored.
    const { impostor, tdah } = await sembrarPar()
    await sembrarHistorial([impostor, tdah], 10)
    expect((await leerPanelDelTaller(coni, Date.now())).sugerencias).toEqual({
      tipo: "listas",
      lista: [],
      huboSugerencias: false,
    })
    expect(await contar()).toEqual([])
  })

  it("says the week had suggestions once she dismissed every one", async () => {
    const { impostor, tdah } = await sembrarCuatroTemas()
    await sembrarHistorial([impostor, tdah], 10)
    await leerPanelDelTaller(coni, Date.now())
    await pool.query("update public.taller_sugerencias set estado = 'descartada'")
    expect((await leerPanelDelTaller(coni, Date.now())).sugerencias).toEqual({
      tipo: "listas",
      lista: [],
      huboSugerencias: true,
    })
  })

  it("never brings back a pair she discarded, the next week", async () => {
    const { impostor, tdah } = await sembrarCuatroTemas()
    await sembrarHistorial([impostor, tdah], 10)
    const panel = await leerPanelDelTaller(coni, Date.now())
    if (panel.sugerencias.tipo !== "listas") throw new Error("Se esperaban sugerencias")
    const descartada = panel.sugerencias.lista[0]
    if (!descartada) throw new Error("Falta una sugerencia")
    await pool.query("update public.taller_sugerencias set estado = 'descartada' where id = $1", [descartada.id])
    await pool.query("update public.taller_sugerencias set semana = semana - 7")

    const siguiente = await leerPanelDelTaller(coni, Date.now())
    if (siguiente.sugerencias.tipo !== "listas") throw new Error("Se esperaban sugerencias")
    const clave = (s: { temas: { id: string }[] }) =>
      s.temas
        .map((t) => t.id)
        .sort()
        .join("|")
    expect(siguiente.sugerencias.lista.map(clave)).not.toContain(clave(descartada))
    expect((await contar()).map((f) => f.semana)).toEqual([semanaPasada, estaSemana])
  })

  it("adds up to two balance lines once she has a combination, and none before", async () => {
    const { impostor, tdah } = await sembrarCuatroTemas()
    expect((await leerPanelDelTaller(coni, Date.now())).balance).toEqual([])
    await sembrarHistorial([impostor, tdah], 1)
    const { balance } = await leerPanelDelTaller(coni, Date.now())
    expect(balance).toHaveLength(2)
    for (const linea of balance) {
      expect(linea).toMatch(/^Este mes no combinaste nada (para|del pilar .+ en) (Instagram|LinkedIn)\.$/)
    }
  })

  it("counts a combination whose topic was merged later for the topic that absorbed it", async () => {
    const { impostor, liderazgo, autocuidado } = await sembrarCuatroTemas()
    await sembrarHistorial([impostor, autocuidado], 1)
    const conElQueQuedo = (await leerPanelDelTaller(coni, Date.now())).balance
    await limpiarHistorial()
    await sembrarHistorial([liderazgo, autocuidado], 1)
    const antesDeFusionar = (await leerPanelDelTaller(coni, Date.now())).balance
    expect(antesDeFusionar).not.toEqual(conElQueQuedo)
    await pool.query("update public.temas set fusionado_en = $1 where id = $2", [impostor, liderazgo])
    expect((await leerPanelDelTaller(coni, Date.now())).balance).toEqual(conElQueQuedo)
  })
})

async function limpiarHistorial(): Promise<void> {
  await pool.query("delete from public.combinaciones")
}
