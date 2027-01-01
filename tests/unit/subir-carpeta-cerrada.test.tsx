import { render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"

vi.mock("@/lib/ingesta/tarifas-de-lote", () => ({ leerTarifasDeLote: async () => ({}) }))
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

describe("the folder screen and its switch", () => {
  it("offers no link and its address does not exist when it is closed", async () => {
    vi.stubEnv("SUBIR_CARPETA_ABIERTA", "0")
    render(await Subir())
    expect(screen.getByRole("heading", { name: "Subir material" })).toBeInTheDocument()
    expect(screen.queryByRole("link", { name: "Subir una carpeta" })).toBeNull()
    await expect(Carpeta()).rejects.toThrow("NEXT_NOT_FOUND")
  })
  it("offers the link when nothing closes it", async () => {
    vi.stubEnv("SUBIR_CARPETA_ABIERTA", undefined)
    render(await Subir())
    expect(screen.getByRole("link", { name: "Subir una carpeta" })).toHaveAttribute("href", "/biblioteca/subir/carpeta")
  })
})
