import { describe, expect, it, vi } from "vitest"
import { CalificacionDeTema, calificarTema } from "@/lib/acciones/interes"

const ID = "00000000-0000-4000-8000-000000000001"

describe("calificarTema", () => {
  it("passes origen preguntas to calificar_tema and defaults to temas", async () => {
    const rpc = vi.fn().mockResolvedValue({ error: null })
    const db = { rpc } as unknown as Parameters<typeof calificarTema>[0]["db"]
    await calificarTema(
      { db },
      CalificacionDeTema.parse({ temaId: ID, red: "linkedin", nivel: "alto", origen: "preguntas" }),
    )
    await calificarTema({ db }, CalificacionDeTema.parse({ temaId: ID, red: "linkedin", nivel: "bajo" }))
    expect(rpc.mock.calls.map((c) => c[1].p_origen)).toEqual(["preguntas", "temas"])
  })

  it("refuses any other origin", () => {
    expect(CalificacionDeTema.safeParse({ temaId: ID, red: "linkedin", nivel: "alto", origen: "fusion" }).success).toBe(
      false,
    )
  })
})
