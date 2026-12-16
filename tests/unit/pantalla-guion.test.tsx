import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { type DatosDeGuion, PantallaGuion } from "@/app/(app)/guion/[id]/pantalla-guion"
import { AYUDA_DE_MARCAS_EN_LECTURA } from "@/components/ayuda-de-marcas"
import { TEXTO_SIN_AVATARES } from "@/components/elegir-avatar"
import type { DatosDeGrabacion } from "@/lib/datos/grabacion"
import { ESTIMADO_REVISION_USD, estimarCostoVoz } from "@/lib/dominio/estimados"
import { textoParaVoz } from "@/lib/dominio/etiquetas"
import type { Hallazgo } from "@/lib/dominio/revision"
import { dolares } from "@/lib/formato"

/** The consequence line under the track: its parts are separate spans, so it is matched by its whole text. */
const consecuencia = (texto: string) => (_: string, nodo: Element | null) =>
  nodo?.tagName === "P" && nodo.textContent === texto

const { aprobarGuionAccion, editarGuionAccion, pedirCambiosAccion, pedirVozAccion, replace } = vi.hoisted(() => ({
  aprobarGuionAccion: vi.fn(),
  editarGuionAccion: vi.fn(),
  pedirCambiosAccion: vi.fn(),
  pedirVozAccion: vi.fn(),
  replace: vi.fn(),
}))

// Next hands back the same router on every render, as here.
const ROUTER = { push: vi.fn(), refresh: vi.fn(), replace }
vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ROUTER,
}))
vi.mock("@/app/(app)/biblioteca/acciones", () => ({ urlDelFragmentoAccion: vi.fn() }))
vi.mock("@/app/(app)/acciones-avisar", () => ({ avisarAFedericoAccion: vi.fn() }))
vi.mock("@/app/(app)/piezas/acciones", () => ({
  aprobarGuionAccion,
  pedirVozAccion,
  pedirCambiosAccion,
  editarGuionAccion,
  volverAVersionDeClaudeAccion: vi.fn(),
  descartarAccion: vi.fn(),
}))
// The player is a real <audio>: here it only says the take was heard to the end.
vi.mock("@/components/reproductor-voz", () => ({
  ReproductorVoz: ({ alEscuchar }: { alEscuchar: () => void }) => (
    <button type="button" onClick={alEscuchar}>
      Terminé de escuchar
    </button>
  ),
}))

const LINEA = "Graba el video · US$ 3,48 · 8 s para deshacer"
const VOZ = { url: "https://almacen.test/voces/p1/t-x-0.mp3", clave: "voces/p1/t-x-0.mp3" }
const BOTONES = {
  montoVoz: "US$ 0,33",
  precioVoz: "cerca de US$ 0,33",
  modeloDeVoz: "eleven_multilingual_v2",
  unidadVoz: "~1.100 caracteres",
  saldoVoz: "ElevenLabs: te quedan 23.400 de 100.000 caracteres.",
  saldoVideo: "Saldo de API de HeyGen: US$ 12,00. Es aparte de tu plan de HeyGen.",
  montoVideo: "US$ 3,48",
  bloqueoVoz: null,
  bloqueoVideo: null,
  vozSinSaldo: false,
  videoSinSaldo: false,
}
const FRASE: Hallazgo = {
  regla: "cifra_sin_verificar",
  tipo: "advierte",
  mensaje: "Verifica la cifra.",
  frase: "Soy Coni del Rosario.",
}
const BLOQUEA: Hallazgo = { regla: "cierre", tipo: "bloquea", mensaje: "Falta el cierre." }

function datos(sobre: Partial<DatosDeGuion> = {}, grabacion: Partial<DatosDeGrabacion> = {}): DatosDeGuion {
  return {
    id: "p1",
    version: 5,
    titulo: "El deseo no se apaga, se esconde",
    pilar: null,
    formato: null,
    segundos: 52,
    guion: "Hola, soy Coni. Soy Coni del Rosario.",
    texto: "Video hecho con mi avatar digital.",
    textoLinkedin: null,
    fuente: null,
    momentos: [],
    revision: [],
    tieneVersionDeClaude: false,
    salida: null,
    explicacion: null,
    aviso: null,
    avisoDeSaldo: { voz: null, video: null },
    avatares: [{ id: "look-a", nombre: "Estudio", imagenUrl: null }],
    avisoInicial: null,
    avatarGuardado: null,
    grabacion: {
      estado: "guion_por_aprobar",
      voz: VOZ,
      botones: BOTONES,
      lineaDeFirma: LINEA,
      vozSinCobro: false,
      bloqueoCambios: null,
      ...grabacion,
    },
    ...sobre,
  }
}

