// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest"
import type { z } from "zod"

const DB = { soy: "el cliente de Coni" }
const A = "c0000000-0000-4000-8000-000000000001"
const B = "c0000000-0000-4000-8000-000000000002"

const { lib, revalidatePath } = vi.hoisted(() => ({
  revalidatePath: vi.fn(),
  lib: {
    agregarAColeccion: vi.fn(async (..._: unknown[]) => ({
      ok: true as const,
      coleccion: { id: "x", nombre: "Una" },
      yaEstaba: false,
    })),
    quitarDeColeccion: vi.fn(async (..._: unknown[]) => ({ ok: true as const })),
    renombrarColeccion: vi.fn(async (..._: unknown[]) => ({
      ok: false as const,
      error: "Ya tienes una colección con ese nombre.",
    })),
    borrarColeccion: vi.fn(async (..._: unknown[]) => ({ ok: true as const })),
  },
}))

vi.mock("next/cache", () => ({ revalidatePath }))
vi.mock("@/lib/acciones/colecciones", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/acciones/colecciones")>()),
  ...lib,
}))
vi.mock("@/lib/acciones/servidor", () => ({
  conSesionDeConi: vi.fn(
    async (
      _nombre: string,
      esquema: z.ZodType,
      entrada: unknown,
      trabajo: (db: unknown, datos: unknown) => Promise<unknown>,
    ) => {
      const datos = esquema.safeParse(entrada)
      return datos.success ? trabajo(DB, datos.data) : { ok: false, error: "solicitud" }
    },
  ),
}))

import {
  agregarAColeccionAccion,
  borrarColeccionAccion,
  quitarDeColeccionAccion,
  renombrarColeccionAccion,
} from "@/app/(app)/biblioteca/colecciones/acciones"

afterEach(() => vi.clearAllMocks())

describe("collection actions", () => {
  it("saves with Coni's client and the trimmed name, then refreshes Colecciones and Buscar", async () => {
    expect(await agregarAColeccionAccion({ nombreNuevo: "  Una ", afirmacionId: A, busquedaId: B })).toMatchObject({
      ok: true,
    })
    expect(lib.agregarAColeccion).toHaveBeenCalledWith(
      { db: DB },
      { nombreNuevo: "Una", afirmacionId: A, busquedaId: B },
    )
    expect(revalidatePath).toHaveBeenCalledWith("/biblioteca/colecciones", "layout")
    expect(revalidatePath).toHaveBeenCalledWith("/biblioteca/buscar")
  })

  it("refuses both or neither of a collection and a new name, and a bad id", async () => {
    expect(await agregarAColeccionAccion({ afirmacionId: A })).toEqual({ ok: false, error: "solicitud" })
    expect(await agregarAColeccionAccion({ coleccionId: B, nombreNuevo: "Una", afirmacionId: A })).toEqual({
      ok: false,
      error: "solicitud",
    })
    expect(await agregarAColeccionAccion({ coleccionId: "x", afirmacionId: A })).toEqual({
      ok: false,
      error: "solicitud",
    })
    expect(lib.agregarAColeccion).not.toHaveBeenCalled()
    expect(revalidatePath).not.toHaveBeenCalled()
  })

  it("passes a refusal through without refreshing", async () => {
    expect(await renombrarColeccionAccion({ coleccionId: A, nombre: "Otra" })).toEqual({
      ok: false,
      error: "Ya tienes una colección con ese nombre.",
    })
    expect(revalidatePath).not.toHaveBeenCalled()
  })

  it("takes an idea out and deletes a collection", async () => {
    expect(await quitarDeColeccionAccion({ coleccionId: A, afirmacionId: B })).toEqual({ ok: true })
    expect(await borrarColeccionAccion({ coleccionId: A })).toEqual({ ok: true })
    expect(lib.quitarDeColeccion).toHaveBeenCalledWith({ db: DB }, { coleccionId: A, afirmacionId: B })
    expect(lib.borrarColeccion).toHaveBeenCalledWith({ db: DB }, { coleccionId: A })
    expect(revalidatePath).toHaveBeenCalledWith("/biblioteca/colecciones", "layout")
    expect(revalidatePath).toHaveBeenCalledWith("/biblioteca/buscar")
  })
})
