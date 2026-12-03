import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"

type Respuesta = { ok: true } | { ok: false; error: string }

const { acciones } = vi.hoisted(() => ({
  acciones: {
    cambiarListaAccion: vi.fn(async (..._: unknown[]): Promise<Respuesta> => ({ ok: true })),
    descartarBorradorAccion: vi.fn(async (..._: unknown[]): Promise<Respuesta> => ({ ok: true })),
    publicarListaAccion: vi.fn(async (..._: unknown[]): Promise<Respuesta> => ({ ok: true })),
    volverAVersionAccion: vi.fn(async (..._: unknown[]): Promise<Respuesta> => ({ ok: true })),
    asignarOtrosAccion: vi.fn(async (..._: unknown[]): Promise<Respuesta> => ({ ok: true })),
    confirmarOtrosAccion: vi.fn(async (..._: unknown[]): Promise<Respuesta> => ({ ok: true })),
  },
}))
vi.mock("@/app/(app)/ajustes/listas/acciones", () => acciones)
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }) }))

import { VolverAVersion } from "@/app/(app)/ajustes/listas/[clave]/historial/volver-a-version"
import { TEXTOS_DE_LISTAS } from "@/lib/dominio/listas"

beforeEach(() => acciones.volverAVersionAccion.mockClear())

describe("VolverAVersion", () => {
  it("names what changes and goes back only after its confirmation", async () => {
    const lineas = ["Vuelve «Mito».", TEXTOS_DE_LISTAS.fusionesQuedan]
    render(<VolverAVersion clave="gancho" versionId={7} lineas={lineas} />)
    fireEvent.click(screen.getByRole("button", { name: TEXTOS_DE_LISTAS.volverAEsta }))
    expect(screen.getAllByRole("listitem").map((li) => li.textContent)).toEqual(lineas)
    expect(screen.getByText(TEXTOS_DE_LISTAS.preguntaVolver)).toBeVisible()
    expect(acciones.volverAVersionAccion).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole("button", { name: TEXTOS_DE_LISTAS.volverAEsta }))
    await waitFor(() => expect(acciones.volverAVersionAccion).toHaveBeenCalledWith({ clave: "gancho", versionId: 7 }))
  })
})
