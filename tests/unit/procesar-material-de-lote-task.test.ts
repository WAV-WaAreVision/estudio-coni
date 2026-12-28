// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest"
import { COLA_DE_LOTES } from "../../trigger/procesar-material-de-lote"

interface Opciones {
  id: string
  queue?: unknown
  run: (payload: { materialId: string }, params: { ctx: { run: { id: string } } }) => Promise<unknown>
  onFailure: (params: unknown) => Promise<void>
}

const { tareas, trigger, procesarMaterial, alFallarMaterial } = vi.hoisted(() => ({
  tareas: new Map<string, unknown>(),
  trigger: vi.fn(async (..._: unknown[]) => ({ id: "run_2" })),
  procesarMaterial: vi.fn(),
  alFallarMaterial: vi.fn(async (..._: unknown[]) => {}),
}))
vi.mock("@trigger.dev/sdk", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@trigger.dev/sdk")>()),
  schemaTask: (opciones: Opciones) => {
    tareas.set(opciones.id, opciones)
    return { id: opciones.id, trigger: (...args: unknown[]) => trigger(opciones.id, ...args) }
  },
  idempotencyKeys: { create: async (clave: string) => `global:${clave}` },
}))
vi.mock("@/lib/ingesta/procesar", () => ({ procesarMaterial }))
vi.mock("@/lib/ingesta/falla-material", () => ({ alFallarMaterial }))
vi.mock("@/lib/produccion/deps-reales", () => ({
  depsFalla: () => ({}),
  depsProcesar: async (corrida: string, seguir: (id: string) => Promise<void>) => ({ corrida, seguir }),
}))

const MATERIAL = "11111111-2222-4333-8444-555555555555"

function tarea(id: string): Opciones {
  const opciones = tareas.get(id)
  if (!opciones) throw new Error(`No se declaró la tarea ${id}`)
  return opciones as Opciones
}

beforeEach(() => {
  trigger.mockClear()
  alFallarMaterial.mockClear()
  // A long material: the run hands it over.
  procesarMaterial.mockImplementation(async (deps: { seguir: (id: string) => Promise<void> }, id: string) => {
    await deps.seguir(id)
    return { resultado: "sigue" }
  })
})

describe("procesar-material-de-lote", () => {
  it("runs in its own queue of two, so a single upload never waits behind a folder", () => {
    expect(COLA_DE_LOTES).toMatchObject({ name: "material-de-lote", concurrencyLimit: 2 })
    expect(tarea("procesar-material-de-lote").queue).toBe(COLA_DE_LOTES)
    expect(tarea("procesar-material").queue).not.toBe(COLA_DE_LOTES)
  })

  it("goes on in a run of the same task that passes ahead of the rest of the folder", async () => {
    await tarea("procesar-material-de-lote").run({ materialId: MATERIAL }, { ctx: { run: { id: "run_1" } } })

    expect(trigger).toHaveBeenCalledExactlyOnceWith(
      "procesar-material-de-lote",
      { materialId: MATERIAL },
      {
        idempotencyKey: `global:procesar-material:${MATERIAL}:sigue-run_1`,
        idempotencyKeyTTL: "1d",
        ttl: "1h",
        priority: 604_800,
      },
    )
  })

  it.each(["procesar-material", "procesar-material-de-lote"])("tells which task failed: %s", async (id) => {
    const error = new Error("boom")

    await tarea(id).onFailure({ payload: { materialId: MATERIAL }, error, ctx: { run: { id: "run_1" }, task: { id } } })

    expect(alFallarMaterial).toHaveBeenCalledExactlyOnceWith(
      {},
      { materialId: MATERIAL, corrida: "run_1", tarea: id, error },
    )
  })
})
