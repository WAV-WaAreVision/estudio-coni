import { afterAll, afterEach, describe, expect, it } from "vitest"
import { borrarBusquedasViejas } from "@/lib/mantenimiento/busquedas"
import { pool } from "./db"
import { texto, vec } from "./huellas-comun"
import { clienteDeServicio } from "./servicio"

const AHORA = "2026-12-21T06:00:00.000Z"

afterEach(async () => {
  await pool.query("delete from public.busquedas")
  await pool.query("delete from public.busqueda_terminos")
})
afterAll(() => pool.end())

async function busquedaDel(creadaEn: string): Promise<void> {
  await pool.query(
    "insert into public.busquedas (frase, modo, motivo_modo, creada_en) values ('soledad', 'solo_palabras', 'sin_llave', $1)",
    [creadaEn],
  )
}

async function terminoUsadoEl(textoNormalizado: string, usadoEn: string): Promise<void> {
  await pool.query(
    "insert into public.busqueda_terminos (texto_normalizado, vector, modelo, usado_en) values ($1, $2::extensions.vector, 'voyage-3.5', $3)",
    [textoNormalizado, texto(vec({ 0: 1 })), usadoEn],
  )
}

function anotarEn(anotados: [string, number][]) {
  return async (regla: string, cantidad: number) => {
    anotados.push([regla, cantidad])
  }
}

describe("borrarBusquedasViejas", () => {
  it("deletes searches and cached phrases older than 365 days and notes how many", async () => {
    await busquedaDel("2025-12-20T06:00:00Z")
    await busquedaDel("2025-12-22T06:00:00Z")
    await terminoUsadoEl("vieja", "2025-12-01T06:00:00Z")
    await terminoUsadoEl("reciente", "2026-12-01T06:00:00Z")
    const anotados: [string, number][] = []

    const resultado = await borrarBusquedasViejas({
      db: clienteDeServicio(),
      ahora: () => AHORA,
      anotarBorrado: anotarEn(anotados),
    })

    expect(resultado).toEqual({ busquedas: 1, terminos: 1 })
    expect(anotados).toEqual([["busquedas", 2]])
    const { rows } = await pool.query<{ texto_normalizado: string }>(
      "select texto_normalizado from public.busqueda_terminos",
    )
    expect(rows).toEqual([{ texto_normalizado: "reciente" }])
    expect((await pool.query("select 1 from public.busquedas")).rowCount).toBe(1)
  })

  it("notes nothing on a night with nothing to delete", async () => {
    await busquedaDel("2026-12-20T06:00:00Z")
    const anotados: [string, number][] = []

    expect(
      await borrarBusquedasViejas({ db: clienteDeServicio(), ahora: () => AHORA, anotarBorrado: anotarEn(anotados) }),
    ).toEqual({ busquedas: 0, terminos: 0 })
    expect(anotados).toEqual([])
  })
})
