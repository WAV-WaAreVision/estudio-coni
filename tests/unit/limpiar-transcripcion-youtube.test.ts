// @vitest-environment node
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
import {
  estrofasDeLineas,
  limpiarTranscripcionDeYoutube,
  lineasDeTranscripcionDeYoutube,
  partesDeTranscripcionDeYoutube,
} from "@/lib/ingesta/limpiar-transcripcion-youtube"

describe("limpiarTranscripcionDeYoutube", () => {
  it.each([
    ["0:000 segundosSo, good", "So, good"],
    ["1:081 minuto y 8 segundosrapidly", "rapidly"],
    ["2:052 minutos y 5 segundosUm,", "Um,"],
    ["8:008 minutosLet us", "Let us"],
    ["1:001 minutoresearch", "research"],
    ["10:0810 minutos y 10 segundosbut", "but"],
    ["10:0810 minutos y 8 segundosbut", "but"],
    ["1:02:031 hora, 2 minutos y 3 segundosand then", "and then"],
    ["1:15:001 hora y 15 minutosfinal", "final"],
    ["0:000 secondsHello there", "Hello there"],
    ["1:081 minute, 8 secondsHello there", "Hello there"],
  ])("strips the glued timestamp of %j", (entrada, esperado) => {
    expect(limpiarTranscripcionDeYoutube(entrada)).toBe(esperado)
  })

  it("drops lines that are only a clock time", () => {
    expect(limpiarTranscripcionDeYoutube("hola\n12:34\n1:02:03\nchao")).toBe("hola chao")
  })

  it("keeps numbers and times that belong to the speech", () => {
    const limpio = limpiarTranscripcionDeYoutube(
      "0:000 segundosat 8:00 in the morning\n0:051 minutoy 1,400 AI enabled devices",
    )
    expect(limpio).toBe("at 8:00 in the morning y 1,400 AI enabled devices")
  })

  it("removes an info card that ends in ...más", () => {
    const entrada =
      "0:000 segundosantes\n\nUniversidad Stanford\nLa Universidad Leland Stanford Junior es privada.\n...más\n\n0:051 minutodespués"
    expect(limpiarTranscripcionDeYoutube(entrada)).toBe("antes después")
  })

  it.each(["…más", "...more", "…more"])("recognises the card terminator %s", (cierre) => {
    expect(limpiarTranscripcionDeYoutube(`uno\n\nTitulo\nDescripcion larga.\n${cierre}\n\ndos`)).toBe("uno dos")
  })

  it("keeps ordinary text when no card terminator is present", () => {
    expect(limpiarTranscripcionDeYoutube("uno\n\nTitulo\nDescripcion\n\ndos")).toBe("uno Titulo Descripcion dos")
  })

  it("removes bracketed sound tags", () => {
    expect(
      limpiarTranscripcionDeYoutube("a [applause] b [Música] c [laughter] d [Aplausos] e [snorts] f [music]"),
    ).toBe("a b c d e f")
  })

  it("keeps brackets that hold numbers", () => {
    expect(limpiarTranscripcionDeYoutube("see [1] there")).toBe("see [1] there")
  })

  it("joins caption lines into one flowing text", () => {
    expect(
      limpiarTranscripcionDeYoutube("0:000 segundosHola a\n0:021 segundostodos los\n0:041 segundosque vienen"),
    ).toBe("Hola a todos los que vienen")
  })

  it("returns empty text when only noise remains", () => {
    expect(limpiarTranscripcionDeYoutube("0:000 segundos[music]\n\n")).toBe("")
  })

  describe("with a real-shaped transcript", () => {
    const limpio = limpiarTranscripcionDeYoutube(
      readFileSync(join(process.cwd(), "tests/fixtures/transcripcion-youtube.txt"), "utf8"),
    )

    it("leaves no timestamps, cards, terminators or tags", () => {
      expect(limpio).not.toMatch(/segundos|minutos?\b|\bhora\b/)
      expect(limpio).not.toMatch(/\d+:\d{2}(?!\s+in the morning)/)
      expect(limpio).not.toContain("Universidad")
      expect(limpio).not.toMatch(/…más|\.\.\.más/)
      expect(limpio).not.toMatch(/[[\]]/)
      expect(limpio).not.toContain("\n")
    })

    it("keeps the speech, including 8:00 in the morning and 1,400", () => {
      expect(limpio).toContain("8:00 in the morning")
      expect(limpio).toContain("1,400 AI enabled devices")
      expect(limpio).toContain("rapidly we forget what we knew last year.")
      expect(limpio).toContain("Final words from the stage.")
    })
  })
})

