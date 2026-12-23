import { render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"
import { SeleccionDeTemas } from "@/app/(app)/biblioteca/taller/seleccion-de-temas"

const A = { id: "11111111-1111-4111-8111-111111111111", nombre: "Impostor" }
const B = { id: "22222222-2222-4222-8222-222222222222", nombre: "TDAH" }
const C = { id: "33333333-3333-4333-8333-333333333333", nombre: "Pareja" }
const SUGERENCIA = "44444444-4444-4444-8444-444444444444"
const TALLER = { entrada: "taller", ideaOrigen: null } as const

describe("SeleccionDeTemas", () => {
  it("keeps desde=buscador in the links when the combination came from the search", () => {
    render(
      <SeleccionDeTemas
        elegidos={[A, B]}
        disponibles={[A, B, C]}
        busqueda=""
        origen={{ entrada: "buscador", ideaOrigen: null }}
        sugerencia={null}
      />,
    )
    expect(screen.getByRole("link", { name: "Pareja" })).toHaveAttribute(
      "href",
      `/biblioteca/taller?temas=${A.id},${B.id},${C.id}&desde=buscador`,
    )
  })

  it("keeps the suggestion when she adds a third topic or searches", () => {
    const { container } = render(
      <SeleccionDeTemas
        elegidos={[A, B]}
        disponibles={[A, B, C]}
        busqueda=""
        origen={TALLER}
        sugerencia={SUGERENCIA}
      />,
    )
    expect(screen.getByRole("link", { name: "Pareja" })).toHaveAttribute(
      "href",
      `/biblioteca/taller?temas=${A.id},${B.id},${C.id}&sugerencia=${SUGERENCIA}`,
    )
    expect(container.querySelector('input[type="hidden"][name="sugerencia"]')).toHaveAttribute("value", SUGERENCIA)
  })

  it("adds no suggestion to the links when none is attached", () => {
    render(<SeleccionDeTemas elegidos={[A]} disponibles={[A, B]} busqueda="" origen={TALLER} sugerencia={null} />)
    expect(screen.getByRole("link", { name: "TDAH" })).toHaveAttribute(
      "href",
      `/biblioteca/taller?temas=${A.id},${B.id}`,
    )
  })
})
