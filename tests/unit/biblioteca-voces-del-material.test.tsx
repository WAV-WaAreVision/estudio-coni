import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"

type R = { ok: true } | { ok: false; error: string }
const { confirmarVozAccion, crearAutorAccion } = vi.hoisted(() => ({
  confirmarVozAccion: vi.fn(async (..._: unknown[]): Promise<R> => ({ ok: true })),
  crearAutorAccion: vi.fn(),
}))
vi.mock("@/app/(app)/biblioteca/acciones", () => ({ confirmarVozAccion, crearAutorAccion }))
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }) }))

import { VocesDelMaterial } from "@/app/(app)/biblioteca/materiales/[id]/voces-del-material"
import type { VozDelMaterial } from "@/lib/dominio/biblioteca/voces"

const AUTORES = [
  { id: "a-1", nombre: "Luis Rojas", credencial: null, tipo: "persona", alias: [] },
  { id: "a-2", nombre: "Marta Soto", credencial: null, tipo: "persona", alias: [] },
]
const MODERADOR: VozDelMaterial = {
  id: "v-1",
  etiqueta: "speaker_0",
  rol: "moderador",
  nombre: "Luis Rojas",
  autorId: "a-1",
  frase: null,
  segundo: null,
  estado: "confirmada",
  afirmaciones: 2,
  nombreDeClaude: true,
  ideasDescartadas: false,
  origenDelNombre: null,
  primerSegundo: null,
  nombrePropuesto: "Luis Rojas",
}
const ANA: VozDelMaterial = {
  id: "v-2",
  etiqueta: "speaker_1",
  rol: "expositor",
  nombre: "Ana Pérez",
  autorId: null,
  frase: "Le damos la palabra a Ana.",
  segundo: 75,
  estado: "propuesta",
  afirmaciones: 4,
  nombreDeClaude: true,
  ideasDescartadas: false,
  origenDelNombre: null,
  primerSegundo: null,
  nombrePropuesto: "Ana Pérez",
}
const PUBLICO: VozDelMaterial = {
  id: "v-3",
  etiqueta: "speaker_2",
  rol: "publico",
  nombre: "Público",
  autorId: null,
  frase: null,
  segundo: null,
  estado: "confirmada",
  afirmaciones: 0,
  nombreDeClaude: false,
  ideasDescartadas: true,
  origenDelNombre: null,
  primerSegundo: null,
  nombrePropuesto: "Público",
}
const VOCES = [MODERADOR, ANA, PUBLICO]

const region = () => screen.getByRole("region", { name: "Voces" })
const fila = (nombre: string) => {
  const item = within(region())
    .getAllByRole("listitem")
    .find((li) => within(li).queryByText(nombre) !== null)
  if (!item) throw new Error(`No está la voz ${nombre}`)
  return item
}

beforeEach(() => vi.clearAllMocks())

