import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"
import { type AccionesDelBanco, BancoDeIdeas } from "@/app/(app)/ideas/banco-de-ideas"
import { CartaDeIdea } from "@/app/(app)/ideas/carta-de-idea"
import { nombreDePilar, pilaresParaElegir, pilarVisible } from "@/lib/dominio/pilares"
import type { IdeaDeBanco } from "@/lib/ideas/mazo"
import { ANGULO_DE_PRUEBA, PILARES_DE_PRUEBA } from "../fixtures/pilares"

const todasEmpezadas = (ids: string[]) => ({
  ok: true as const,
  tipo: "empezadas" as const,
  resultados: ids.map((ideaId) => ({ ideaId, tipo: "empezada" as const, piezaId: `p-${ideaId}` })),
})

vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
}))

function idea(parcial: Partial<IdeaDeBanco> & { id: string }): IdeaDeBanco {
  return {
    numero: 1,
    pilar: "pareja",
    gancho: "Un gancho",
    tema: "Un tema",
    formato: "Mito o realidad",
    fuerza: "alta",
    alertas: [],
    estado: "idea",
    fijada: false,
    nueva: false,
    porQue: null,
    origen: "motor",
    temasDeTeoria: [],
    ...parcial,
    nombrePilar: nombreDePilar(PILARES_DE_PRUEBA, parcial.pilar ?? "pareja"),
    nombreCortoPilar: pilarVisible(PILARES_DE_PRUEBA, parcial.pilar ?? "pareja").nombreCorto,
  }
}

const IDEAS: IdeaDeBanco[] = [
  idea({
    id: "a",
    numero: 1,
    gancho: "Si van a discutir, siéntense del mismo lado.",
    tema: "Sentarse al lado cambia el tono.",
    alertas: [{ tipo: "verificar dato", texto: "La fuente cita proxémica sin estudio." }],
  }),
  idea({ id: "b", numero: 2, gancho: "El deseo no se apaga: se esconde.", pilar: "practica-clinica", fuerza: "media" }),
  idea({ id: "c", numero: 3, gancho: "¿Por qué sientes culpa al descansar?", pilar: "autoestima" }),
  idea({ id: "d", numero: 4, gancho: "Ya la usé hace poco.", estado: "usada" }),
]

const NUEVA_PARA_ORDEN = idea({
  id: "o",
  gancho: "Una idea del motor.",
  nueva: true,
  porQue: {
    titulo: "Teoría",
    tesis: "Tesis.",
    nivel: "medio",
    respaldo: [],
    fuente: null,
  },
})

function acciones(cambios: Partial<AccionesDelBanco> = {}): AccionesDelBanco {
  return {
    usar: vi.fn(async () => ({ ok: true as const })),
    quitar: vi.fn(async () => ({ ok: true as const })),
    descartar: vi.fn(async () => ({ ok: true as const })),
    proponer: vi.fn(async () => ({
      ok: true as const,
      propuesta: {
        pilar: "acceso-salud-publica",
        formato: "Mito o realidad",
        angulo: null,
        alertas: [{ tipo: "líneas de ayuda" as const, texto: "El tema roza la violencia en la pareja." }],
      },
    })),
    crear: vi.fn(async () => ({ ok: true as const, id: "nueva" })),
    elegirVarias: vi.fn(async (ids: string[]) => todasEmpezadas(ids)),
    descartarVarias: vi.fn(async () => ({ ok: true as const })),
    restaurar: vi.fn(async (ids: string[]) => ({ ok: true as const, restauradas: ids })),
    hacerCarrusel: vi.fn(async () => ({ ok: true as const, piezaId: "p-carrusel" })),
    cambiarAngulo: vi.fn(async () => ({ ok: true as const })),
    ...cambios,
  }
}

const ACTIVOS = pilaresParaElegir(PILARES_DE_PRUEBA).map(({ slug, nombre, nombreCorto, red }) => ({
  slug,
  nombre,
  nombreCorto,
  red,
}))

function mostrar(cambios: Partial<AccionesDelBanco> = {}, ideas: IdeaDeBanco[] = IDEAS) {
  const a = acciones(cambios)
  render(<BancoDeIdeas ideas={ideas} pilares={ACTIVOS} acciones={a} />)
  return a
}

