// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest"

const { esConi, preguntas, modelo } = vi.hoisted(() => ({
  esConi: { valor: true },
  preguntas: { contarPreguntasEnInicio: vi.fn(async (..._: unknown[]) => 0) },
  modelo: { construir: vi.fn() },
}))
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: "u-1", email: "alguien@ejemplo.cl" } } }) },
    rpc: async () => ({ data: esConi.valor, error: null }),
  }),
}))
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND")
  },
  redirect: (ruta: string) => {
    throw new Error(`NEXT_REDIRECT ${ruta}`)
  },
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
}))
vi.mock("@/lib/datos/inicio", () => ({
  leerDatosDeInicio: async () => ({
    piezas: [],
    recientes: [],
    banco: [],
    angulos: new Map(),
    zona: "America/Santiago",
    motorSemanalActivo: true,
    pausas: [],
  }),
}))
vi.mock("@/lib/datos/pilares", () => ({ leerPilares: async () => [] }))
vi.mock("@/lib/datos/metricas-linkedin", () => ({ contarLinkedinSinNumeros: async () => 0 }))
vi.mock("@/lib/datos/fusiones", () => ({ contarPropuestasParaInicio: async () => 0 }))
vi.mock("@/lib/datos/lote-de-etiquetas", () => ({ contarParaRevisarEnInicio: async () => 0 }))
vi.mock("@/lib/datos/preguntas-de-interes", () => preguntas)
vi.mock("@/lib/datos/indicador-de-gasto", () => ({ leerIndicadorDeGasto: async () => null }))
vi.mock("@/lib/datos/consultas", () => ({ leerConsultas: async () => [] }))
vi.mock("@/lib/datos/avisos", () => ({ leerAvisosSinLeer: async () => [] }))
vi.mock("@/app/(app)/ajustes/acciones", () => ({ marcarAvisoLeidoAccion: vi.fn() }))
vi.mock("@/app/(app)/consultas/acciones", () => ({ anotarConsultaAccion: vi.fn(), deshacerConsultaAccion: vi.fn() }))
vi.mock("@/app/(app)/piezas/acciones", () => ({ elegirIdeasAccion: vi.fn() }))
vi.mock("@/lib/inicio/modelo", async (original) => {
  const real = await original<typeof import("@/lib/inicio/modelo")>()
  modelo.construir.mockImplementation(real.construirInicio)
  return { ...real, construirInicio: modelo.construir }
})

import Inicio from "@/app/(app)/page"

beforeEach(() => {
  esConi.valor = true
  modelo.construir.mockClear()
  preguntas.contarPreguntasEnInicio.mockClear()
})

describe("Inicio's page", () => {
  it("passes the week's pending interest questions to the model (3b)", async () => {
    preguntas.contarPreguntasEnInicio.mockResolvedValueOnce(4)
    await Inicio()
    expect(preguntas.contarPreguntasEnInicio).toHaveBeenCalledTimes(1)
    expect(modelo.construir).toHaveBeenCalledWith(expect.objectContaining({ preguntasDeInteres: 4 }))
  })

  it("never counts the questions, which builds the batch, for a session that is not Coni's", async () => {
    esConi.valor = false
    await expect(Inicio()).rejects.toThrow("NEXT_NOT_FOUND")
    expect(preguntas.contarPreguntasEnInicio).not.toHaveBeenCalled()
  })
})