describe("VocesDelMaterial", () => {
  it("shows nothing for a material without voices", () => {
    const { container } = render(<VocesDelMaterial voces={[]} autores={AUTORES} video={null} />)
    expect(container).toBeEmptyDOMElement()
  })

  it("lists the voices in order with role, phrase and minute, ideas and state, counting only one to confirm", () => {
    render(<VocesDelMaterial voces={VOCES} autores={AUTORES} video={null} />)
    const filas = within(region()).getAllByRole("listitem")
    expect(filas.map((li) => li.textContent)).toEqual([
      expect.stringContaining("Luis Rojas"),
      expect.stringContaining("Ana Pérez"),
      expect.stringContaining("Público"),
    ])
    expect(within(region()).getByText("1 voz por confirmar")).toBeInTheDocument()
    expect(within(fila("Ana Pérez")).getByText("«Le damos la palabra a Ana.» · 01:15")).toBeInTheDocument()
    expect(within(fila("Ana Pérez")).getByText("Expone · 4 ideas · Por confirmar")).toBeInTheDocument()
    expect(within(fila("Luis Rojas")).getByText("Modera · 2 ideas · Confirmada")).toBeInTheDocument()
    expect(within(fila("Luis Rojas")).queryByRole("button", { name: /^Confirmar/ })).toBeNull()
    expect(within(fila("Luis Rojas")).getByRole("button", { name: "Cambiar Luis Rojas" })).toBeInTheDocument()
  })

  it("says a name was taken from the video and links to the second the voice is first heard in the YouTube video", () => {
    const leida = { ...ANA, frase: null, segundo: null, origenDelNombre: "pantalla" as const, primerSegundo: 1290 }
    render(<VocesDelMaterial voces={[leida]} autores={AUTORES} video="https://youtu.be/z2TSHNK8fY8" />)
    const item = fila("Ana Pérez")
    expect(item).toHaveTextContent("Nombre tomado del video · escúchala en el video (21:30)")
    const enlace = within(item).getByRole("link", { name: "escúchala en el video (21:30)" })
    expect(enlace).toHaveAttribute("href", "https://www.youtube.com/watch?v=z2TSHNK8fY8&t=1290s")
    expect(enlace).toHaveAttribute("target", "_blank")
    expect(enlace).toHaveAttribute("rel", "noopener noreferrer")
  })

  it("drops the line once Coni chose another author than the proposed name", () => {
    const cambiada = {
      ...ANA,
      nombre: "Marta Soto",
      autorId: "a-2",
      estado: "confirmada" as const,
      frase: null,
      segundo: null,
      origenDelNombre: "pantalla" as const,
      primerSegundo: 1290,
    }
    render(<VocesDelMaterial voces={[cambiada]} autores={AUTORES} video="https://youtu.be/z2TSHNK8fY8" />)
    expect(within(fila("Marta Soto")).queryByText(/Nombre tomado del video/)).toBeNull()
    expect(within(fila("Marta Soto")).queryByRole("link")).toBeNull()
  })

  it("says a name was taken from the video description (#166)", () => {
    const leida = { ...ANA, frase: null, segundo: null, origenDelNombre: "descripcion" as const, primerSegundo: 30 }
    render(<VocesDelMaterial voces={[leida]} autores={AUTORES} video="https://youtu.be/z2TSHNK8fY8" />)
    expect(within(fila("Ana Pérez")).getByText("Nombre tomado de la descripción del video")).toBeInTheDocument()
    expect(within(fila("Ana Pérez")).queryByRole("link")).toBeNull()
  })

  it("drops the description line once Coni chose another author than the proposed name (#166)", () => {
    const cambiada = {
      ...ANA,
      nombre: "Marta Soto",
      autorId: "a-2",
      estado: "confirmada" as const,
      frase: null,
      segundo: null,
      origenDelNombre: "descripcion" as const,
      primerSegundo: 30,
    }
    render(<VocesDelMaterial voces={[cambiada]} autores={AUTORES} video="https://youtu.be/z2TSHNK8fY8" />)
    expect(within(fila("Marta Soto")).queryByText("Nombre tomado de la descripción del video")).toBeNull()
  })

  it("says only that the name was taken from the video without a YouTube video or a known second", () => {
    const leida = { ...ANA, frase: null, segundo: null, origenDelNombre: "pantalla" as const, primerSegundo: 1290 }
    const { unmount } = render(<VocesDelMaterial voces={[leida]} autores={AUTORES} video={null} />)
    expect(within(fila("Ana Pérez")).getByText("Nombre tomado del video")).toBeInTheDocument()
    expect(within(fila("Ana Pérez")).queryByRole("link")).toBeNull()
    unmount()
    render(
      <VocesDelMaterial
        voces={[{ ...leida, primerSegundo: null }]}
        autores={AUTORES}
        video="https://www.youtube.com/watch?v=z2TSHNK8fY8"
      />,
    )
    expect(within(fila("Ana Pérez")).getByText("Nombre tomado del video")).toBeInTheDocument()
    expect(within(fila("Ana Pérez")).queryByRole("link")).toBeNull()
  })

  it("says how many voices wait in plural, never counting the audience", () => {
    const otra = { ...ANA, id: "v-4", etiqueta: "speaker_3", nombre: "Expositor 2 de este material" }
    render(<VocesDelMaterial voces={[...VOCES, otra]} autores={AUTORES} video={null} />)
    expect(within(region()).getByText("2 voces por confirmar")).toBeInTheDocument()
  })

  it("asks her to choose who speaks when the proposed name is only a placeholder", () => {
    const sinNombre = { ...ANA, nombre: "Expositor 1 de este material", nombreDeClaude: false }
    render(<VocesDelMaterial voces={[MODERADOR, sinNombre]} autores={AUTORES} video={null} />)
    const item = fila("Expositor 1 de este material")
    expect(within(item).queryByRole("button", { name: /^Confirmar/ })).toBeNull()
    fireEvent.click(within(item).getByRole("button", { name: "Elegir quién habla: Expositor 1 de este material" }))
    expect(screen.getByRole("group", { name: "Quién habla en esta voz" })).toHaveFocus()
  })

  it("says the claims were not saved for a voice that is no longer the audience", () => {
    const antesPublico = { ...ANA, estado: "confirmada" as const, autorId: "a-2", ideasDescartadas: true }
    render(<VocesDelMaterial voces={[antesPublico, PUBLICO]} autores={AUTORES} video={null} />)
    expect(
      within(fila("Ana Pérez")).getByText("Sus ideas no se guardaron. Reprocesa el material para recuperarlas."),
    ).toBeInTheDocument()
    expect(within(fila("Público")).queryByText(/no se guardaron/)).toBeNull()
  })

  it("confirms the proposed name in one tap and shows it confirmed right away", async () => {
    render(<VocesDelMaterial voces={VOCES} autores={AUTORES} video={null} />)
    fireEvent.click(within(fila("Ana Pérez")).getByRole("button", { name: "Confirmar Ana Pérez" }))
    expect(within(fila("Ana Pérez")).getByText("Expone · 4 ideas · Confirmada")).toBeInTheDocument()
    expect(within(region()).queryByText(/por confirmar/)).toBeNull()
    await waitFor(() =>
      expect(confirmarVozAccion).toHaveBeenCalledWith({
        vozId: "v-2",
        autor: { nombre: "Ana Pérez" },
        rol: "expositor",
      }),
    )
  })

  it("puts the voice back and says why under it when the confirmation is refused", async () => {
    confirmarVozAccion.mockResolvedValueOnce({ ok: false, error: "Esa voz ya no está. Recarga la página." })
    render(<VocesDelMaterial voces={VOCES} autores={AUTORES} video={null} />)
    fireEvent.click(within(fila("Ana Pérez")).getByRole("button", { name: "Confirmar Ana Pérez" }))
    expect(await within(fila("Ana Pérez")).findByRole("alert")).toHaveTextContent(
      "Esa voz ya no está. Recarga la página.",
    )
    expect(within(fila("Ana Pérez")).getByText("Expone · 4 ideas · Por confirmar")).toBeInTheDocument()
    expect(within(region()).getByText("1 voz por confirmar")).toBeInTheDocument()
  })

  it("changes the author and role, moving the focus into the editor and back", async () => {
    render(<VocesDelMaterial voces={VOCES} autores={AUTORES} video={null} />)
    fireEvent.click(within(fila("Ana Pérez")).getByRole("button", { name: "Cambiar Ana Pérez" }))
    const editor = screen.getByRole("group", { name: "Quién habla en esta voz" })
    expect(editor).toHaveFocus()
    fireEvent.click(within(editor).getByRole("button", { name: "Marta Soto" }))
    fireEvent.click(within(editor).getByRole("radio", { name: "Modera" }))
    fireEvent.click(within(editor).getByRole("button", { name: "Guardar voz" }))
    await waitFor(() =>
      expect(confirmarVozAccion).toHaveBeenCalledWith({ vozId: "v-2", autor: { id: "a-2" }, rol: "moderador" }),
    )
    await waitFor(() =>
      expect(within(fila("Ana Pérez")).getByRole("button", { name: "Cambiar Ana Pérez" })).toHaveFocus(),
    )
  })

  it("marks a voice as the audience without asking for an author", async () => {
    render(<VocesDelMaterial voces={VOCES} autores={AUTORES} video={null} />)
    fireEvent.click(within(fila("Ana Pérez")).getByRole("button", { name: "Cambiar Ana Pérez" }))
    const editor = screen.getByRole("group", { name: "Quién habla en esta voz" })
    fireEvent.click(within(editor).getByRole("radio", { name: "Público" }))
    expect(within(editor).queryByRole("button", { name: "Marta Soto" })).toBeNull()
    fireEvent.click(within(editor).getByRole("button", { name: "Guardar voz" }))
    await waitFor(() => expect(confirmarVozAccion).toHaveBeenCalledWith({ vozId: "v-2", autor: null, rol: "publico" }))
  })

  it("asks for an author before saving a person without one, and disables the buttons while saving", async () => {
    let terminar: (r: R) => void = () => {}
    render(<VocesDelMaterial voces={VOCES} autores={AUTORES} video={null} />)
    fireEvent.click(within(fila("Ana Pérez")).getByRole("button", { name: "Cambiar Ana Pérez" }))
    const editor = screen.getByRole("group", { name: "Quién habla en esta voz" })
    fireEvent.click(within(editor).getByRole("button", { name: "Guardar voz" }))
    expect(within(editor).getByRole("alert")).toHaveTextContent("Elige quién habla en esta voz.")
    expect(confirmarVozAccion).not.toHaveBeenCalled()

    confirmarVozAccion.mockImplementationOnce(
      () =>
        new Promise<R>((resolver) => {
          terminar = resolver
        }),
    )
    fireEvent.click(within(editor).getByRole("button", { name: "Marta Soto" }))
    fireEvent.click(within(editor).getByRole("button", { name: "Guardar voz" }))
    await waitFor(() =>
      expect(within(editor).getByRole("button", { name: "Cancelar" })).toHaveAttribute("aria-disabled", "true"),
    )
    terminar({ ok: true })
    await waitFor(() => expect(screen.queryByRole("group", { name: "Quién habla en esta voz" })).toBeNull())
  })
})