describe("BancoDeIdeas: composition", () => {
  it("keeps Después and Usar esta right under the hook, above Por qué", () => {
    mostrar({}, [{ ...NUEVA_PARA_ORDEN }])
    const usar = screen.getByRole("button", { name: "Usar esta" })
    const porQue = screen.getByText("Por qué")
    expect(usar.compareDocumentPosition(porQue) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it("keeps both labels on one line, side by side until large text stacks them", () => {
    mostrar({}, [{ ...NUEVA_PARA_ORDEN }])
    const usar = screen.getByRole("button", { name: "Usar esta" })
    const despues = screen.getByRole("button", { name: "Después" })
    for (const boton of [usar, despues]) expect(boton).toHaveClass("whitespace-nowrap")
    expect(usar.parentElement?.className).toMatch(/auto-fit/)
  })

  it("offers two actions with the card and folds the rest under Más", () => {
    mostrar()
    const carta = screen.getByRole("article")
    const acciones = Array.from(carta.parentElement?.querySelectorAll("button") ?? []).map((b) => b.textContent?.trim())
    expect(acciones).toEqual(["Después", "Usar esta"])
    const mas = screen.getByText("Más", { selector: "summary *" }).closest("details")
    expect(mas).not.toBeNull()
    expect(mas).toContainElement(screen.getByRole("button", { name: "Descartar" }))
    expect(mas).toContainElement(screen.getByRole("button", { name: "Escribir una idea mía" }))
  })

  it("offers «Combinar con otro tema» under Más when the idea's theory has room for one more topic", () => {
    const tema = "11111111-1111-4111-8111-111111111111"
    mostrar({}, [{ ...NUEVA_PARA_ORDEN, id: "i9", temasDeTeoria: [tema] }])
    const mas = screen.getByText("Más", { selector: "summary *" }).closest("details")
    const enlace = screen.getByRole("link", { name: "Combinar con otro tema" })
    expect(mas).toContainElement(enlace)
    expect(enlace).toHaveAttribute("href", `/biblioteca/taller?temas=${tema}&idea=i9`)
  })

  it("leaves «Combinar con otro tema» out for an idea without a theory", () => {
    mostrar({}, [{ ...NUEVA_PARA_ORDEN, temasDeTeoria: [] }])
    expect(screen.queryByRole("link", { name: "Combinar con otro tema" })).toBeNull()
  })

  it("draws discard as a quiet action, never filled and never magenta", () => {
    mostrar()
    const descartar = screen.getByRole("button", { name: "Descartar" })
    expect(descartar).toHaveClass("underline")
    expect(descartar.className).not.toMatch(/\btext-error\b|\bbg-/)
  })

  it("raises the idea as the one high card of the screen", () => {
    mostrar()
    expect(screen.getByRole("article")).toHaveClass("bg-piedra", "shadow-relieve-alto", "rounded-panel")
  })

  it("floats the two actions above the bottom nav on a phone, keeping their room (change 28a)", () => {
    mostrar({}, [{ ...NUEVA_PARA_ORDEN }])
    const par = screen.getByRole("button", { name: "Usar esta" }).parentElement
    expect(par).toHaveAttribute("data-barra-flotante")
    expect(par).toHaveClass("acciones-de-idea", "bg-piedra")
    expect(par).toContainElement(screen.getByRole("button", { name: "Después" }))
  })
})

describe("BancoDeIdeas: una idea a la vez", () => {
  it("shows the first free idea with its pillar, strength and alerts, and counts only the free ones", () => {
    mostrar()

    expect(screen.getByText("Idea 1 de 3")).toBeInTheDocument()
    expect(screen.getByRole("heading", { name: "Si van a discutir, siéntense del mismo lado." })).toBeInTheDocument()
    // The card's header names the pillar by its short name.
    expect(screen.getByText("Pareja")).toBeInTheDocument()
    expect(screen.queryByText("Pareja y conversación")).toBeNull()
    // No jargon strength and no stray topic line: the hook, its format and the alerts.
    expect(screen.queryByText(/Fuerza/)).toBeNull()
    expect(screen.queryByText("Sentarse al lado cambia el tono.")).toBeNull()
    expect(screen.getByText("Mito o realidad")).toBeInTheDocument()
    expect(screen.getByText("Verificar dato")).toBeInTheDocument()
    expect(screen.queryByText("Ya la usé hace poco.")).not.toBeInTheDocument()
  })

  it("explains each alert so she knows what to check before recording", async () => {
    mostrar()

    fireEvent.click(screen.getByText("Qué revisar antes de grabar"))

    expect(screen.getByText("La fuente cita proxémica sin estudio.")).toBeVisible()
  })

  it("goes to the next idea on Después and comes back to the first after the last", async () => {
    mostrar()

    fireEvent.click(screen.getByRole("button", { name: "Después" }))
    expect(screen.getByRole("heading", { name: "El deseo no se apaga: se esconde." })).toBeInTheDocument()
    expect(screen.getByText("Idea 2 de 3")).toBeInTheDocument()

    fireEvent.click(screen.getByRole("button", { name: "Después" }))
    fireEvent.click(screen.getByRole("button", { name: "Después" }))
    expect(screen.getByRole("heading", { name: "Si van a discutir, siéntense del mismo lado." })).toBeInTheDocument()
  })

  it("adds the idea to the week on Usar esta, says so and moves on", async () => {
    const a = mostrar()

    fireEvent.click(screen.getByRole("button", { name: "Usar esta" }))

    await waitFor(() => expect(a.usar).toHaveBeenCalledWith("a"))
    expect(await screen.findByText("La sumé a las ideas de la semana.")).toBeInTheDocument()
    expect(screen.getByRole("heading", { name: "El deseo no se apaga: se esconde." })).toBeInTheDocument()
    expect(screen.getByText("Idea 1 de 2")).toBeInTheDocument()
  })

  it("brings the idea back and takes it out of the week on Deshacer", async () => {
    const a = mostrar()
    fireEvent.click(screen.getByRole("button", { name: "Usar esta" }))

    fireEvent.click(await screen.findByRole("button", { name: "Deshacer" }))

    await waitFor(() => expect(a.quitar).toHaveBeenCalledWith("a"))
    expect(screen.getByRole("heading", { name: "Si van a discutir, siéntense del mismo lado." })).toBeInTheDocument()
    expect(screen.getByText("Idea 1 de 3")).toBeInTheDocument()
  })

  it("stays on the idea and says why when it could not be added", async () => {
    mostrar({ usar: vi.fn(async () => ({ ok: false as const, error: "Esa idea ya no está disponible." })) })

    fireEvent.click(screen.getByRole("button", { name: "Usar esta" }))

    expect(await screen.findByRole("alert")).toHaveTextContent("Esa idea ya no está disponible.")
    expect(screen.getByRole("heading", { name: "Si van a discutir, siéntense del mismo lado." })).toBeInTheDocument()
  })

  it("says the bank is used up and offers to write an idea when she went through the free ones", async () => {
    mostrar({}, [idea({ id: "a" }), idea({ id: "d", estado: "usada" })])

    fireEvent.click(screen.getByRole("button", { name: "Usar esta" }))

    expect(await screen.findByText("Usaste todas las ideas del banco. Escribe una idea nueva.")).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Usar esta" })).not.toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Escribir una idea mía" })).toBeInTheDocument()
  })

  it("shows the engine empty state when the bank only holds used ideas", () => {
    mostrar({}, [idea({ id: "d", estado: "usada" })])

    expect(screen.getByText(/El motor propone ideas cada domingo/)).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "Subir material" })).toBeInTheDocument()
    expect(screen.queryByText(/Usaste todas/)).not.toBeInTheDocument()
  })
})

