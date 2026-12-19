import { describe, expect, it, vi } from "vitest"
import {
  anclarTema,
  CalificacionDeTema,
  CambioDeRitmo,
  calificarTema,
  cambiarRitmo,
  confirmarInteres,
  soltarTema,
  TemaEnRed,
} from "@/lib/acciones/interes"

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

type DbFalsa = Parameters<typeof anclarTema>[0]["db"]
const dbQueResponde = (error: { message: string } | null) => {
  const rpc = vi.fn().mockResolvedValue({ error })
  return { rpc, db: { rpc } as unknown as DbFalsa }
}
const EN_LINKEDIN = TemaEnRed.parse({ temaId: ID, red: "linkedin" })

describe("anchors, confirmation and rhythm (3c)", () => {
  it("calls each function with the topic and the network", async () => {
    const { rpc, db } = dbQueResponde(null)
    expect(await anclarTema({ db }, EN_LINKEDIN)).toEqual({ ok: true })
    await soltarTema({ db }, EN_LINKEDIN)
    await confirmarInteres({ db }, EN_LINKEDIN)
    await cambiarRitmo({ db }, CambioDeRitmo.parse({ red: "instagram", meses: 6 }))
    expect(rpc.mock.calls).toEqual([
      ["anclar_tema", { p_tema: ID, p_red: "linkedin" }],
      ["soltar_tema", { p_tema: ID, p_red: "linkedin" }],
      ["confirmar_interes", { p_tema: ID, p_red: "linkedin" }],
      ["cambiar_ritmo_de_interes", { p_red: "instagram", p_meses: 6 }],
    ])
  })

  it.each([
    ["limite_de_anclas", "Ya tienes 10 temas anclados en LinkedIn. Suelta uno para anclar otro."],
    ["sin_calificar", "Califica el tema antes de anclarlo."],
    ["tema_no_disponible", "Ese tema ya no está. Recarga la página."],
  ])("says %s in her words when anchoring", async (codigo, texto) => {
    expect(await anclarTema(dbQueResponde({ message: codigo }), EN_LINKEDIN)).toEqual({ ok: false, error: texto })
  })

  it("says no_es_alto in her words when confirming", async () => {
    expect(await confirmarInteres(dbQueResponde({ message: "no_es_alto" }), EN_LINKEDIN)).toEqual({
      ok: false,
      error: "Ese tema ya no está en alto. Recarga la página.",
    })
  })

  it("accepts only 1, 3, 6 or 12 months", () => {
    expect(CambioDeRitmo.safeParse({ red: "linkedin", meses: 2 }).success).toBe(false)
    expect(CambioDeRitmo.safeParse({ red: "linkedin", meses: 12 }).success).toBe(true)
  })
})
