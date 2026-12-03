import { render, screen, within } from "@testing-library/react"
import { describe, expect, it } from "vitest"
import { NavDeListas } from "@/app/(app)/ajustes/listas/nav-de-listas"
import { LISTAS_EDITABLES, type ResumenDeListas, TEXTOS_DE_LISTAS } from "@/lib/dominio/listas"

const resumen: ResumenDeListas = {
  listas: LISTAS_EDITABLES.map((lista) => ({ lista, conBorrador: lista.clave === "dolor-linkedin" })),
  noCalzo: 88,
}

describe("NavDeListas", () => {
  it("links the eight lists and Lo que no calzó, marking the open one and the one with a draft", () => {
    render(<NavDeListas resumen={resumen} activa="emocion" />)
    expect(screen.getAllByRole("link").map((e) => e.getAttribute("href"))).toEqual([
      "/ajustes/listas/tipo",
      "/ajustes/listas/evidencia",
      "/ajustes/listas/publico-linkedin",
      "/ajustes/listas/publico-instagram",
      "/ajustes/listas/dolor-linkedin",
      "/ajustes/listas/dolor-instagram",
      "/ajustes/listas/emocion",
      "/ajustes/listas/gancho",
      "/ajustes/listas/no-calzo",
    ])
    expect(screen.getByRole("link", { name: /^Emoción/ })).toHaveAttribute("aria-current", "page")
    expect(
      within(screen.getByRole("link", { name: /^Dolor en LinkedIn/ })).getByText(TEXTOS_DE_LISTAS.sinPublicar),
    ).toBeVisible()
    expect(within(screen.getByRole("link", { name: /^Lo que no calzó/ })).getByText("88 etiquetas")).toBeVisible()
    expect(screen.getAllByRole("link").filter((e) => e.getAttribute("aria-current"))).toHaveLength(1)
  })
})