describe("partesDeTranscripcionDeYoutube", () => {
  it("closes a stanza at each sentence end and ends it at the next stanza's clock", () => {
    const texto = "0:00\nBuenas tardes a todos.\n0:12\nHoy hablamos de ansiedad.\n1:02:05\nCerramos."
    expect(partesDeTranscripcionDeYoutube(texto)).toEqual([
      { texto: "Buenas tardes a todos.", ubicacion: { segundo: 0, hasta: 12, pista: "voz" } },
      { texto: "Hoy hablamos de ansiedad.", ubicacion: { segundo: 12, hasta: 3725, pista: "voz" } },
      { texto: "Cerramos.", ubicacion: { segundo: 3725, pista: "voz" } },
    ])
  })

  it("reads the clock glued to its spoken duration", () => {
    const texto = "0:000 segundosHola.\n0:055 segundosSeguimos.\n1:02:031 hora, 2 minutos y 3 segundosAl final."
    expect(partesDeTranscripcionDeYoutube(texto)).toEqual([
      { texto: "Hola.", ubicacion: { segundo: 0, hasta: 5, pista: "voz" } },
      { texto: "Seguimos.", ubicacion: { segundo: 5, hasta: 3723, pista: "voz" } },
      { texto: "Al final.", ubicacion: { segundo: 3723, pista: "voz" } },
    ])
  })

  it("keeps a time that belongs to the speech inside its stanza", () => {
    const texto = "0:000 segundosNos vemos a las\n8:00 in the morning.\n0:051 minutoChao."
    expect(partesDeTranscripcionDeYoutube(texto).map((p) => p.texto)).toEqual([
      "Nos vemos a las 8:00 in the morning.",
      "Chao.",
    ])
  })

  it("joins a sentence spread over three subtitle lines into one stanza", () => {
    const texto =
      "0:00\nLa ansiedad no es\n0:03\nun defecto, es una alarma\n0:06\nque se puede calibrar.\n0:09\nGracias."
    expect(partesDeTranscripcionDeYoutube(texto)).toEqual([
      {
        texto: "La ansiedad no es un defecto, es una alarma que se puede calibrar.",
        ubicacion: { segundo: 0, hasta: 9, pista: "voz" },
      },
      { texto: "Gracias.", ubicacion: { segundo: 9, pista: "voz" } },
    ])
  })

  it("does not close a stanza on an abbreviation", () => {
    const texto = "0:00\nComo dijo el Dr.\n0:02\nPérez ayer.\n0:05\nOtra."
    expect(partesDeTranscripcionDeYoutube(texto).map((p) => p.texto)).toEqual(["Como dijo el Dr. Pérez ayer.", "Otra."])
  })

  it("closes a stanza without a sentence end once the next clock is 30 seconds or more after its first", () => {
    const texto = "0:00\nuno\n0:10\ndos\n0:29\ntres\n0:30\ncuatro\n0:45\ncinco"
    expect(partesDeTranscripcionDeYoutube(texto)).toEqual([
      { texto: "uno dos tres", ubicacion: { segundo: 0, hasta: 30, pista: "voz" } },
      { texto: "cuatro cinco", ubicacion: { segundo: 30, pista: "voz" } },
    ])
  })

  it("drops cards and sound labels like the cleaner", () => {
    const texto = "0:00\n[Música] Hola.\n\nUniversidad Stanford\nLa Universidad es privada.\n...más\n\n0:10\nChao."
    expect(partesDeTranscripcionDeYoutube(texto).map((p) => p.texto)).toEqual(["Hola.", "Chao."])
  })

  it("drops a clock lower than the one before and keeps its words in the open stanza", () => {
    expect(partesDeTranscripcionDeYoutube("0:00\nuno\n0:10\ndos\n0:05\ntres")).toEqual([
      { texto: "uno dos tres", ubicacion: { segundo: 0, pista: "voz" } },
    ])
    expect(partesDeTranscripcionDeYoutube("0:00\nuno\n0:10\ndos\n0:055 segundostres.")).toEqual([
      { texto: "uno dos tres.", ubicacion: { segundo: 0, pista: "voz" } },
    ])
  })

  it("keeps text written before the first clock as a part without minute", () => {
    expect(partesDeTranscripcionDeYoutube("hola\n12:34\nchao")).toEqual([
      { texto: "hola", ubicacion: { pagina: null } },
      { texto: "chao", ubicacion: { segundo: 754, pista: "voz" } },
    ])
  })

  it("returns today's single text when there is no clock", () => {
    expect(partesDeTranscripcionDeYoutube("Sin marcas de tiempo.")).toEqual([
      { texto: "Sin marcas de tiempo.", ubicacion: { pagina: null } },
    ])
  })

  it("returns nothing when only noise remains", () => {
    expect(partesDeTranscripcionDeYoutube("0:000 segundos[music]\n\n")).toEqual([])
  })
})

