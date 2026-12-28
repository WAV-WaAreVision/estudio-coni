import { render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

vi.mock("@/lib/sesion/coni", () => ({ exigirConi: async () => ({ db: {} }) }))
vi.mock("@/lib/datos/biblioteca", () => ({ listarAutores: async () => [], listarFuentes: async () => [] }))
vi.mock("@/lib/datos/pausas", () => ({ leerPausasAbiertas: async () => [] }))
vi.mock("@/app/(app)/biblioteca/subir/formulario-de-subida", () => ({
  FormularioDeSubida: ({ encabezado }: { encabezado: React.ReactNode }) => encabezado,
}))
vi.mock("@/app/(app)/biblioteca/subir/carpeta/subir-carpeta", () => ({ SubirCarpeta: () => null }))
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND")
  },
}))

import Carpeta from "@/app/(app)/biblioteca/subir/carpeta/page"
import Subir from "@/app/(app)/biblioteca/subir/page"

afterEach(() => vi.unstubAllEnvs())

describe("the folder screen while it is closed", () => {
  it("offers no link and its address does not exist", async () => {
    vi.stubEnv("SUBIR_CARPETA_ABIERTA", "")
    render(await Subir())
    expect(screen.getByRole("heading", { name: "Subir material" })).toBeInTheDocument()
    expect(screen.queryByRole("link", { name: "Subir una carpeta" })).toBeNull()
    await expect(Carpeta()).rejects.toThrow("NEXT_NOT_FOUND")
  })
  it("offers the link where it was opened", async () => {
    vi.stubEnv("SUBIR_CARPETA_ABIERTA", "1")
    render(await Subir())
    expect(screen.getByRole("link", { name: "Subir una carpeta" })).toHaveAttribute("href", "/biblioteca/subir/carpeta")
  })
})