describe("BancoDeIdeas: buscar", () => {
  async function abrirBusqueda() {
    fireEvent.click(screen.getByRole("button", { name: "Buscar" }))
  }

  it("lists the free ideas, narrows by word and pillar and tells how many there are", async () => {
    mostrar()
    await abrirBusqueda()

    expect(screen.getByText("3 resultados")).toBeInTheDocument()
    // Plain words: the strength filter and the rows never say "Fuerza".
    expect(screen.queryByText(/Fuerza/)).toBeNull()
    expect(screen.getByRole("button", { name: "Ideas fuertes" })).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText("Buscar por palabra o tema"), { target: { value: "culpa" } })
    expect(screen.getByText("1 resultado")).toBeInTheDocument()
    expect(screen.getByText("¿Por qué sientes culpa al descansar?")).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText("Buscar por palabra o tema"), { target: { value: "" } })
    fireEvent.click(screen.getByRole("button", { name: "Práctica clínica" }))
    expect(screen.getByText("1 resultado")).toBeInTheDocument()
    expect(screen.getByText("El deseo no se apaga: se esconde.")).toBeInTheDocument()
  })

  it("offers the pillars it is given, in order, and no others", async () => {
    mostrar()
    await abrirBusqueda()

    const chips = within(screen.getByRole("group", { name: "Pilar" })).getAllByRole("button")
    expect(chips.map((chip) => chip.textContent)).toEqual([
      "Todos",
      "Diagnóstico doble",
      "Bienestar e impacto",
      "Psicología en la mesa",
      "Mujeres líderes",
      "Game Over Impostora",
      "Mi nueva partida",
      "Inteligencia emocional",
      "IA y salud mental",
      "Práctica clínica",
      "Ética",
      "Acceso",
      "Caso Coni",
    ])
    expect(screen.queryByRole("button", { name: "Pareja" })).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Capa TDAH" })).not.toBeInTheDocument()
  })

  it("names each network over its pillars, the old ones under Pilares anteriores", async () => {
    mostrar()
    await abrirBusqueda()
    const grupo = screen.getByRole("group", { name: "Pilar" })
    const red = (name: string) => within(grupo).getByRole("group", { name })
    expect(within(red("LinkedIn")).getByRole("button", { name: "Diagnóstico doble" })).toBeInTheDocument()
    expect(within(red("Instagram")).getByRole("button", { name: "Mi nueva partida" })).toBeInTheDocument()
    expect(within(red("Pilares anteriores")).getByRole("button", { name: "Caso Coni" })).toBeInTheDocument()
    expect(within(red("Instagram")).queryByRole("button", { name: "Diagnóstico doble" })).not.toBeInTheDocument()
  })

  it("can include the ideas already used", async () => {
    mostrar()
    await abrirBusqueda()

    fireEvent.click(screen.getByRole("button", { name: "Sin usar" }))

    expect(screen.getByText("4 resultados")).toBeInTheDocument()
    expect(screen.getByText("Usada")).toBeInTheDocument()
  })

  it("opens the idea she taps in the one-at-a-time view", async () => {
    mostrar()
    await abrirBusqueda()

    fireEvent.click(screen.getByRole("button", { name: /culpa al descansar/ }))

    expect(screen.getByRole("heading", { name: "¿Por qué sientes culpa al descansar?" })).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Usar esta" })).toBeInTheDocument()
  })

  it("says nothing matched and offers to write her own idea", async () => {
    mostrar()
    await abrirBusqueda()

    fireEvent.change(screen.getByLabelText("Buscar por palabra o tema"), { target: { value: "zzz" } })

    expect(screen.getByText("No encontré ideas con esa palabra.")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Escribir una idea mía" })).toBeInTheDocument()
  })

  it("goes back to one at a time", async () => {
    mostrar()
    await abrirBusqueda()

    fireEvent.click(screen.getByRole("button", { name: "Una a la vez" }))

    expect(screen.getByRole("button", { name: "Usar esta" })).toBeInTheDocument()
  })
})

