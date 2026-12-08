import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"
import { IdeaPropia } from "@/app/(app)/ideas/idea-propia"
import { TEXTOS_DEL_BORRADOR } from "@/components/borrador-recuperado"
import { claveDeBorrador } from "@/lib/dominio/borrador"
import { pilaresParaElegir } from "@/lib/dominio/pilares"
import { PILARES_DE_PRUEBA } from "../fixtures/pilares"

const PILARES = pilaresParaElegir(PILARES_DE_PRUEBA).map(({ slug, nombre, nombreCorto, red, angulos }) => ({
  slug,
  nombre,
  nombreCorto,
  red,
  angulos: angulos.map(({ id, slug: deAngulo, nombre: deNombre }) => ({ id, slug: deAngulo, nombre: deNombre })),
}))
const PSICOLOGIA = "Psicología en la mesa: la psicología donde se construye la IA"

function montar() {
  const crear = vi.fn(async () => ({ ok: true as const, id: "nueva" }))
  const proponer = vi.fn(async () => ({
    ok: true as const,
    propuesta: { pilar: "psicologia-en-la-mesa", formato: "Mito o realidad", alertas: [], angulo: "lo-que-construyo" },
  }))
  render(<IdeaPropia proponer={proponer} crear={crear} pilares={PILARES} alGuardar={vi.fn()} alVolver={vi.fn()} />)
  return { crear }
}

async function proponer() {
  fireEvent.change(screen.getByLabelText("Tu idea"), { target: { value: "Construyo un modelo." } })
  fireEvent.click(screen.getByRole("button", { name: "Proponer pilar y alertas, cuesta cerca de US$ 0,10" }))
  await screen.findByRole("group", { name: "Ángulo" })
  // The confirmation shows before the proposal's transition ends; a tap while it is busy is ignored by design.
  await waitFor(() => expect(screen.getByRole("button", { name: "Guardar idea" })).not.toHaveAttribute("aria-busy"))
}

describe("IdeaPropia, its price", () => {
  it("prices «Proponer pilar y alertas» before she taps it", () => {
    montar()
    expect(
      screen.getByRole("button", { name: "Proponer pilar y alertas, cuesta cerca de US$ 0,10" }),
    ).toBeInTheDocument()
  })
})

describe("IdeaPropia con ángulos", () => {
  it("shows Claude's angle under the pillar, and saves it", async () => {
    const { crear } = montar()
    await proponer()
    expect(screen.getByRole("radio", { name: "Lo que construyo" })).toBeChecked()
    fireEvent.click(screen.getByRole("button", { name: "Guardar idea" }))
    await waitFor(() => expect(crear).toHaveBeenCalledWith(expect.objectContaining({ angulo: "lo-que-construyo" })))
  })

  it("hides the angles for a pillar without them and forgets the angle when the pillar changes", async () => {
    const { crear } = montar()
    await proponer()
    fireEvent.click(screen.getByRole("radio", { name: "Mujeres líderes, IA y síndrome del impostor" }))
    expect(screen.queryByRole("group", { name: "Ángulo" })).toBeNull()
    fireEvent.click(screen.getByRole("radio", { name: PSICOLOGIA }))
    expect(screen.getByRole("radio", { name: "Sin ángulo" })).toBeChecked()
    fireEvent.click(screen.getByRole("button", { name: "Guardar idea" }))
    await waitFor(() => expect(crear).toHaveBeenCalledWith(expect.objectContaining({ angulo: null })))
  })

  it("saves once when she taps twice", async () => {
    const { crear } = montar()
    await proponer()
    const guardar = screen.getByRole("button", { name: "Guardar idea" })
    fireEvent.click(guardar)
    fireEvent.click(guardar)
    await waitFor(() => expect(crear).toHaveBeenCalledTimes(1))
  })
})

describe("IdeaPropia, drafts (28d)", () => {
  const GANCHO = claveDeBorrador("idea-propia-gancho", "nuevo")
  const TEMA = claveDeBorrador("idea-propia-tema", "nuevo")

  it("brings back her idea and its topic after she left, each on «Usarlo»", async () => {
    const primera = render(
      <IdeaPropia proponer={vi.fn()} crear={vi.fn()} pilares={PILARES} alGuardar={vi.fn()} alVolver={vi.fn()} />,
    )
    fireEvent.change(screen.getByLabelText("Tu idea"), { target: { value: "Tu pareja te revisa el celular." } })
    fireEvent.change(screen.getByLabelText("De qué trata (si quieres)"), { target: { value: "Celos y control." } })
    primera.unmount()

    montar()
    expect(await screen.findAllByText(TEXTOS_DEL_BORRADOR.recuperado)).toHaveLength(2)
    for (const boton of screen.getAllByRole("button", { name: TEXTOS_DEL_BORRADOR.usar })) fireEvent.click(boton)
    expect(screen.getByLabelText("Tu idea")).toHaveValue("Tu pareja te revisa el celular.")
    expect(screen.getByLabelText("De qué trata (si quieres)")).toHaveValue("Celos y control.")
  })

  it("clears both drafts once the idea is saved, so the next one starts empty", async () => {
    const { crear } = montar()
    fireEvent.change(screen.getByLabelText("De qué trata (si quieres)"), { target: { value: "Celos y control." } })
    await proponer()
    window.dispatchEvent(new Event("pagehide"))
    expect(window.localStorage.getItem(GANCHO)).not.toBeNull()
    fireEvent.click(screen.getByRole("button", { name: "Guardar idea" }))
    await waitFor(() => expect(crear).toHaveBeenCalled())
    await waitFor(() => expect(window.localStorage.getItem(GANCHO)).toBeNull())
    expect(window.localStorage.getItem(TEMA)).toBeNull()
  })

  it("keeps the draft when saving fails", async () => {
    const crear = vi.fn(async () => ({ ok: false as const, error: "No pude guardar tu idea." }))
    const proponerOk = vi.fn(async () => ({
      ok: true as const,
      propuesta: { pilar: "psicologia-en-la-mesa", formato: "Mito o realidad", alertas: [], angulo: null },
    }))
    render(<IdeaPropia proponer={proponerOk} crear={crear} pilares={PILARES} alGuardar={vi.fn()} alVolver={vi.fn()} />)
    fireEvent.change(screen.getByLabelText("Tu idea"), { target: { value: "Construyo un modelo." } })
    fireEvent.click(screen.getByRole("button", { name: "Proponer pilar y alertas, cuesta cerca de US$ 0,10" }))
    const guardar = await screen.findByRole("button", { name: "Guardar idea" })
    await waitFor(() => expect(guardar).not.toHaveAttribute("aria-busy"))
    fireEvent.click(guardar)
    expect(await screen.findByText("No pude guardar tu idea.")).toBeInTheDocument()
    window.dispatchEvent(new Event("pagehide"))
    expect(window.localStorage.getItem(GANCHO)).not.toBeNull()
  })
})
