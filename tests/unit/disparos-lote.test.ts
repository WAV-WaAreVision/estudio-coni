// @vitest-environment node
import { describe, expect, it, vi } from "vitest"
import { disparosDeBibliotecaDeEntorno } from "@/lib/acciones/disparos-entorno"

const { batchTrigger } = vi.hoisted(() => ({
  batchTrigger: vi.fn(async (_tarea: string, _items: { payload: unknown; options: unknown }[]) => ({ batchId: "b" })),
}))
vi.mock("@trigger.dev/sdk", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@trigger.dev/sdk")>()),
  tasks: { batchTrigger },
  idempotencyKeys: { create: vi.fn(async (clave: string) => `global:${clave}`) },
}))

describe("materialesDeLote", () => {
  it("starts one run per material under the attempt, in calls of 500", async () => {
    const ids = Array.from({ length: 501 }, (_, n) => `m${n}`)
    await disparosDeBibliotecaDeEntorno({ TRIGGER_SECRET_KEY: "tr_prueba" }).materialesDeLote(ids, "i1")

    expect(batchTrigger.mock.calls.map(([tarea, items]) => [tarea, items.length])).toEqual([
      ["procesar-material-de-lote", 500],
      ["procesar-material-de-lote", 1],
    ])
    expect(batchTrigger.mock.calls[1]?.[1]).toEqual([
      {
        payload: { materialId: "m500" },
        options: { idempotencyKey: "global:procesar-material:m500:i1", idempotencyKeyTTL: "10m" },
      },
    ])
  })
})
