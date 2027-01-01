import { describe, expect, it } from "vitest"
import { emparejar } from "@/lib/dominio/podcasts/emparejar"
import { claseDeEnlace, claveDeEpisodio, descargaDeDrive } from "@/lib/dominio/podcasts/enlace"
import { leerFeed, leerMetas } from "@/lib/dominio/podcasts/feed"

describe("claseDeEnlace", () => {
  it.each([
    ["https://podcasts.apple.com/cl/podcast/amor-infiel/id1559468560?i=1000513867721&uo=4", "apple"],
    ["https://podcasts.apple.com/cl/podcast/psicologia-al-desnudo/id1559468560", "podcast_entero"],
    ["https://open.spotify.com/episode/7makk4oTQel546B0PZlDM5?si=x", "spotify"],
    ["https://open.spotify.com/intl-es/episode/7makk4oTQel546B0PZlDM5", "spotify"],
    ["https://open.spotify.com/show/7makk4oTQel546B0PZlDM5", "podcast_entero"],
    ["https://www.youtube.com/watch?v=abcdefghij1", "sin_mirar"],
    ["https://www.instagram.com/p/abc/", "sin_mirar"],
    ["https://ejemplo.cl/charla.mp3", "otro"],
    ["hola", "sin_mirar"],
  ])("reads %s as %s", (direccion, clase) => {
    expect(claseDeEnlace(direccion).clase).toBe(clase)
  })

  it("keeps the ids of an Apple episode", () => {
    expect(claseDeEnlace("https://podcasts.apple.com/cl/podcast/x/id12?i=34")).toEqual({
      clase: "apple",
      podcastId: "12",
      episodioId: "34",
    })
  })
})

describe("descargaDeDrive", () => {
  const descarga = "https://drive.usercontent.google.com/download?id=1AbC-d_9&export=download&confirm=t"
  it.each([
    ["https://drive.google.com/file/d/1AbC-d_9/view?usp=sharing", descarga],
    ["https://drive.google.com/open?id=1AbC-d_9", descarga],
    ["https://ejemplo.cl/a.mp3", "https://ejemplo.cl/a.mp3"],
  ])("opens %s at its file", (direccion, esperada) => {
    expect(descargaDeDrive(direccion)).toBe(esperada)
  })
})

const item = (extra: string) => `<item>${extra}</item>`
const FEED = `<?xml version="1.0"?><rss><channel><title><![CDATA[Psicología & más]]></title>
${item(`<title><![CDATA[Amor infiel]]></title><guid isPermaLink="false"> g-1 </guid>
<pubDate>Tue, 11 Aug 2020 14:46:45 GMT</pubDate>
<enclosure url="https://a.cl/1.mp3?a=1&amp;b=2" length="18668982" type="audio/mpeg"/><itunes:duration>00:19:26</itunes:duration>`)}
${item(`<title>Hijos &amp; pareja &#8211; parte 2</title><itunes:title>otro</itunes:title><guid>g-2</guid>
<pubDate>nunca</pubDate><enclosure type='video/mp4' url='https://a.cl/2.mp4'/><itunes:duration>1374</itunes:duration>`)}
${item("<title>Sin audio</title><guid>g-3</guid>")}
${item(`<title>Sin guid</title><enclosure url="https://a.cl/4.mp3" type="audio/mpeg"/>`)}
</channel></rss>`

describe("leerFeed", () => {
  it("reads every episode that has something to hear", () => {
    expect(leerFeed(FEED)).toEqual([
      {
        guid: "g-1",
        nombre: "Amor infiel",
        publicado: "2020-08-11T14:46:45.000Z",
        segundos: 1166,
        audioUrl: "https://a.cl/1.mp3?a=1&b=2",
        tipo: "audio",
      },
      {
        guid: "g-2",
        nombre: "Hijos & pareja – parte 2",
        publicado: null,
        segundos: 1374,
        audioUrl: "https://a.cl/2.mp4",
        tipo: "video",
      },
      {
        guid: expect.stringMatching(/^[0-9a-f]{64}$/),
        nombre: "Sin guid",
        publicado: null,
        segundos: null,
        audioUrl: "https://a.cl/4.mp3",
        tipo: "audio",
      },
    ])
  })

  it("finds nothing in what is not a feed", () => {
    expect(leerFeed("<html><body>hola</body></html>")).toEqual([])
  })
})

