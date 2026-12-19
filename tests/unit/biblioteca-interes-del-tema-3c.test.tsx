import { render, screen, within } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

vi.mock("@/app/(app)/biblioteca/acciones", () => ({
  calificarTemaAccion: vi.fn(),
  anclarTemaAccion: vi.fn(),
  soltarTemaAccion: vi.fn(),
}))
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }) }))

import { InteresDelTema } from "@/app/(app)/biblioteca/temas/[id]/interes-del-tema"
import { PanelDeTema } from "@/app/(app)/biblioteca/temas/panel-de-tema"
import { TablaDeTemas } from "@/app/(app)/biblioteca/temas/tabla-de-temas"
import { TarjetaDeTema } from "@/app/(app)/biblioteca/temas/tarjeta-de-tema"
import type { TemaResumido } from "@/lib/dominio/biblioteca/temas"
import type { Peso } from "@/lib/dominio/interes-con-peso"

const AHORA = Date.parse("2026-12-19T12:00:00Z")
const ID = "00000000-0000-4000-8000-000000000001"
const peso = (p: Partial<Peso> = {}): Peso => ({
  nivel: "alto",
  peso: 0.4,
  valor: 0.4,
  anclado: false,
  renovadoEn: new Date(AHORA - 125 * 86_400_000).toISOString(),
  seApaga: true,
  ...p,
})
const tema: TemaResumido = {
  id: ID,
  nombre: "Duelo",
  descripcion: null,
  pilarId: null,
  ideas: 4,
  autores: 2,
  tratado: false,
}

describe("3c on Temas", () => {
  it("the topic page shows «Anclar» and the fading line per network", () => {
    render(
      <InteresDelTema
        temaId={ID}
        interes={{ linkedin: { nivel: "alto", creadaEn: peso().renovadoEn } }}
        adivinanzas={{}}
        pesos={{ linkedin: peso() }}
        anclas={{ instagram: 0, linkedin: 3 }}
        ahora={AHORA}
      />,
    )
    expect(screen.getByRole("button", { name: "Anclar en LinkedIn" })).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Anclar en Instagram" })).toBeNull()
    expect(screen.getByText("Se está apagando: lo calificaste hace 4 meses")).toBeInTheDocument()
  })

  it("the side panel anchors in its network and says the limit", () => {
    render(
      <PanelDeTema
        tema={tema}
        filtros={{ red: "linkedin" }}
        calificacion={{ nivel: "alto", creadaEn: peso().renovadoEn }}
        peso={peso({ seApaga: false, peso: 1, valor: 1 })}
        anclasEnRed={10}
        ahora={AHORA}
      />,
    )
    expect(
      screen.getByText("Ya tienes 10 temas anclados en LinkedIn. Suelta uno para anclar otro."),
    ).toBeInTheDocument()
  })

  it("the phone card shows the short mark", () => {
    render(
      <ul>
        <TarjetaDeTema tema={tema} red="linkedin" calificacion={null} peso={peso({ anclado: true, seApaga: false })} />
      </ul>,
    )
    expect(screen.getByText("Anclado")).toBeInTheDocument()
  })

  it("the table marks a fading row under its name", () => {
    render(
      <TablaDeTemas
        temas={[tema]}
        filtros={{ red: "linkedin" }}
        seleccion={null}
        calificaciones={new Map()}
        pesos={new Map([[ID, peso()]])}
      />,
    )
    const fila = screen.getByRole("row", { name: /Duelo/ })
    expect(within(fila).getByText("Se apaga")).toBeInTheDocument()
  })
})
