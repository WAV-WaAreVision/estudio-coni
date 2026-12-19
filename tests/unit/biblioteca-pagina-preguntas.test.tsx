// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest"
import type { PreguntaDeInteres } from "@/lib/dominio/biblioteca/preguntas-de-interes"

const { esConi, preguntas, adivinado } = vi.hoisted(() => ({
  esConi: { valor: false },
  preguntas: { leerPreguntasDeLaSemana: vi.fn(async (..._: unknown[]): Promise<PreguntaDeInteres[]> => []) },
  adivinado: {
    leerAciertos: vi.fn(async (..._: unknown[]) => ({ aciertos: 0, total: 0 })),
  },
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
vi.mock("@/lib/datos/preguntas-de-interes", () => preguntas)
vi.mock("@/lib/datos/interes-adivinado", () => adivinado)
const pesosDatos = vi.hoisted(() => ({
  leerPesos: vi.fn(async (..._: unknown[]): Promise<Map<string, unknown>> => new Map()),
}))
vi.mock("@/lib/datos/interes-con-peso", () => pesosDatos)
vi.mock("@/app/(app)/biblioteca/acciones", () => ({
  calificarTemaAccion: vi.fn(),
  confirmarInteresAccion: vi.fn(),
  anclarTemaAccion: vi.fn(),
}))

import type { ReactElement, ReactNode } from "react"
import PreguntasDeInteres from "@/app/(app)/biblioteca/temas/preguntas/page"
import { TarjetaDePregunta } from "@/app/(app)/biblioteca/temas/preguntas/tarjeta-de-pregunta"
import { TarjetaQueSeApaga } from "@/app/(app)/biblioteca/temas/preguntas/tarjeta-que-se-apaga"

type Elemento = ReactElement<Record<string, unknown> & { children?: ReactNode }>

/** The elements of the page's tree, without rendering it (its children are server and client components). */
function elementos(nodo: ReactNode): Elemento[] {
  if (Array.isArray(nodo)) return nodo.flatMap(elementos)
  if (nodo === null || typeof nodo !== "object" || !("props" in nodo)) return []
  const elemento = nodo as Elemento
  return [elemento, ...elementos(elemento.props.children)]
}

const textos = (arbol: Elemento[]) =>
  arbol.flatMap((e) => (typeof e.props.children === "string" ? [e.props.children] : []))

const pregunta = (posicion: number, estado: PreguntaDeInteres["estado"]): PreguntaDeInteres => ({
  posicion,
  temaId: `00000000-0000-4000-8000-00000000000${posicion}`,
  red: "linkedin",
  tipo: "adivinanza",
  estado,
  nombre: `Tema ${posicion}`,
  adivinanza: null,
  renovadoEn: null,
})

const LISTO = "Listo por esta semana. Las próximas llegan el lunes."
const SIN_ACIERTOS = "Aún no tengo cómo medir mis aciertos este mes."

beforeEach(() => {
  vi.clearAllMocks()
  vi.restoreAllMocks()
  adivinado.leerAciertos.mockReset().mockResolvedValue({ aciertos: 0, total: 0 })
  pesosDatos.leerPesos.mockReset().mockResolvedValue(new Map())
  esConi.valor = true
})

/** The live region's texts (`output`, role status): it is always mounted, so a change inside it is announced. */
const estado = (arbol: Elemento[]) => {
  const region = arbol.filter((e) => e.type === "output" || e.props.role === "status")
  expect(region).toHaveLength(1)
  return textos(elementos(region[0]?.props.children))
}

describe("the weekly questions page", () => {
  it("refuses a session that is not Coni's (WAV included) before reading anything, so it never builds the batch", async () => {
    esConi.valor = false
    await expect(PreguntasDeInteres()).rejects.toThrow("NEXT_NOT_FOUND")
    expect(preguntas.leerPreguntasDeLaSemana).not.toHaveBeenCalled()
    expect(adivinado.leerAciertos).not.toHaveBeenCalled()
  })

  it("says there is nothing to ask this week when the batch is empty, with no progress and no cards", async () => {
    const arbol = elementos(await PreguntasDeInteres())
    expect(textos(arbol)).toContain("Preguntas de la semana")
    expect(textos(arbol)).toContain("Esta semana no tengo nada que preguntarte.")
    expect(textos(arbol).some((t) => / de \d/.test(t))).toBe(false)
    expect(arbol.filter((e) => e.type === TarjetaDePregunta)).toEqual([])
  })

  it("says it could not load the questions and logs why", async () => {
    const consola = vi.spyOn(console, "error").mockImplementation(() => {})
    preguntas.leerPreguntasDeLaSemana.mockRejectedValueOnce(new Error("caída"))
    expect(textos(elementos(await PreguntasDeInteres()))).toContain(
      "No pude cargar las preguntas. Vuelve a intentarlo en un rato.",
    )
    expect(consola).toHaveBeenCalledWith("No pude cargar las preguntas de interés", expect.any(Error))
  })

  it("shows the progress and one card per item, in order, keyed by its state", async () => {
    const items = [pregunta(1, "respondida"), pregunta(2, "pendiente"), pregunta(3, "no_esta")]
    preguntas.leerPreguntasDeLaSemana.mockResolvedValueOnce(items)
    const arbol = elementos(await PreguntasDeInteres())
    expect(textos(arbol)).toContain("2 de 3")
    expect(textos(arbol)).not.toContain(LISTO)
    const tarjetas = arbol.filter((e) => e.type === TarjetaDePregunta)
    expect(tarjetas.map((e) => e.props.pregunta)).toEqual(items)
    expect(arbol.filter((e) => e.type === "li").map((e) => e.key)).toEqual(["1-respondida", "2-pendiente", "3-no_esta"])
  })

  it("draws a fading item with its own card and the server's clock, and counts an anchored one as done (3c)", async () => {
    const seApaga: PreguntaDeInteres = {
      ...pregunta(1, "pendiente"),
      tipo: "se_apaga",
      renovadoEn: "2026-08-01T00:00:00Z",
    }
    const anclada: PreguntaDeInteres = {
      ...pregunta(2, "anclada"),
      tipo: "se_apaga",
      renovadoEn: "2026-08-01T00:00:00Z",
    }
    const items = [seApaga, anclada, pregunta(3, "pendiente")]
    preguntas.leerPreguntasDeLaSemana.mockResolvedValueOnce(items)
    const arbol = elementos(await PreguntasDeInteres())
    expect(textos(arbol)).toContain("1 de 3")
    const queSeApagan = arbol.filter((e) => e.type === TarjetaQueSeApaga)
    expect(queSeApagan.map((e) => e.props.pregunta)).toEqual([seApaga, anclada])
    expect(queSeApagan.every((e) => typeof e.props.ahora === "number")).toBe(true)
    expect(arbol.filter((e) => e.type === TarjetaDePregunta).map((e) => e.props.pregunta)).toEqual([items[2]])
  })

  it("hands a fading card its network's anchors, read only while one is pending (3c)", async () => {
    const anclado = (red: "instagram" | "linkedin") => ({
      [red]: { nivel: "alto", peso: 1, valor: 1, anclado: true, renovadoEn: "2026-08-01T00:00:00Z", seApaga: false },
    })
    pesosDatos.leerPesos.mockResolvedValueOnce(
      new Map([
        ["a", anclado("linkedin")],
        ["b", anclado("linkedin")],
        ["c", anclado("instagram")],
      ]),
    )
    const seApaga: PreguntaDeInteres = {
      ...pregunta(1, "pendiente"),
      tipo: "se_apaga",
      renovadoEn: "2026-08-01T00:00:00Z",
    }
    preguntas.leerPreguntasDeLaSemana.mockResolvedValueOnce([seApaga])
    const arbol = elementos(await PreguntasDeInteres())
    expect(pesosDatos.leerPesos).toHaveBeenCalledWith(expect.anything())
    expect(arbol.find((e) => e.type === TarjetaQueSeApaga)?.props.anclasEnRed).toBe(2)

    pesosDatos.leerPesos.mockClear()
    preguntas.leerPreguntasDeLaSemana.mockResolvedValueOnce([
      { ...seApaga, estado: "respondida" },
      pregunta(2, "pendiente"),
    ])
    await PreguntasDeInteres()
    expect(pesosDatos.leerPesos).not.toHaveBeenCalled()
  })

  it("keeps «Anclar» on a fading card, logged, when the anchors cannot be read (3c)", async () => {
    const consola = vi.spyOn(console, "error").mockImplementation(() => undefined)
    pesosDatos.leerPesos.mockRejectedValueOnce(new Error("caída"))
    const seApaga: PreguntaDeInteres = {
      ...pregunta(1, "pendiente"),
      tipo: "se_apaga",
      renovadoEn: "2026-08-01T00:00:00Z",
    }
    preguntas.leerPreguntasDeLaSemana.mockResolvedValueOnce([seApaga])
    const arbol = elementos(await PreguntasDeInteres())
    expect(arbol.find((e) => e.type === TarjetaQueSeApaga)?.props.anclasEnRed).toBe(0)
    expect(consola).toHaveBeenCalledWith("No pude leer las anclas para las preguntas", expect.any(Error))
  })

  it("says the week is done when every question is, both in the live region", async () => {
    preguntas.leerPreguntasDeLaSemana.mockResolvedValueOnce([pregunta(1, "respondida"), pregunta(2, "calificada")])
    expect(estado(elementos(await PreguntasDeInteres()))).toEqual(["2 de 2", LISTO])
  })

  it("keeps the live region mounted with the progress while questions are pending", async () => {
    preguntas.leerPreguntasDeLaSemana.mockResolvedValueOnce([pregunta(1, "respondida"), pregunta(2, "pendiente")])
    expect(estado(elementos(await PreguntasDeInteres()))).toEqual(["1 de 2"])
  })

  it("keeps the live region mounted, empty of progress, when there is nothing to ask", async () => {
    expect(estado(elementos(await PreguntasDeInteres()))).toEqual(["Esta semana no tengo nada que preguntarte."])
  })

  it("says it cannot measure its hits yet while no network has 5 guesses this month", async () => {
    adivinado.leerAciertos.mockResolvedValue({ aciertos: 2, total: 4 })
    expect(textos(elementos(await PreguntasDeInteres()))).toContain(SIN_ACIERTOS)
  })

  it("shows the month's hits of each network that has them, and no «aún no» line then", async () => {
    adivinado.leerAciertos.mockImplementation(async (_db: unknown, red: unknown) =>
      red === "linkedin" ? { aciertos: 8, total: 10 } : { aciertos: 1, total: 2 },
    )
    const t = textos(elementos(await PreguntasDeInteres()))
    expect(t).toContain("Este mes acerté 8 de 10 en LinkedIn")
    expect(t.some((x) => x.includes("Instagram"))).toBe(false)
    expect(t).not.toContain(SIN_ACIERTOS)
  })

  it("leaves the hits out, logged, when they cannot be read, without claiming there are none", async () => {
    const consola = vi.spyOn(console, "error").mockImplementation(() => {})
    adivinado.leerAciertos.mockRejectedValue(new Error("caída"))
    const t = textos(elementos(await PreguntasDeInteres()))
    expect(t.some((x) => x.startsWith("Este mes acerté"))).toBe(false)
    expect(t).not.toContain(SIN_ACIERTOS)
    expect(consola).toHaveBeenCalledWith("No pude leer los aciertos del mes", expect.any(Error))
  })
})