describe("BancoDeIdeas: escribir una idea mía", () => {
  async function escribir(texto = "Tu pareja te revisa el celular y lo llama amor.") {
    fireEvent.click(screen.getByRole("button", { name: "Escribir una idea mía" }))
    fireEvent.change(screen.getByLabelText("Tu idea"), { target: { value: texto } })
  }

  it("asks Claude for the pillar and alerts and shows them for her to confirm", async () => {
    const a = mostrar()
    await escribir()

    fireEvent.click(screen.getByRole("button", { name: "Proponer pilar y alertas, cuesta cerca de US$ 0,10" }))

    await waitFor(() => expect(a.proponer).toHaveBeenCalledWith("Tu pareja te revisa el celular y lo llama amor.", ""))
    expect(await screen.findByRole("radio", { name: "Acceso y salud pública" })).toBeChecked()
    expect(screen.getByRole("checkbox", { name: /Líneas de ayuda/ })).toBeChecked()
    expect(screen.getByRole("checkbox", { name: /Verificar dato/ })).not.toBeChecked()
  })

  it("saves what she confirmed: the pillar she chose and the alerts she kept", async () => {
    const a = mostrar()
    await escribir()
    fireEvent.click(screen.getByRole("button", { name: "Proponer pilar y alertas, cuesta cerca de US$ 0,10" }))
    await screen.findByRole("radio", { name: "Acceso y salud pública" })

    fireEvent.click(screen.getByRole("radio", { name: "IA y salud mental" }))
    fireEvent.click(screen.getByRole("checkbox", { name: /Verificar dato/ }))
    fireEvent.click(screen.getByRole("button", { name: "Guardar idea" }))

    await waitFor(() => expect(a.crear).toHaveBeenCalledTimes(1))
    expect(a.crear).toHaveBeenCalledWith({
      gancho: "Tu pareja te revisa el celular y lo llama amor.",
      tema: "",
      formato: "Mito o realidad",
      pilar: "ia-salud-mental",
      angulo: null,
      alertas: [
        { tipo: "verificar dato", texto: expect.any(String) },
        { tipo: "líneas de ayuda", texto: "El tema roza la violencia en la pareja." },
      ],
    })
    expect(await screen.findByText("Guardé tu idea y la sumé a las ideas de la semana.")).toBeInTheDocument()
  })

  it("lets her choose the pillar herself when Claude could not propose one", async () => {
    const a = mostrar({
      proponer: vi.fn(async () => ({
        ok: false as const,
        error: "No pude proponerte el pilar ahora. Elígelo tú y confirma las alertas.",
      })),
    })
    await escribir()

    fireEvent.click(screen.getByRole("button", { name: "Proponer pilar y alertas, cuesta cerca de US$ 0,10" }))

    expect(await screen.findByRole("alert")).toHaveTextContent("No pude proponerte el pilar ahora.")
    fireEvent.click(screen.getByRole("button", { name: "Elegir yo el pilar" }))
    expect(screen.getByRole("button", { name: "Guardar idea" })).toHaveAttribute("aria-disabled", "true")
    fireEvent.click(screen.getByRole("radio", { name: "Caso Coni: humana + avatar" }))
    fireEvent.click(screen.getByRole("button", { name: "Guardar idea" }))

    await waitFor(() =>
      expect(a.crear).toHaveBeenCalledWith(expect.objectContaining({ pilar: "caso-coni", alertas: [] })),
    )
  })

  it("names each network over the pillars she can choose from", async () => {
    mostrar({ proponer: vi.fn(async () => ({ ok: false as const, error: "No pude proponerte el pilar ahora." })) })
    await escribir()
    fireEvent.click(screen.getByRole("button", { name: "Proponer pilar y alertas, cuesta cerca de US$ 0,10" }))
    await screen.findByRole("alert")
    fireEvent.click(screen.getByRole("button", { name: "Elegir yo el pilar" }))
    const grupo = screen.getByRole("group", { name: "Pilar" })
    const red = (name: string) => within(grupo).getByRole("group", { name })
    expect(
      within(red("LinkedIn")).getByRole("radio", {
        name: "Diagnóstico doble: transformación digital con factor humano",
      }),
    ).toBeInTheDocument()
    expect(within(red("Instagram")).getByRole("radio", { name: "Mi nueva partida" })).toBeInTheDocument()
    expect(
      within(red("Pilares anteriores")).getByRole("radio", { name: "Caso Coni: humana + avatar" }),
    ).toBeInTheDocument()
  })

  it("lets her choose among the pillars it is given, by their full names", async () => {
    mostrar({ proponer: vi.fn(async () => ({ ok: false as const, error: "No pude proponerte el pilar ahora." })) })
    await escribir()
    fireEvent.click(screen.getByRole("button", { name: "Proponer pilar y alertas, cuesta cerca de US$ 0,10" }))
    await screen.findByRole("alert")
    fireEvent.click(screen.getByRole("button", { name: "Elegir yo el pilar" }))

    const nombres = [
      "Diagnóstico doble: transformación digital con factor humano",
      "Bienestar e impacto: lo que le pasa a las personas cuando llega la IA, y cómo medirlo",
      "Psicología en la mesa: la psicología donde se construye la IA",
      "Mujeres líderes, IA y síndrome del impostor",
      "Game Over Impostora",
      "Mi nueva partida",
      "Inteligencia emocional aplicada: autocuidado, productividad y relaciones",
      "IA y salud mental",
      "Práctica clínica aumentada",
      "Ética y regulación",
      "Acceso y salud pública",
      "Caso Coni: humana + avatar",
    ]
    const radios = screen.getAllByRole("radio")
    expect(radios).toEqual(nombres.map((name) => screen.getByRole("radio", { name })))
  })

  it("does not ask Claude about an empty idea", async () => {
    const a = mostrar()
    fireEvent.click(screen.getByRole("button", { name: "Escribir una idea mía" }))

    expect(screen.getByRole("button", { name: "Proponer pilar y alertas, cuesta cerca de US$ 0,10" })).toHaveAttribute(
      "aria-disabled",
      "true",
    )
    fireEvent.click(screen.getByRole("button", { name: "Proponer pilar y alertas, cuesta cerca de US$ 0,10" }))
    expect(a.proponer).not.toHaveBeenCalled()
  })

  it("goes back to the ideas without saving", async () => {
    const a = mostrar()
    await escribir()

    fireEvent.click(screen.getByRole("button", { name: "Volver a las ideas" }))

    expect(screen.getByRole("button", { name: "Usar esta" })).toBeInTheDocument()
    expect(a.crear).not.toHaveBeenCalled()
  })
})

