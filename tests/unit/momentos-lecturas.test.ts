// @vitest-environment node
import { createClient } from "@supabase/supabase-js"
import { HttpResponse, http } from "msw"
import { afterEach, describe, expect, it, vi } from "vitest"
import { leerMomentosParaLaPuerta } from "@/lib/datos/momentos"
import type { Respaldo } from "@/lib/dominio/respaldo"
import type { Database } from "@/lib/supabase/database.types"
import { servidor } from "../msw"

const BASE = "http://127.0.0.1:9"
afterEach(() => vi.restoreAllMocks())

const RESPALDO: Respaldo = {
  teoria: { id: "t1", titulo: "T", tesis: "Te", porQue: "P" },
  afirmaciones: [
    { id: "a1", texto: "x", cita: "c", aporte: "ap", autor: "Kilian M. Pohl", deConi: false, esPersona: true },
  ],
}

describe("leerMomentosParaLaPuerta", () => {
  it("reads nothing for a piece without a backing", async () => {
    expect(await leerMomentosParaLaPuerta(createClient<Database>(BASE, "clave-de-prueba"), null)).toEqual([])
  })

  it("shows no block and logs why when the read fails, so gate 1 still opens", async () => {
    servidor.use(http.all(`${BASE}/*`, () => HttpResponse.json({ message: "caída" }, { status: 500 })))
    const registro = vi.spyOn(console, "error").mockImplementation(() => {})
    expect(await leerMomentosParaLaPuerta(createClient<Database>(BASE, "clave-de-prueba"), RESPALDO)).toEqual([])
    expect(registro).toHaveBeenCalledWith("No pude leer los momentos del respaldo para la puerta 1", expect.any(Error))
  })
})