describe("leerMetas", () => {
  it("reads the metas in either order of attributes, with their entities", () => {
    const html = `<meta property="og:title" content="Amor &amp; celos"/><meta content="2152" name="music:duration">`
    expect(leerMetas(html)).toEqual(
      new Map([
        ["og:title", "Amor & celos"],
        ["music:duration", "2152"],
      ]),
    )
  })
})

describe("emparejar", () => {
  const episodio = (nombre: string, publicado: string | null, segundos: number | null) => ({
    guid: `${nombre}-${publicado}`,
    nombre,
    publicado,
    segundos,
    audioUrl: "https://a.cl/x.mp3",
    tipo: "audio" as const,
  })
  const uno = episodio("Amor infiel", "2020-08-11T14:46:45.000Z", 1166)
  const repetido = episodio("Amor infiel", "2024-02-01T10:00:00.000Z", 1170)
  const parte = episodio("Ep. 8: Amor infiel", "2020-08-11T20:00:00.000Z", 1169)
  const ajeno = episodio("Celos", "2020-08-11T14:46:45.000Z", 3000)

  it("finds the same name whatever its accents, case and signs", () => {
    expect(emparejar([ajeno, uno], { nombre: "¡AMOR  infiél!", publicado: null, segundos: null })).toEqual([uno])
  })

  it("puts first the one of the same day when a name was used twice", () => {
    const buscado = { nombre: "Amor infiel", publicado: "2024-02-01T00:00:00Z", segundos: 1170 }
    expect(emparejar([uno, repetido], buscado)).toEqual([repetido, uno])
  })

  it("accepts another name only with the same day and the same duration", () => {
    const buscado = { nombre: "Amor infiel (con Ana)", publicado: "2020-08-11T00:00:00Z", segundos: 1166 }
    expect(emparejar([parte, ajeno], buscado)).toEqual([parte])
    expect(emparejar([parte, ajeno], { ...buscado, segundos: null })).toEqual([])
  })

  it("offers three at most", () => {
    const iguales = [1, 2, 3, 4].map((n) => episodio("Amor", `2020-08-0${n}T00:00:00Z`, 60))
    expect(emparejar(iguales, { nombre: "Amor", publicado: null, segundos: null })).toHaveLength(3)
  })
})

describe("claveDeEpisodio", () => {
  it("is one per podcast and episode", () => {
    expect(claveDeEpisodio("12", "g-1")).toBe("podcast:12:g-1")
  })
})

describe("a hostile feed", () => {
  const RELLENO = 1_500_000
  it.each([
    ["enclosure", `<item>${"<enclosure ".repeat(RELLENO / 11)}`],
    ["title", `<item><enclosure url="https://a.test/x.mp3"/>${"<title>".repeat(RELLENO / 7)}`],
  ])("is read in linear time with a %s that never closes", (_, xml) => {
    const inicio = performance.now()
    expect(leerFeed(xml)).toEqual([])
    expect(performance.now() - inicio).toBeLessThan(1000)
  })

  it("takes no longer with a page", () => {
    const inicio = performance.now()
    expect(leerMetas("<meta ".repeat(RELLENO / 6)).size).toBe(0)
    expect(performance.now() - inicio).toBeLessThan(1000)
  })

  it("names an episode without a guid by a mark of its audio, never by its address", () => {
    const [episodio] = leerFeed(
      '<item><title>Uno</title><enclosure url="https://a.test/x.mp3?firma=1" type="audio/mpeg"/></item>',
    )
    expect(episodio?.guid).toMatch(/^[0-9a-f]{64}$/)
  })
})
