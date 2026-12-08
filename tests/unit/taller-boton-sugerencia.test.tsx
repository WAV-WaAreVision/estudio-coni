import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { BotonCombinar } from "@/app/(app)/biblioteca/taller/boton-combinar"

const { combinar } = vi.hoisted(() => ({
  combinar: vi.fn(async (_entrada: unknown) => ({ ok: true as const, combinacionId: "c1" })),
}))
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }))
vi.mock("@/app/(app)/biblioteca/taller/acciones", () => ({ combinarAccion: (e: unknown) => combinar(e) }))

beforeEach(() => combinar.mockClear())

describe("BotonCombinar with a suggestion", () => {
  it("sends the suggestion when the entry came from one", async () => {
    render(<BotonCombinar temas={["a", "b"]} entrada="taller" ideaOrigen={null} sugerenciaId="s1" bloqueo={null} />)
    fireEvent.click(screen.getByRole("button", { name: /^Combinar, cuesta/ }))
    await waitFor(() =>
      expect(combinar).toHaveBeenCalledWith({
        temas: ["a", "b"],
        entrada: "taller",
        ideaOrigen: null,
        sugerenciaId: "s1",
      }),
    )
  })

  it("sends no suggestion when there is none", async () => {
    render(<BotonCombinar temas={["a", "b"]} entrada="temas" ideaOrigen={null} bloqueo={null} />)
    fireEvent.click(screen.getByRole("button", { name: /^Combinar, cuesta/ }))
    await waitFor(() =>
      expect(combinar).toHaveBeenCalledWith({
        temas: ["a", "b"],
        entrada: "temas",
        ideaOrigen: null,
        sugerenciaId: null,
      }),
    )
  })
})