const TEORIA = {
  titulo: "El deseo se esconde detrás del cansancio",
  tesis: "Quien dice estar cansada muchas veces protege su deseo.",
  nivel: "medio" as const,
  respaldo: [
    { autor: "Autora Uno", cita: "El cansancio es una forma de decir que no." },
    { autor: "Autora Dos", cita: "El deseo necesita seguridad para aparecer." },
  ],
  fuente: null,
}

const NUEVA = idea({
  id: "n",
  numero: null,
  gancho: "Estar cansada no siempre es cansancio.",
  nueva: true,
  porQue: TEORIA,
})

describe("CartaDeIdea: fuente", () => {
  it("shows the source under the hook", () => {
    render(<CartaDeIdea idea={{ ...NUEVA, porQue: { ...TEORIA, fuente: "Fuente: OMS · Informe (2025)" } }} />)
    const gancho = screen.getByRole("heading", { level: 2 })
    const fuente = screen.getByText("Fuente: OMS · Informe (2025)")
    expect(gancho.compareDocumentPosition(fuente) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it("gives the source its own row after the format, with a decorative icon beside the text", () => {
    render(
      <CartaDeIdea
        idea={{ ...NUEVA, tema: "Un tema", porQue: { ...TEORIA, fuente: "Fuente: OMS · Informe (2025)" } }}
      />,
    )
    const fila = screen.getByText("Fuente: OMS · Informe (2025)").closest("[data-fuente]")
    expect(fila).not.toBeNull()
    expect(fila).toHaveClass("text-meta", "text-apagado")
    expect(fila?.querySelector("svg")).toHaveAttribute("aria-hidden", "true")
    const formato = screen.getByText(NUEVA.formato)
    expect(formato.compareDocumentPosition(fila as Node) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it("shows no source line for an idea without backing", () => {
    render(<CartaDeIdea idea={{ ...NUEVA, porQue: null }} />)
    expect(screen.queryByText(/^Fuentes?:|^De Coni$/)).not.toBeInTheDocument()
  })
})

describe("BancoDeIdeas: nuevas de la semana", () => {
  it("labels the engine ideas of the week as a section and drops the label for the rest", () => {
    mostrar({}, [NUEVA, ...IDEAS])

    expect(screen.getByText("Nuevas de la semana")).toBeInTheDocument()
    expect(screen.getByRole("heading", { name: "Estar cansada no siempre es cansancio." })).toBeInTheDocument()

    fireEvent.click(screen.getByRole("button", { name: "Después" }))
    expect(screen.queryByText("Nuevas de la semana")).not.toBeInTheDocument()
  })

  it("explains why under Por qué: theory, thesis, level and the backing as author and quote", () => {
    mostrar({}, [NUEVA])

    fireEvent.click(screen.getByText("Por qué"))

    expect(screen.getByText(TEORIA.titulo)).toBeVisible()
    expect(screen.getByText(TEORIA.tesis)).toBeVisible()
    expect(screen.getByText("Evidencia: Media")).toBeVisible()
    expect(screen.getByText(/Autora Uno: El cansancio es una forma de decir que no\./)).toBeVisible()
    expect(screen.getByText(/Autora Dos: El deseo necesita seguridad para aparecer\./)).toBeVisible()
    expect(screen.getByText("Solo para ti, no se publica")).toBeVisible()
  })

  it.each([
    ["alto", "Evidencia: Alta"],
    ["debil", "Evidencia: Débil"],
  ] as const)("writes the %s level as it reads to her", (nivel, texto) => {
    mostrar({}, [{ ...NUEVA, porQue: { ...TEORIA, nivel } }])

    expect(screen.getByText(texto)).toBeInTheDocument()
  })

  it("has no Por qué on an idea that did not come from the engine", () => {
    mostrar()

    expect(screen.queryByText("Por qué")).not.toBeInTheDocument()
  })

  it("shows the weak backing as a quiet badge, not as something to check before recording", () => {
    mostrar({}, [{ ...NUEVA, alertas: [{ tipo: "respaldo", texto: "respaldo débil" }] }])

    expect(screen.getByText("Respaldo débil")).toBeInTheDocument()
    expect(screen.queryByText("Qué revisar antes de grabar")).not.toBeInTheDocument()
  })

  it("keeps Usar esta working on an engine idea", async () => {
    const a = mostrar({}, [NUEVA])

    fireEvent.click(screen.getByRole("button", { name: "Usar esta" }))

    await waitFor(() => expect(a.usar).toHaveBeenCalledWith("n"))
  })
})

describe("BancoDeIdeas: descartar", () => {
  it("opens an in-page choice of reasons with focus on it, and cancelling closes it", () => {
    mostrar({}, [NUEVA, ...IDEAS])

    fireEvent.click(screen.getByRole("button", { name: "Descartar" }))

    const grupo = screen.getByRole("group", { name: "¿Por qué la descartas?" })
    for (const motivo of ["No me representa", "Repetida", "Débil", "Otro"]) {
      expect(screen.getByRole("button", { name: motivo })).toBeInTheDocument()
    }
    expect(grupo.contains(document.activeElement)).toBe(true)

    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }))
    expect(screen.queryByRole("group", { name: "¿Por qué la descartas?" })).not.toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Descartar" })).toHaveFocus()
  })

  it.each([
    ["No me representa", "no_me_representa"],
    ["Repetida", "repetida"],
    ["Débil", "debil"],
    ["Otro", "otro"],
  ])("discards with the reason %s and moves on to the next idea", async (nombre, motivo) => {
    const a = mostrar({}, [NUEVA, ...IDEAS])

    fireEvent.click(screen.getByRole("button", { name: "Descartar" }))
    fireEvent.click(screen.getByRole("button", { name: nombre }))

    await waitFor(() => expect(a.descartar).toHaveBeenCalledWith("n", motivo))
    expect(await screen.findByText("Descarté la idea.")).toBeInTheDocument()
    expect(screen.getByRole("heading", { name: "Si van a discutir, siéntense del mismo lado." })).toBeInTheDocument()
    expect(screen.getByText("Idea 1 de 3")).toBeInTheDocument()
  })

  it("keeps the idea and says why when it could not be discarded", async () => {
    mostrar({ descartar: vi.fn(async () => ({ ok: false as const, error: "Esa idea ya no está disponible." })) })

    fireEvent.click(screen.getByRole("button", { name: "Descartar" }))
    fireEvent.click(screen.getByRole("button", { name: "Repetida" }))

    expect(await screen.findByRole("alert")).toHaveTextContent("Esa idea ya no está disponible.")
    expect(screen.getByRole("heading", { name: "Si van a discutir, siéntense del mismo lado." })).toBeInTheDocument()
  })
})

describe("BancoDeIdeas: banco vacío", () => {
  it("tells her when the engine proposes and offers to upload material to her Biblioteca", () => {
    mostrar({}, [])

    expect(
      screen.getByText("El motor propone ideas cada domingo a las 20:00. Mientras, sube material a tu Biblioteca."),
    ).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "Subir material" })).toHaveAttribute("href", "/biblioteca/subir")
    expect(screen.queryByText(/Ingesta/)).toBeNull()
  })
})

