import { render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"
import { OrigenDelAudio } from "@/app/(app)/biblioteca/materiales/[id]/origen-del-audio"
import { origenDelAudio } from "@/lib/dominio/podcasts/origen"
import { textoDeDuracion, textoDeEpisodio } from "@/lib/dominio/podcasts/palabras"

const ENLACE = "https://open.spotify.com/episode/abc"
const podcast = { nombre: "Psicología al desnudo", episodio: "Amor", publicado: null, segundos: 3900 }

describe("where the audio of a material came from", () => {
  it("says the podcast and opens her link, never the address of the audio", () => {
    const origen = origenDelAudio({ origen_url: ENLACE, audio_url: "https://cdn.test/firma.mp3", podcast })
    render(<OrigenDelAudio origen={origen} />)
    expect(screen.getByText(/Psicología al desnudo · 1 h 5 min/)).toBeInTheDocument()
    expect(screen.getByRole("link")).toHaveAttribute("href", ENLACE)
  })

  it("keeps only the link of a direct file", () => {
    expect(origenDelAudio({ origen_url: ENLACE, audio_url: "https://cdn.test/x.mp3", podcast: null })).toEqual({
      enlace: ENLACE,
      podcast: null,
    })
  })

  it("says nothing of a file she uploaded, even with a link of reference", () => {
    expect(origenDelAudio({ origen_url: ENLACE, audio_url: null, podcast: null })).toBeNull()
    const { container } = render(<OrigenDelAudio origen={null} />)
    expect(container).toBeEmptyDOMElement()
  })
})

describe("the words of an episode", () => {
  it.each([
    [20, "1 min"],
    [1166, "19 min"],
    [3600, "1 h"],
    [3900, "1 h 5 min"],
  ])("says %d seconds as %s", (segundos, texto) => expect(textoDeDuracion(segundos)).toBe(texto))

  it("leaves out what nobody said, and dates it in Chile", () => {
    expect(textoDeEpisodio({ podcast: "P", publicado: null, segundos: null })).toBe("P")
    expect(textoDeEpisodio({ podcast: "P", publicado: "2026-01-01T02:00:00Z", segundos: null })).toBe(
      "P · 31 de diciembre de 2025",
    )
  })
})