const firma = () => screen.getByRole("slider", { name: "Desliza para firmar" })
const firmar = () => fireEvent.keyDown(firma(), { key: "Enter" })
const barra = () => screen.getByRole("region", { name: "Firma" })
const elegirEstudio = () => fireEvent.click(screen.getByRole("radio", { name: "Estudio" }))
const escuchar = () => fireEvent.click(screen.getByRole("button", { name: "Terminé de escuchar" }))
const editor = () => screen.getByText("Editar el guion", { selector: "summary" }).closest("details") as HTMLElement
/** The slider's description joins the "Falta:" line or block, the consequence and the hint: match one part. */
const contiene = (texto: string) => new RegExp(texto.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
/** Opens the track: the avatar chosen and her voice listened to. */
function prepararFirma() {
  render(<PantallaGuion datos={datos()} />)
  elegirEstudio()
  escuchar()
}

beforeEach(() => {
  aprobarGuionAccion.mockReset().mockResolvedValue({ ok: true, version: 6 })
  editarGuionAccion.mockReset()
  pedirCambiosAccion.mockReset().mockResolvedValue({ ok: true })
  pedirVozAccion.mockReset().mockResolvedValue({ ok: true })
  replace.mockReset()
  // jsdom does not scroll.
  Element.prototype.scrollIntoView = vi.fn()
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe("PantallaGuion: el orden de v6", () => {
  it("goes back, meta, title, date in ink, 1. the voice, 2. the script, 3. the avatar and the bar", () => {
    render(<PantallaGuion datos={datos({ salida: "jueves 22 de octubre · 09:00" })} />)
    expect(screen.getByRole("link", { name: "Inicio" })).toHaveAttribute("href", "/")
    const voz = screen.getByRole("heading", { name: "1. Escucha tu voz" })
    const guion = screen.getByRole("heading", { name: "2. Revisa el guion" })
    const avatar = screen.getByRole("heading", { name: "3. Elige tu avatar" })
    expect(voz.compareDocumentPosition(guion) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(guion.compareDocumentPosition(avatar) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(avatar.compareDocumentPosition(barra()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(screen.getByText("Si lo firmas hoy, sale el", { exact: false })).toBeInTheDocument()
    expect(screen.getByText("jueves 22 de octubre · 09:00")).toHaveClass("font-semibold", "text-tinta")
    expect(screen.getByText("jueves 22 de octubre · 09:00").className).not.toMatch(/firma/)
    // The date moves with the run's clock: the visual baselines mask it.
    expect(screen.getByText("jueves 22 de octubre · 09:00")).toHaveAttribute("data-snapshot", "varia")
  })

  it("shows the backing's source under the script, inside 2. Revisa el guion", () => {
    render(<PantallaGuion datos={datos({ fuente: "Fuente: OMS · Informe (2025)" })} />)
    const lectura = screen.getByRole("region", { name: "2. Revisa el guion" })
    const fuente = within(lectura).getByText("Fuente: OMS · Informe (2025)")
    const guion = within(lectura).getByText("Hola, soy Coni. Soy Coni del Rosario.", { selector: "span" })
    expect(guion.compareDocumentPosition(fuente) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it("offers «Escuchar antes de firmar» under the source line, one row per moment", () => {
    const momento = {
      afirmacionId: "a1",
      autor: "Kilian M. Pohl",
      desde: 621,
      hasta: null,
      origen: { tipo: "youtube" as const, enlace: "https://youtu.be/z2TSHNK8fY8" },
    }
    render(<PantallaGuion datos={datos({ fuente: "Fuente: OMS · Informe (2025)", momentos: [momento] })} />)
    const lectura = screen.getByRole("region", { name: "2. Revisa el guion" })
    const fuente = within(lectura).getByText("Fuente: OMS · Informe (2025)")
    const bloque = within(lectura).getByRole("region", { name: "Escuchar antes de firmar" })
    expect(within(bloque).getByRole("link", { name: "▶ Kilian M. Pohl · 10:21" })).toHaveAttribute(
      "href",
      "https://www.youtube.com/watch?v=z2TSHNK8fY8&t=621s",
    )
    expect(fuente.compareDocumentPosition(bloque) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it("shows no «Escuchar» block without moments", () => {
    render(<PantallaGuion datos={datos({ fuente: "Fuente: OMS · Informe (2025)" })} />)
    expect(screen.queryByRole("region", { name: "Escuchar antes de firmar" })).toBeNull()
  })

  it("names the pillar by its short name at gate 1 and keeps format and length whole in the meta row", () => {
    render(
      <PantallaGuion
        datos={datos({
          pilar: { slug: "practica-clinica", nombre: "Práctica clínica aumentada", nombreCorto: "Práctica clínica" },
          formato: "Mito o realidad",
        })}
      />,
    )
    const pilar = screen.getByText("Práctica clínica")
    const duracion = screen.getByText("Mito o realidad · 52 s")
    expect(screen.queryByText("Práctica clínica aumentada")).not.toBeInTheDocument()
    expect(pilar.parentElement).toBe(duracion.parentElement)
    expect(pilar.parentElement).toHaveAttribute("data-fila-meta")
    expect(pilar.parentElement).toHaveClass("fila-meta", "justify-between")
    expect(duracion).toHaveClass("whitespace-nowrap")
  })

  it("keeps the source inside the script's reading panel, apart from Claude's note, as the idea card's row", () => {
    render(<PantallaGuion datos={datos({ fuente: "Fuente: OMS · Informe (2025)" })} />)
    const guion = screen.getByText("Hola, soy Coni. Soy Coni del Rosario.", { selector: "span" })
    const panel = guion.closest("[data-contorno]")
    const fila = screen.getByText("Fuente: OMS · Informe (2025)").closest("[data-fuente]")
    expect(fila).not.toBeNull()
    expect(panel).toContainElement(fila as HTMLElement)
    expect(fila).toHaveClass("border-t", "border-hilo")
    expect(fila?.querySelector("svg")).toHaveAttribute("aria-hidden", "true")
  })

  it("shows no source line when the piece has no backing", () => {
    render(<PantallaGuion datos={datos({ fuente: null })} />)
    expect(screen.queryByText(/^Fuentes?:|^De Coni$/)).not.toBeInTheDocument()
  })

  it("shows the script in a reading panel, marks a finding's phrase and links it to its panel", () => {
    render(<PantallaGuion datos={datos({ revision: [FRASE] })} />)
    expect(screen.getByRole("link", { name: "Soy Coni del Rosario." })).toHaveAttribute("href", "#revision-0")
    expect(screen.getByRole("region", { name: "Revisa la frase marcada" })).toHaveAttribute("id", "revision-0")
    expect(screen.getByText("1 frase marcada")).toBeInTheDocument()
    fireEvent.click(screen.getByRole("checkbox", { name: "Lo revisé y está bien" }))
    expect(screen.getByText("Revisado")).toBeInTheDocument()
    expect(screen.getByText("Frase revisada")).toBeInTheDocument()
  })

  it("reads the tone marks as Spanish chips, with a help about the grey labels instead of the brackets", () => {
    render(<PantallaGuion datos={datos({ guion: "[warm] Hola, soy Coni. [pause] Soy Coni del Rosario." })} />)
    const lectura = screen.getByRole("region", { name: "2. Revisa el guion" })
    expect(within(lectura).getByText("cálido")).toBeInTheDocument()
    expect(within(lectura).getByText("pausa")).toBeInTheDocument()
    expect(within(lectura).getByText(AYUDA_DE_MARCAS_EN_LECTURA)).toBeInTheDocument()
    // Only the folded editor, which keeps the raw marks, talks about brackets.
    for (const ayuda of within(lectura).queryAllByText(/corchetes/)) expect(editor()).toContainElement(ayuda)
  })

  it("says Claude found nothing when the review is empty", () => {
    render(<PantallaGuion datos={datos()} />)
    expect(screen.getByText("Claude revisó el guion y no encontró observaciones. Tú decides.")).toBeInTheDocument()
  })

  it("folds the editor under 'Editar el guion', with the new take and 'Pedir cambios' inside", () => {
    render(<PantallaGuion datos={datos()} />)
    expect(editor()).not.toHaveAttribute("open")
    expect(within(editor()).getByRole("textbox", { name: "Guion" })).toBeInTheDocument()
    expect(within(editor()).getByRole("button", { name: /^Grabar la voz de nuevo/ })).toBeInTheDocument()
    expect(within(editor()).getByText("Escribo un guion nuevo y este se descarta.")).toBeInTheDocument()
  })

  it("opens the editor by itself when a finding blocks, and the block's 'Editar el guion' opens it too", () => {
    const { unmount } = render(<PantallaGuion datos={datos({ revision: [BLOQUEA] })} />)
    expect(editor()).toHaveAttribute("open")
    unmount()

    render(<PantallaGuion datos={datos({ revision: [BLOQUEA] })} />)
    fireEvent.click(screen.getByText("Editar el guion", { selector: "summary" }))
    expect(editor()).not.toHaveAttribute("open")
    fireEvent.click(within(screen.getByRole("alert")).getByRole("button", { name: "Editar el guion" }))
    expect(editor()).toHaveAttribute("open")
  })

  it("prices «Pedir cambios» with a new script's estimate", () => {
    render(<PantallaGuion datos={datos()} />)
    expect(
      within(editor()).getByRole("button", { name: "Pedir cambios, cuesta cerca de US$ 0,50" }),
    ).toBeInTheDocument()
  })

  it("hands the voice model to the editor, so «Guardar cambios» prices her new voice", () => {
    render(<PantallaGuion datos={datos()} />)
    const editado = "Hola, soy Coni. Hoy hablamos del deseo y de lo que lo apaga."
    fireEvent.change(within(editor()).getByRole("textbox", { name: "Guion" }), { target: { value: editado } })
    const conVoz = dolares(ESTIMADO_REVISION_USD + estimarCostoVoz(textoParaVoz(editado, "eleven_multilingual_v2")))
    expect(
      within(editor()).getByRole("button", { name: `Guardar cambios, cuesta cerca de ${conVoz}` }),
    ).toBeInTheDocument()
  })

  it("disables «Pedir cambios» with Claude's pause text while Claude is paused (A5)", () => {
    const pausa = "Las ideas y los guiones están en pausa. Ya le avisamos a WAV."
    render(<PantallaGuion datos={datos({}, { bloqueoCambios: pausa })} />)
    const pedir = within(editor()).getByRole("button", { name: "Pedir cambios, cuesta cerca de US$ 0,50" })
    expect(pedir).toHaveAttribute("aria-disabled", "true")
    expect(within(editor()).getByText(pausa)).toBeInTheDocument()
    expect(within(editor()).queryByText("Escribo un guion nuevo y este se descarta.")).toBeNull()
  })

  it("asks before asking for changes, with today's question", async () => {
    render(<PantallaGuion datos={datos()} />)
    fireEvent.click(within(editor()).getByRole("button", { name: "Pedir cambios, cuesta cerca de US$ 0,50" }))
    expect(
      screen.getByText("Se escribe un guion nuevo y este se descarta. Cuesta cerca de US$ 0,50. ¿Seguro?"),
    ).toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: "Sí, pedir cambios" }))
    await waitFor(() => expect(pedirCambiosAccion).toHaveBeenCalledWith("p1", 5))
  })

  it("shows the looks as step 3, never folded, with nothing chosen for her", () => {
    render(<PantallaGuion datos={datos()} />)
    const paso = screen.getByRole("region", { name: "3. Elige tu avatar" })
    expect(paso.closest("details")).toBeNull()
    expect(within(paso).getByRole("radio", { name: "Estudio" })).not.toBeChecked()
    elegirEstudio()
    expect(within(paso).getByRole("radio", { name: "Estudio" })).toBeChecked()
  })

  it("preselects the look the piece already has while it is still offered", () => {
    render(<PantallaGuion datos={datos({ avatarGuardado: "look-a" })} />)
    expect(screen.getByRole("radio", { name: "Estudio" })).toBeChecked()
  })

  it("keeps step 3 while her voice is being made", () => {
    render(<PantallaGuion datos={datos({}, { estado: "grabando_voz", voz: null })} />)
    expect(screen.getByRole("radio", { name: "Estudio" })).toBeInTheDocument()
  })

  it("says in step 3 that there are no looks yet, and the bar keeps the block", () => {
    render(<PantallaGuion datos={datos({ avatares: [] })} />)
    const paso = screen.getByRole("region", { name: "3. Elige tu avatar" })
    expect(within(paso).getByText("Aún no hay avatares. Cuando WAV los agregue, los eliges aquí.")).toBeInTheDocument()
    expect(within(barra()).getByText(TEXTO_SIN_AVATARES)).toBeInTheDocument()
  })

  it("keeps only the optional LinkedIn text under 'Más opciones', folded, and no fold without it", () => {
    const { unmount } = render(<PantallaGuion datos={datos()} />)
    expect(screen.queryByText("Más opciones")).toBeNull()
    unmount()
    render(<PantallaGuion datos={datos({ textoLinkedin: "Un texto para LinkedIn." })} />)
    const mas = screen.getByText("Más opciones").closest("details") as HTMLElement
    expect(mas).not.toHaveAttribute("open")
    expect(within(mas).getByText("Un texto para LinkedIn.")).toBeInTheDocument()
    expect(within(mas).queryByRole("radio")).toBeNull()
    expect(screen.queryByText(/^Avatar:/)).toBeNull()
  })

  it("never blames the video for a new take of her voice that ElevenLabs refused", () => {
    render(<PantallaGuion datos={datos({ explicacion: "ElevenLabs respondió 429: demasiadas solicitudes." })} />)
    expect(
      screen.getByText("No pude grabar tu voz de nuevo. Puedes intentarlo otra vez en Editar el guion."),
    ).toBeInTheDocument()
    expect(screen.queryByText(/No pude grabar el video/)).toBeNull()
  })

  it("offers no new take in Editar el guion while that button is closed", () => {
    const tope = "Llegaste al tope de gasto de este mes. Súbelo en Ajustes o espera al próximo mes."
    render(
      <PantallaGuion
        datos={datos(
          { explicacion: "ElevenLabs respondió HTTP 429: demasiadas solicitudes." },
          { botones: { ...BOTONES, bloqueoVoz: tope } },
        )}
      />,
    )
    expect(screen.getByText("No pude grabar tu voz de nuevo.")).toBeInTheDocument()
    expect(screen.queryByText(/Puedes intentarlo otra vez/)).toBeNull()
  })

  it("sends a key ElevenLabs refused to Federico instead of offering a new take", () => {
    render(
      <PantallaGuion
        datos={datos({ explicacion: "ElevenLabs respondió HTTP 401: la llave no sirve.", aviso: { avisado: false } })}
      />,
    )
    expect(screen.getByText("No pude grabar tu voz de nuevo.")).toBeInTheDocument()
    expect(screen.queryByText(/Avísale a Federico|Puedes intentarlo otra vez/)).toBeNull()
    expect(screen.getByRole("button", { name: "Avisar a Federico" })).toBeInTheDocument()
  })

  it("says Federico was told about the refused key once the email went out", () => {
    render(
      <PantallaGuion
        datos={datos({ explicacion: "ElevenLabs respondió HTTP 401: la llave no sirve.", aviso: { avisado: true } })}
      />,
    )
    expect(screen.getByText("Le avisé a Federico.")).toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "Avisar a Federico" })).toBeNull()
  })

  it("says a phrase HeyGen refused in her words in a warning block, with HeyGen's text for WAV", () => {
    render(<PantallaGuion datos={datos({ explicacion: "HeyGen marcó una frase como sensible." })} />)
    const bloque = screen
      .getByText("No pude grabar el video. Revisa el guion y vuelve a firmarlo.")
      .closest("output") as HTMLElement
    expect(bloque).toHaveClass("bg-piedra-honda")
    const detalle = within(bloque).getByText("Detalle para WAV").closest("details") as HTMLElement
    expect(detalle).toContainElement(screen.getByText("HeyGen marcó una frase como sensible."))
  })
})

describe("PantallaGuion: la firma", () => {
  it("lists everything missing after 'Falta:' and signs once nothing is", async () => {
    render(<PantallaGuion datos={datos()} />)
    expect(within(barra()).getByText("escuchar tu voz · elegir el avatar", { exact: false })).toBeInTheDocument()
    expect(firma()).toHaveAttribute("aria-disabled", "true")
    expect(firma()).toHaveAccessibleDescription(contiene("escuchar tu voz · elegir el avatar"))

    elegirEstudio()
    escuchar()
    expect(within(barra()).queryByText("Falta:")).toBeNull()
    expect(firma()).toHaveAttribute("aria-disabled", "false")
    firmar()
    await waitFor(() => expect(aprobarGuionAccion).toHaveBeenCalledWith("p1", 5, "look-a"))
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/guion/p1?firmada=6"))
  })

  it("retries a script signature that got no answer, then offers to retry it now", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined)
    vi.useFakeTimers({ shouldAdvanceTime: true })
    aprobarGuionAccion.mockRejectedValue(new TypeError("Failed to fetch"))
    prepararFirma()
    firmar()

    expect(await screen.findByText("Reintentando solo · 1 de 3")).toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(7000))
    expect(
      await screen.findByText("No se pudo guardar tu firma. Todavía no se publicó nada y tu texto está intacto."),
    ).toBeInTheDocument()

    aprobarGuionAccion.mockResolvedValue({ ok: true, version: 6 })
    fireEvent.click(screen.getByRole("button", { name: "Reintentar ahora" }))
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/guion/p1?firmada=6"))
    vi.useRealTimers()
  })

  it("asks her to listen again when another take of her voice arrives", () => {
    const { rerender } = render(<PantallaGuion datos={datos()} />)
    elegirEstudio()
    escuchar()
    expect(firma()).toHaveAttribute("aria-disabled", "false")
    const otra = { url: "https://almacen.test/voces/p1/t-x-1.mp3", clave: "voces/p1/t-x-1.mp3" }
    rerender(<PantallaGuion datos={datos({}, { voz: otra })} />)
    expect(within(barra()).getByText("escuchar tu voz", { exact: false })).toBeInTheDocument()
    expect(firma()).toHaveAttribute("aria-disabled", "true")
  })

  it("says a short HeyGen balance in her words in the bar, with no list, and folds the numbers for WAV", () => {
    const bloqueo = "Tu saldo de API de HeyGen no alcanza (te quedan US$ 0,00 y este video cuesta unos US$ 3,48)."
    const suyo = "No alcanza el saldo para grabar el video."
    render(<PantallaGuion datos={datos({}, { voz: null, botones: { ...BOTONES, bloqueoVideo: bloqueo } })} />)
    expect(within(barra()).getByRole("status")).toHaveTextContent(suyo)
    expect(within(barra()).queryByText("Falta:")).toBeNull()
    expect(firma()).toHaveAttribute("aria-disabled", "true")
    expect(firma()).toHaveAccessibleDescription(contiene(suyo))
    expect(firma()).not.toHaveAccessibleDescription(/HeyGen|Detalle para WAV/)
    expect(within(barra()).getByText("Detalle para WAV").closest("details")).toContainElement(
      within(barra()).getByText(bloqueo),
    )
  })

  it("keeps the monthly cap, which is hers, as it is in the bar", () => {
    const tope = "Llegaste al tope de gasto de este mes. Súbelo en Ajustes o espera al próximo mes."
    render(<PantallaGuion datos={datos({}, { botones: { ...BOTONES, bloqueoVideo: tope } })} />)
    expect(within(barra()).getByRole("status")).toHaveTextContent(tope)
    expect(within(barra()).queryByText("Detalle para WAV")).toBeNull()
  })

  it.each([
    [
      "a short HeyGen balance",
      "Tu saldo de API de HeyGen no alcanza (te quedan US$ 0,00 y este video cuesta unos US$ 3,48).",
      "No alcanza el saldo para grabar el video.",
    ],
    [
      "the monthly cap",
      "Llegaste al tope de gasto de este mes. Súbelo en Ajustes o espera al próximo mes.",
      "Llegaste al tope de gasto de este mes. Súbelo en Ajustes o espera al próximo mes.",
    ],
  ])("says %s at the top of gate 1, before step 1, and still at the sign control", (_, bloqueo, suyo) => {
    render(<PantallaGuion datos={datos({}, { botones: { ...BOTONES, bloqueoVideo: bloqueo } })} />)
    const arriba = screen.getByTestId("bloqueo-de-firma")
    expect(arriba).toHaveTextContent(suyo)
    // In her words only: the provider's numbers stay folded once, at the control.
    expect(within(arriba).queryByText("Detalle para WAV")).toBeNull()
    const paso1 = screen.getByRole("heading", { name: "1. Escucha tu voz" })
    expect(arriba.compareDocumentPosition(paso1) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(within(barra()).getByRole("status")).toHaveTextContent(suyo)
  })

  it("adds nothing at the top while the signature is only missing steps", () => {
    render(<PantallaGuion datos={datos()} />)
    expect(screen.queryByTestId("bloqueo-de-firma")).toBeNull()
  })

  it("blocks in the bar with today's text when there are no looks to choose", () => {
    render(<PantallaGuion datos={datos({ avatares: [] })} />)
    expect(
      within(barra()).getByText("Aún no hay avatares. Cuando WAV los agregue, los eliges aquí."),
    ).toBeInTheDocument()
    expect(screen.queryByRole("radio")).toBeNull()
  })

  it("says what the signature does under the track, and describes the track with it", () => {
    render(<PantallaGuion datos={datos()} />)
    expect(within(barra()).getByText(consecuencia(LINEA))).toHaveClass("text-center")
    expect(firma()).toHaveAccessibleDescription(contiene(LINEA))
  })

  it("asks to save an edit first, and closes the new take until then", () => {
    render(<PantallaGuion datos={datos()} />)
    fireEvent.change(within(editor()).getByRole("textbox", { name: "Guion" }), { target: { value: "Hola, soy Coni." } })
    expect(within(barra()).getByText("guardar tus cambios", { exact: false })).toBeInTheDocument()
    const otraVez = within(editor()).getByRole("button", { name: /^Grabar la voz de nuevo/ })
    expect(otraVez).toHaveAttribute("aria-disabled", "true")
    expect(otraVez).toHaveAccessibleDescription("Guarda tus cambios antes de grabar tu voz.")
  })

  it("while her voice is being made keeps the script readable and the editor down to the closed 'Pedir cambios'", () => {
    render(<PantallaGuion datos={datos({}, { estado: "grabando_voz" })} />)
    expect(screen.queryByRole("textbox", { name: "Guion" })).toBeNull()
    expect(screen.getByText("Hola, soy Coni. Soy Coni del Rosario.")).toBeInTheDocument()
    const pedir = within(editor()).getByRole("button", { name: "Pedir cambios" })
    expect(pedir).toHaveAttribute("aria-disabled", "true")
    expect(pedir).toHaveAccessibleDescription("Puedes pedir cambios cuando tu voz esté lista.")
    expect(within(editor()).getByText("Video hecho con mi avatar digital.")).toBeInTheDocument()
    expect(within(barra()).getByText("que termine tu voz", { exact: false })).toBeInTheDocument()
  })

  it("after an edit, asks for her voice and signs on the version the server returned", async () => {
    editarGuionAccion.mockResolvedValue({ ok: true, version: 7, revision: [] })
    render(<PantallaGuion datos={datos()} />)
    fireEvent.change(within(editor()).getByRole("textbox", { name: "Texto de la publicación" }), {
      target: { value: "Video hecho con mi avatar digital. Cuéntame qué te pasa." },
    })
    fireEvent.click(within(editor()).getByRole("button", { name: "Guardar cambios, cuesta cerca de US$ 0,10" }))
    await screen.findByText("Guardado")

    fireEvent.click(within(editor()).getByRole("button", { name: /^Grabar la voz de nuevo/ }))
    await waitFor(() => expect(pedirVozAccion).toHaveBeenCalledWith("p1", 7, true))
    elegirEstudio()
    escuchar()
    firmar()
    await waitFor(() => expect(aprobarGuionAccion).toHaveBeenCalledWith("p1", 7, "look-a"))
  })

  it("keeps her avatar and her review ticks across the round trip of her voice", () => {
    const aviso: Hallazgo = { regla: "cifra_sin_verificar", tipo: "advierte", mensaje: "Verifica la cifra." }
    const enRevision = datos({ revision: [aviso] })
    const { rerender } = render(<PantallaGuion datos={enRevision} />)
    elegirEstudio()
    fireEvent.click(screen.getByRole("checkbox", { name: "Lo revisé y está bien" }))
    rerender(
      <PantallaGuion datos={{ ...enRevision, grabacion: { ...enRevision.grabacion, estado: "grabando_voz" } }} />,
    )
    rerender(<PantallaGuion datos={enRevision} />)
    expect(screen.getByRole("radio", { name: "Estudio" })).toBeChecked()
    expect(screen.getByRole("checkbox", { name: "Lo revisé y está bien" })).toBeChecked()
  })

  it("follows the version the server sends, so a request after a refused one is not stale", async () => {
    const { rerender } = render(<PantallaGuion datos={datos()} />)
    rerender(<PantallaGuion datos={datos({ version: 7 })} />)
    fireEvent.click(within(editor()).getByRole("button", { name: /^Grabar la voz de nuevo/ }))
    await waitFor(() => expect(pedirVozAccion).toHaveBeenCalledWith("p1", 7, true))
  })

  it("opens with the toast it was given at the top, and takes it out of the address when it closes", () => {
    vi.useFakeTimers()
    render(<PantallaGuion datos={datos({ avisoInicial: "Listo, no grabé nada. Puedes seguir revisando." })} />)
    expect(screen.getByText("Listo, no grabé nada. Puedes seguir revisando.").closest("output")).toHaveAttribute(
      "data-lugar",
      "arriba",
    )
    act(() => {
      vi.advanceTimersByTime(8000)
    })
    expect(screen.queryByText("Listo, no grabé nada. Puedes seguir revisando.")).toBeNull()
    expect(replace).toHaveBeenCalledWith("/guion/p1")
  })

  it("keeps the toast's 8 s while she types: a re-render does not restart its timer", () => {
    vi.useFakeTimers()
    render(<PantallaGuion datos={datos({ avisoInicial: "Listo, no grabé nada. Puedes seguir revisando." })} />)
    act(() => {
      vi.advanceTimersByTime(5000)
    })
    fireEvent.change(within(editor()).getByRole("textbox", { name: "Guion" }), { target: { value: "Otro texto." } })
    act(() => {
      vi.advanceTimersByTime(3000)
    })
    expect(screen.queryByText("Listo, no grabé nada. Puedes seguir revisando.")).toBeNull()
  })
})

describe("PantallaGuion: «Avisar a Federico» beside HeyGen's balance (issue 101, decision 1)", () => {
  const SIN_HEYGEN = "Tu saldo de API de HeyGen no alcanza (te quedan US$ 0,00 y este video cuesta unos US$ 3,48)."

  it("offers the button in the block at the top when HeyGen's balance closes the signature", () => {
    render(
      <PantallaGuion
        datos={datos(
          { avisoDeSaldo: { voz: null, video: { avisado: false } } },
          { botones: { ...BOTONES, bloqueoVideo: SIN_HEYGEN, videoSinSaldo: true } },
        )}
      />,
    )
    const arriba = screen.getByTestId("bloqueo-de-firma")
    expect(within(arriba).getByRole("button", { name: "Avisar a Federico" })).toBeInTheDocument()
    expect(screen.getAllByRole("button", { name: "Avisar a Federico" })).toHaveLength(1)
  })

  it("offers none when HeyGen is paused", () => {
    render(
      <PantallaGuion
        datos={datos(
          {},
          {
            botones: {
              ...BOTONES,
              bloqueoVideo: "El video está en pausa. Ya le avisamos a WAV.",
              videoSinSaldo: false,
            },
          },
        )}
      />,
    )
    expect(screen.queryByRole("button", { name: "Avisar a Federico" })).toBeNull()
  })
})