describe("BancoDeIdeas: elegir varias", () => {
  it("opens the batch view with the free ideas only, and Listo brings the deck back", () => {
    mostrar()
    fireEvent.click(screen.getByRole("button", { name: "Elegir varias" }))
    expect(screen.getByRole("heading", { name: "Elegir varias", level: 1 })).toBeInTheDocument()
    expect(screen.getAllByRole("checkbox")).toHaveLength(3)
    expect(screen.queryByRole("checkbox", { name: "Ya la usé hace poco." })).toBeNull()
    fireEvent.click(screen.getByRole("button", { name: "Listo" }))
    expect(screen.getByText("Idea 1 de 3")).toBeInTheDocument()
  })

  it("stops offering the ideas it started, in the batch view and in the deck", async () => {
    mostrar()
    fireEvent.click(screen.getByRole("button", { name: "Elegir varias" }))
    fireEvent.click(screen.getByRole("checkbox", { name: "Si van a discutir, siéntense del mismo lado." }))
    fireEvent.click(screen.getByRole("button", { name: "Hacer los guiones (1), cuesta cerca de US$ 0,50" }))
    await waitFor(() => expect(screen.getAllByRole("checkbox")).toHaveLength(2))
    fireEvent.click(screen.getByRole("button", { name: "Listo" }))
    expect(screen.getByText("Idea 1 de 2")).toBeInTheDocument()
  })

  it("moves the focus to the view's heading once the scripts started, as the bar it was on goes away", async () => {
    mostrar()
    fireEvent.click(screen.getByRole("button", { name: "Elegir varias" }))
    fireEvent.click(screen.getByRole("checkbox", { name: "Si van a discutir, siéntense del mismo lado." }))
    fireEvent.click(screen.getByRole("button", { name: "Hacer los guiones (1), cuesta cerca de US$ 0,50" }))
    await waitFor(() => expect(screen.getByRole("heading", { name: "Elegir varias", level: 1 })).toHaveFocus())
  })
})

