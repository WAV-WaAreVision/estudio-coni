import { describe, expect, it } from "vitest"
import { leerPesos } from "@/lib/datos/interes-con-peso"

const TEMA = "00000000-0000-4000-8000-000000000001"
const fila = (renovado_en: string) => ({
  tema_id: TEMA,
  red: "linkedin",
  nivel: "alto",
  peso: "0.5000",
  valor: "0.5000",
  anclado: false,
  renovado_en,
  se_apaga: false,
})

/** One page answered by `interes_con_peso`, whatever the chain of filters. */
function dbQueDevuelve(filas: unknown[]): Parameters<typeof leerPesos>[0] {
  const consulta = {
    eq: () => consulta,
    order: () => consulta,
    range: () => Promise.resolve({ data: filas, error: null }),
  }
  return { rpc: () => consulta } as unknown as Parameters<typeof leerPesos>[0]
}

describe("leerPesos parses each row", () => {
  it("reads the renewal date as PostgREST writes a timestamptz", async () => {
    const pesos = await leerPesos(dbQueDevuelve([fila("2026-09-20T15:04:05.123456+00:00")]))
    expect(pesos.get(TEMA)?.linkedin).toMatchObject({ peso: 0.5, renovadoEn: "2026-09-20T15:04:05.123456+00:00" })
  })

  it("refuses a renewal date that is not a datetime with its offset", async () => {
    await expect(leerPesos(dbQueDevuelve([fila("hace tres meses")]))).rejects.toThrow()
    await expect(leerPesos(dbQueDevuelve([fila("2026-09-20")]))).rejects.toThrow()
  })
})
