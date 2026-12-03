// @vitest-environment node

import { beforeEach, describe, expect, it, vi } from "vitest"

type Respuesta = { ok: true } | { ok: false; error: string }

const { conSesionDeConi, revalidatePath } = vi.hoisted(() => ({
  conSesionDeConi: vi.fn(async (..._: unknown[]): Promise<Respuesta> => ({ ok: true })),
  revalidatePath: vi.fn(),
}))
vi.mock("next/cache", () => ({ revalidatePath }))
vi.mock("@/lib/acciones/servidor", () => ({ conSesionDeConi }))

import {
  asignarOtrosAccion,
  cambiarListaAccion,
  confirmarOtrosAccion,
  descartarBorradorAccion,
  publicarListaAccion,
  volverAVersionAccion,
} from "@/app/(app)/ajustes/listas/acciones"

beforeEach(() => vi.clearAllMocks())

const MARCA = "00000000-0000-4000-8000-000000000001"

const acciones = [
  ["cambiarLista", () => cambiarListaAccion({ clave: "gancho", operacion: { accion: "retira", valor: "mito" } })],
  ["descartarBorrador", () => descartarBorradorAccion({ clave: "gancho", revision: 1 })],
  ["publicarLista", () => publicarListaAccion({ clave: "gancho", motivo: "Ordenar", revision: 1 })],
  ["volverAVersion", () => volverAVersionAccion({ clave: "gancho", versionId: 1 })],
  ["asignarOtros", () => asignarOtrosAccion({ marcas: [MARCA], valor: "techo_profesional" })],
  ["confirmarOtros", () => confirmarOtrosAccion({ marcas: [MARCA] })],
] as const

describe("the lists' server actions", () => {
  // A publication or an assignment changes the Biblioteca's labels, «Mis tipos» in Ajustes (a hook fusion) and the
  // weekly batch Inicio counts: the whole app redraws, as the other modules whose changes reach several screens do.
  it.each(acciones)("%s redraws the whole app when it worked", async (_nombre, accion) => {
    expect(await accion()).toEqual({ ok: true })
    expect(revalidatePath).toHaveBeenCalledWith("/", "layout")
  })

  it("redraws nothing when the action was refused", async () => {
    conSesionDeConi.mockResolvedValueOnce({ ok: false, error: "La lista cambió mientras la editabas." })
    expect(await publicarListaAccion({ clave: "gancho", motivo: "Ordenar", revision: 1 })).toEqual({
      ok: false,
      error: "La lista cambió mientras la editabas.",
    })
    expect(revalidatePath).not.toHaveBeenCalled()
  })
})