describe("the format of the idea (design 2026-10-26, D1 step 1)", () => {
  it("prices «Hacer el carrusel» and leaves «Usar esta» free, since pinning an idea spends nothing", () => {
    render(<BancoDeIdeas ideas={IDEAS} pilares={pilaresParaElegir(PILARES_DE_PRUEBA)} acciones={acciones()} />)
    expect(screen.getByRole("button", { name: "Usar esta" })).toBeInTheDocument()
    fireEvent.click(screen.getByRole("radio", { name: "Carrusel de LinkedIn" }))
    expect(screen.getByRole("button", { name: "Hacer el carrusel, cuesta cerca de US$ 0,50" })).toBeInTheDocument()
  })

  it("offers Reel and Carrusel de LinkedIn on the card, with Reel chosen", () => {
    render(<BancoDeIdeas ideas={IDEAS} pilares={pilaresParaElegir(PILARES_DE_PRUEBA)} acciones={acciones()} />)
    expect(screen.getByRole("group", { name: "Formato" })).toBeInTheDocument()
    expect(screen.getByRole("radio", { name: "Reel" })).toBeChecked()
    expect(screen.getByRole("radio", { name: "Carrusel de LinkedIn" })).not.toBeChecked()
    expect(screen.getByRole("button", { name: "Usar esta" })).toBeInTheDocument()
  })

  it("makes the carousel at once and takes the idea out of the deck", async () => {
    const todas = acciones()
    render(<BancoDeIdeas ideas={IDEAS} pilares={pilaresParaElegir(PILARES_DE_PRUEBA)} acciones={todas} />)

    fireEvent.click(screen.getByRole("radio", { name: "Carrusel de LinkedIn" }))
    fireEvent.click(screen.getByRole("button", { name: "Hacer el carrusel, cuesta cerca de US$ 0,50" }))

    await waitFor(() => expect(todas.hacerCarrusel).toHaveBeenCalledWith("a"))
    expect(todas.usar).not.toHaveBeenCalled()
    expect(await screen.findByText("Escribiendo el carrusel. Te aviso cuando esté.")).toBeInTheDocument()
    expect(screen.getByRole("heading", { name: "El deseo no se apaga: se esconde." })).toBeInTheDocument()
    // The next card starts on Reel again: the choice belongs to the idea it was made on.
    expect(screen.getByRole("radio", { name: "Reel" })).toBeChecked()
  })

  it("keeps the idea and says why when the carousel cannot start", async () => {
    const todas = acciones({
      hacerCarrusel: vi.fn(async () => ({
        ok: false as const,
        error: "Una de esas ideas ya no está disponible. Vuelve a elegir.",
      })),
    })
    render(<BancoDeIdeas ideas={IDEAS} pilares={pilaresParaElegir(PILARES_DE_PRUEBA)} acciones={todas} />)
    fireEvent.click(screen.getByRole("radio", { name: "Carrusel de LinkedIn" }))
    fireEvent.click(screen.getByRole("button", { name: "Hacer el carrusel, cuesta cerca de US$ 0,50" }))
    expect(await screen.findByText("Una de esas ideas ya no está disponible. Vuelve a elegir.")).toBeInTheDocument()
    expect(screen.getByRole("heading", { name: "Si van a discutir, siéntense del mismo lado." })).toBeInTheDocument()
  })
})

