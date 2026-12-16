import { render, screen, within } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"

vi.mock("@/app/(app)/biblioteca/acciones", () => ({
  confirmarVozAccion: vi.fn(),
  crearAutorAccion: vi.fn(),
  urlDelFragmentoAccion: vi.fn(),
}))
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }) }))

import { VocesDeLaSemana } from "@/app/(app)/biblioteca/etiquetas/revisar/voces-de-la-semana"
import { VocesDelMaterial } from "@/app/(app)/biblioteca/materiales/[id]/voces-del-material"
import { vozDeLaSemana } from "@/lib/dominio/biblioteca/lote-de-etiquetas"
import type { VozDelMaterial } from "@/lib/dominio/biblioteca/voces"

const VIDEO = "https://youtu.be/z2TSHNK8fY8"
const MATERIAL = {
  id: "cccccccc-0000-4000-8000-000000000001",
  titulo: "Panel 1 - AI4MH Symposium 2026",
  tipo: "link",
  origen_url: VIDEO,
  archivo_clave: null,
  borrar_desde: null,
}
// Its name was read on screen: no phrase, only the second it first appears.
const EN_PANTALLA: VozDelMaterial = {
  id: "bbbbbbbb-0000-4000-8000-000000000002",
  etiqueta: "speaker_3",
  rol: "expositor",
  nombre: "Kilian M. Pohl",
  autorId: null,
  frase: null,
  segundo: null,
  estado: "propuesta",
  afirmaciones: 4,
  nombreDeClaude: true,
  ideasDescartadas: false,
  origenDelNombre: "pantalla",
  primerSegundo: 70,
  nombrePropuesto: "Kilian M. Pohl",
}

const enlaces = () =>
  within(screen.getByRole("listitem"))
    .getAllByRole("link")
    .map((a) => [a.textContent, a.getAttribute("href")])

describe("VocesDeLaSemana", () => {
  it("gives a name read on screen «Escuchar» and the same video link as the material's page", () => {
    const { unmount } = render(<VocesDelMaterial voces={[EN_PANTALLA]} autores={[]} video={VIDEO} />)
    const delMaterial = enlaces()
    unmount()

    render(
      <VocesDeLaSemana
        voces={[vozDeLaSemana({ posicion: 1, hecha: false }, { voz: EN_PANTALLA, material: MATERIAL })]}
        autores={[]}
      />,
    )
    const delLote = enlaces()
    expect(delLote).toEqual(expect.arrayContaining(delMaterial))
    expect(delMaterial).toEqual([["escúchala en el video (1:10)", expect.stringContaining("70")]])
    expect(delLote.map(([texto]) => texto)).toContain("▶ Kilian M. Pohl · 1:10")
  })
})
