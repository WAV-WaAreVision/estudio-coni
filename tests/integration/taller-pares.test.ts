import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { como, comoConi, comoMantenedor, comoOtra, pool, type Sesion } from "./db"
import { afirmacion, limpiarTaller, sembrarCuatroTemas, sembrarPar, tema } from "./taller-siembra"

beforeEach(limpiarTaller)
afterEach(limpiarTaller)

type Par = { a: string; b: string; puente: number; autores_comunes: number }

const pares = async (sesion: Sesion = comoConi): Promise<Par[]> =>
  (
    await como(sesion, (c) =>
      c.query<Par>("select a, b, puente, autores_comunes from public.taller_pares(1) order by a, b"),
    )
  ).rows

const clave = (x: string, y: string) => [x, y].sort().join("|")
const porClave = (lista: Par[]) => new Map(lista.map((p) => [clave(p.a, p.b), p]))

describe("taller_pares", () => {
  it("returns every pair of the four topics, any pillar, each once, with their shared authors", async () => {
    const { impostor, tdah, liderazgo, autocuidado } = await sembrarCuatroTemas()
    const lista = await pares()
    expect(lista).toHaveLength(6)
    for (const p of lista) expect(p.a < p.b).toBe(true)
    const mapa = porClave(lista)
    expect(mapa.get(clave(impostor, tdah))?.autores_comunes).toBe(2)
    expect(mapa.get(clave(impostor, liderazgo))?.autores_comunes).toBe(1)
    expect(mapa.get(clave(liderazgo, autocuidado))?.autores_comunes).toBe(0)
  })

  it("measures closeness from the centroids: orthogonal topics at 0, a topic halfway near 0.71", async () => {
    const par = await sembrarPar()
    const medio = await tema("Tema tres", 4, [{ slug: "mujeres-lideres", fuerza: "baja" }])
    const vector = `[${Array.from({ length: 1024 }, (_, k) => (k < 2 ? Math.SQRT1_2 : 0)).join(",")}]`
    await pool.query("update public.temas set centroide = $1::extensions.vector where id = $2", [vector, medio])
    await afirmacion(par.materialDeAna, par.ana, medio, "Un dato a medio camino")
    const mapa = porClave(await pares())
    expect(mapa.get(clave(par.impostor, par.tdah))?.puente).toBeCloseTo(0, 5)
    expect(mapa.get(clave(par.impostor, medio))?.puente).toBeCloseTo(Math.SQRT1_2, 3)
  })

  it("leaves out a merged topic and a topic without claims", async () => {
    const par = await sembrarPar()
    const vacio = await tema("Liderazgo femenino", 2, [{ slug: "mujeres-lideres", fuerza: "alta" }])
    const fusionado = await tema("Autocuidado", 3, [{ slug: "inteligencia-emocional", fuerza: "alta" }])
    await afirmacion(par.materialDeBeto, par.beto, fusionado, "Un dato del tema fusionado")
    await pool.query("update public.temas set fusionado_en = $1 where id = $2", [par.tdah, fusionado])
    const lista = await pares()
    expect(lista.map((p) => clave(p.a, p.b))).toEqual([clave(par.impostor, par.tdah)])
    expect(lista.flatMap((p) => [p.a, p.b])).not.toContain(vacio)
  })

  it("answers the maintainer and returns nothing to anyone else", async () => {
    await sembrarPar()
    expect(await pares(comoMantenedor)).toHaveLength(1)
    expect(await pares(comoOtra)).toEqual([])
  })
})