describe("el ángulo en la carta", () => {
  it("lets her change the angle of an idea whose pillar has angles, and shows none for the rest", async () => {
    const todas = acciones()
    const pilares = pilaresParaElegir(PILARES_DE_PRUEBA).map(({ slug, nombre, nombreCorto, red, angulos }) => ({
      slug,
      nombre,
      nombreCorto,
      red,
      angulos: angulos.map(({ id, slug: deAngulo, nombre: deNombre }) => ({ id, slug: deAngulo, nombre: deNombre })),
    }))
    const conAngulos = idea({ id: "p", numero: 1, pilar: "psicologia-en-la-mesa", gancho: "Entreno modelos." })
    const { unmount } = render(<BancoDeIdeas ideas={[conAngulos]} pilares={pilares} acciones={todas} />)
    fireEvent.change(screen.getByLabelText("Ángulo"), { target: { value: ANGULO_DE_PRUEBA.loQueConstruyo } })
    await waitFor(() => expect(todas.cambiarAngulo).toHaveBeenCalledWith("p", ANGULO_DE_PRUEBA.loQueConstruyo))
    unmount()
    render(<BancoDeIdeas ideas={IDEAS} pilares={pilares} acciones={acciones()} />)
    expect(screen.queryByLabelText("Ángulo")).toBeNull()
  })
})

describe("BancoDeIdeas: on a computer (issue 103)", () => {
  const siguen = (antes: Element, despues: Element) =>
    expect(antes.compareDocumentPosition(despues) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()

  it("marks itself as a page of its own so the column widens on a computer", () => {
    mostrar()
    expect(document.querySelector("[data-ancho=pagina]")).not.toBeNull()
  })

  it("puts the card in the main slot and its count and Más beside it, in the phone's order", () => {
    mostrar()
    const cuenta = screen.getByTestId("idea-cuenta")
    const actual = screen.getByTestId("idea-actual")
    const lateral = screen.getByTestId("idea-lateral")
    expect(within(actual).getByRole("button", { name: "Usar esta" })).toBeInTheDocument()
    expect(cuenta).toHaveTextContent("Idea 1 de 3")
    expect(within(lateral).getByText("Más")).toBeInTheDocument()
    // On a phone the count stays above the card and Más under it.
    siguen(cuenta, actual)
    siguen(actual, lateral)
  })

  it("pushes the card and its side column to the page's edges, as the form pages do", () => {
    mostrar()
    expect(screen.getByTestId("idea-cuenta").parentElement).toHaveClass("md:justify-between")
  })

  it("keeps Escribir una idea mía as wide as its label once the bank is used up", async () => {
    mostrar({}, [idea({ id: "a" })])
    fireEvent.click(screen.getByRole("button", { name: "Usar esta" }))
    const vacio = await screen.findByText("Usaste todas las ideas del banco. Escribe una idea nueva.")
    expect(vacio.parentElement).toHaveClass("md:justify-items-start")
  })
})