describe("lineasDeTranscripcionDeYoutube", () => {
  it("reads the desktop format, each line ending where the next starts", () => {
    const texto = "0:000 segundosSo, good morning.\n0:1212 segundosLove the enthusiasm.\n0:2020 segundosThanks."
    expect(lineasDeTranscripcionDeYoutube(texto)).toEqual({
      inicio: "",
      lineas: [
        [0, 12, "So, good morning."],
        [12, 20, "Love the enthusiasm."],
        [20, 20, "Thanks."],
      ],
    })
  })

  it("keeps text before the first clock apart and drops empty subtitles", () => {
    const texto = "Intro sin reloj\n0:05\nHola\n0:09\n[Música]\n0:12\nChao"
    expect(lineasDeTranscripcionDeYoutube(texto)).toEqual({
      inicio: "Intro sin reloj",
      lineas: [
        [5, 12, "Hola"],
        [12, 12, "Chao"],
      ],
    })
  })

  it("pins today's reading of a high clock at the very top: lower clocks after it open no line", () => {
    expect(lineasDeTranscripcionDeYoutube("10:00\nCapitulo\n0:00\nHola\n0:05\nchao")).toEqual({
      inicio: "",
      lineas: [[600, 600, "Capitulo Hola chao"]],
    })
  })

  it("gives no lines for a transcript without clocks", () => {
    expect(lineasDeTranscripcionDeYoutube("Texto corrido\nsin marcas").lineas).toEqual([])
  })
})

describe("estrofasDeLineas", () => {
  const lineas: [number, number, string][] = [
    [0, 4, "Welcome everyone"],
    [4, 8, "to the panel."],
    [8, 12, "Thank you, I study"],
    [12, 16, "depression."],
  ]

  it("groups lines into stanzas that close at a sentence end", () => {
    expect(estrofasDeLineas(lineas)).toEqual([
      { texto: "Welcome everyone to the panel.", ubicacion: { segundo: 0, hasta: 8, pista: "voz" } },
      { texto: "Thank you, I study depression.", ubicacion: { segundo: 8, pista: "voz" } },
    ])
  })

  it("gives no end to a stanza followed by another at the same second with another speaker", () => {
    expect(
      estrofasDeLineas(
        [
          [10, 10, "Hola"],
          [10, 14, "Sí"],
        ],
        ["Hablante 1", "Hablante 2"],
      ),
    ).toEqual([
      { texto: "Hola", ubicacion: { segundo: 10, hablante: "Hablante 1", pista: "voz" } },
      { texto: "Sí", ubicacion: { segundo: 10, hablante: "Hablante 2", pista: "voz" } },
    ])
  })

  it("closes once where a sentence ends as the speaker changes, and the next stanza starts clean", () => {
    expect(
      estrofasDeLineas(
        [
          [0, 4, "Gracias."],
          [4, 8, "Bueno"],
          [8, 12, "sigo"],
        ],
        ["Hablante 1", "Hablante 2", "Hablante 2"],
      ),
    ).toEqual([
      { texto: "Gracias.", ubicacion: { segundo: 0, hasta: 4, hablante: "Hablante 1", pista: "voz" } },
      { texto: "Bueno sigo", ubicacion: { segundo: 4, hablante: "Hablante 2", pista: "voz" } },
    ])
  })

  it("also closes a stanza where the speaker changes, and each stanza carries its speaker", () => {
    const hablantes = ["Hablante 1", "Hablante 1", "Hablante 2", "Hablante 2"]
    const sinPunto: [number, number, string][] = lineas.map(([s, h, t]) => [s, h, t.replace(".", "")])
    expect(estrofasDeLineas(sinPunto, hablantes)).toEqual([
      {
        texto: "Welcome everyone to the panel",
        ubicacion: { segundo: 0, hasta: 8, hablante: "Hablante 1", pista: "voz" },
      },
      { texto: "Thank you, I study depression", ubicacion: { segundo: 8, hablante: "Hablante 2", pista: "voz" } },
    ])
  })
})
