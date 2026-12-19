// @vitest-environment node
import { createClient } from "@supabase/supabase-js"
import { HttpResponse, http } from "msw"
import { afterEach, describe, expect, it, vi } from "vitest"
import { contarPreguntasEnInicio, leerPreguntasDeLaSemana } from "@/lib/datos/preguntas-de-interes"
import type { Database } from "@/lib/supabase/database.types"
import { servidor } from "../msw"

const BASE = "http://127.0.0.1:9"
afterEach(() => vi.restoreAllMocks())

const fila = (posicion: number, estado: string) => ({
  posicion,
  tema_id: `00000000-0000-4000-8000-00000000000${posicion}`,
  red: "linkedin",
  tipo: "adivinanza",
  estado,
  renovado_en: null,
})

describe("contarPreguntasEnInicio", () => {
  it("counts 0 and logs the failure when the batch cannot be read, so Inicio still opens", async () => {
    servidor.use(http.all(`${BASE}/*`, () => HttpResponse.json({ message: "caída" }, { status: 500 })))
    const registro = vi.spyOn(console, "error").mockImplementation(() => {})
    expect(await contarPreguntasEnInicio(createClient<Database>(BASE, "clave-de-prueba"))).toBe(0)
    expect(registro).toHaveBeenCalledWith("No pude contar las preguntas de interés para Inicio", expect.any(Error))
  })

  it("asks by POST, which may build the week's batch, and counts only the pending items", async () => {
    // A GET runs read-only in PostgREST and would fail on the week's first read, which writes the batch.
    servidor.use(
      http.post(`${BASE}/rest/v1/rpc/preguntas_de_la_semana`, () =>
        HttpResponse.json([fila(1, "pendiente"), fila(2, "respondida"), fila(3, "pendiente"), fila(4, "no_esta")]),
      ),
    )
    expect(await contarPreguntasEnInicio(createClient<Database>(BASE, "clave-de-prueba"))).toBe(2)
  })
})

describe("leerPreguntasDeLaSemana", () => {
  it("fails, for the page's error screen, when a question's topic has no name to read", async () => {
    servidor.use(
      http.post(`${BASE}/rest/v1/rpc/preguntas_de_la_semana`, () => HttpResponse.json([fila(1, "respondida")])),
      http.get(`${BASE}/rest/v1/temas`, () => HttpResponse.json([])),
    )
    await expect(leerPreguntasDeLaSemana(createClient<Database>(BASE, "clave-de-prueba"))).rejects.toThrow(
      "No encontré el nombre del tema 00000000-0000-4000-8000-000000000001",
    )
  })
})
