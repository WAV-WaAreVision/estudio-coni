import { describe, expect, it } from "vitest"
import {
  type CandidataDeTaller,
  lineaDeRechazadas,
  MOTIVO,
  type OpcionPropuesta,
  revisarOpciones,
} from "@/lib/dominio/taller/opciones"

const CANDIDATAS: CandidataDeTaller[] = [
  {
    id: "f1",
    autor: "Ana Pérez",
    texto: "El 70% de las personas siente impostura alguna vez",
    cita: "c1",
    evidencia: "estudio",
  },
  {
    id: "f2",
    autor: "Ana Pérez",
    texto: "El TDAH adulto se diagnostica tarde en mujeres",
    cita: "c2",
    evidencia: "estudio",
  },
  { id: "f3", autor: "Beto Soto", texto: "La impostura crece en cargos nuevos", cita: "c3", evidencia: "opinion" },
  {
    id: "f4",
    autor: "Beto Soto",
    texto: "Muchas adultas con TDAH se sienten impostoras en el trabajo",
    cita: "c4",
    evidencia: "opinion",
  },
  { id: "f5", autor: "Carla Ruiz", texto: "La comparación social alimenta la duda", cita: "c5", evidencia: "opinion" },
]
const PILARES = [
  { slug: "game-over-impostora", red: "instagram" as const },
  { slug: "mujeres-lideres", red: "linkedin" as const },
  { slug: "general", red: null },
]

function opcion(cambios: Partial<OpcionPropuesta> = {}): OpcionPropuesta {
  return {
    enfoque: "contraste",
    red: "instagram",
    formato: "reel",
    pilar: "game-over-impostora",
    gancho: "No eres un fraude",
    desarrollo: "Lo que sientes tiene nombre y le pasa a casi todas.",
    respaldo: [
      { afirmacionId: "f1", aporte: "dato" },
      { afirmacionId: "f3", aporte: "contexto" },
    ],
    ...cambios,
  }
}

const revisar = (propuestas: OpcionPropuesta[], candidatas = CANDIDATAS) =>
  revisarOpciones(propuestas, { candidatas, pilares: PILARES })

describe("revisarOpciones", () => {
  it("handles a sound option when two authors back it: visible, medium evidence, no warnings", () => {
    const [r] = revisar([opcion()])
    expect(r).toMatchObject({ orden: 1, visible: true, motivoRechazo: null, nivelEvidencia: "medio", advertencias: [] })
  })

  it.each([
    ["an empty hook", opcion({ gancho: "  " }), MOTIVO.incompleta],
    ["an unknown network", opcion({ red: "tiktok" }), MOTIVO.incompleta],
    ["an unknown pillar", opcion({ pilar: "inventado" }), MOTIVO.incompleta],
    ["a text post on Instagram", opcion({ formato: "texto" }), MOTIVO.textoEnInstagram],
    ["a LinkedIn pillar on Instagram", opcion({ pilar: "mujeres-lideres" }), MOTIVO.pilarDeOtraRed],
    ["claims that were never sent", opcion({ respaldo: [{ afirmacionId: "zz", aporte: "x" }] }), MOTIVO.sinRespaldo],
    [
      "one author when two are available",
      opcion({ respaldo: [{ afirmacionId: "f1", aporte: "x" }] }),
      MOTIVO.pocosAutores,
    ],
    ["a patient", opcion({ desarrollo: "Una paciente me dijo que se sentía así." }), MOTIVO.pacientes],
    ["a figure nobody said", opcion({ gancho: "El 85% de las mujeres lo vive" }), MOTIVO.cifra],
    [
      "an author named but not cited",
      opcion({ desarrollo: "Como dice Carla Ruiz, pasa más de lo que crees." }),
      MOTIVO.credito,
    ],
    [
      "a sentence copied word for word",
      opcion({
        desarrollo: "Muchas adultas con TDAH se sienten impostoras en el trabajo, y eso duele.",
        respaldo: [
          { afirmacionId: "f1", aporte: "x" },
          { afirmacionId: "f4", aporte: "y" },
        ],
      }),
      MOTIVO.copia,
    ],
  ])("rejects an option with %s", (_caso, propuesta, motivo) => {
    const [r] = revisar([propuesta])
    expect(r).toMatchObject({ visible: false, motivoRechazo: motivo })
  })

  it("accepts a figure when a cited claim says it", () => {
    const [r] = revisar([opcion({ gancho: "El 70% lo siente" })])
    expect(r?.visible).toBe(true)
  })

  describe("figures", () => {
    const conTexto = (texto: string) => CANDIDATAS.map((c) => (c.id === "f1" ? { ...c, texto } : c))

    it("handles a smaller percentage when the source only says a larger one: «10%» is not «100%»", () => {
      const [r] = revisar([opcion({ gancho: "Un 10% lo vive" })], conTexto("El 100% de las personas lo reporta"))
      expect(r).toMatchObject({ visible: false, motivoRechazo: MOTIVO.cifra })
    })

    it("handles a bare number when the source says it as a percentage: «10» is not «10%»", () => {
      const [r] = revisar([opcion({ gancho: "Son 10 las que lo viven" })], conTexto("El 10% lo reporta"))
      expect(r).toMatchObject({ visible: false, motivoRechazo: MOTIVO.cifra })
    })

    it("handles «1 de cada 5» when no source has it: a ratio is a figure even with single digits", () => {
      const [r] = revisar([opcion({ gancho: "1 de cada 5 personas lo vive" })])
      expect(r).toMatchObject({ visible: false, motivoRechazo: MOTIVO.cifra })
    })

    it("accepts «1 de cada 5» when a cited source says it", () => {
      const [r] = revisar(
        [opcion({ gancho: "1 de cada 5 personas lo vive" })],
        conTexto("Afecta a 1 de cada 5 personas"),
      )
      expect(r?.visible).toBe(true)
    })

    it("accepts «1.000 personas» when the source writes «1000 personas»", () => {
      const [r] = revisar(
        [opcion({ gancho: "Más de 1.000 personas lo dicen" })],
        conTexto("Se encuestó a 1000 personas"),
      )
      expect(r?.visible).toBe(true)
    })

    it("accepts «el 10%» when the source writes «10 %»", () => {
      const [r] = revisar([opcion({ gancho: "Solo el 10% lo nota" })], conTexto("Apenas un 10 % lo nota"))
      expect(r?.visible).toBe(true)
    })

    it("accepts a decimal comma when the source writes a decimal point", () => {
      const [r] = revisar([opcion({ gancho: "Un 2,5% lo nota" })], conTexto("Un 2.5% lo nota"))
      expect(r?.visible).toBe(true)
    })
  })

  describe("credit", () => {
    const conOrtega = [...CANDIDATAS, { id: "f6", autor: "Luis Órtega", texto: "t6", cita: "c6", evidencia: "opinion" }]

    it.each([
      ["with its accent", "Como dice Órtega, pasa más de lo que crees."],
      ["without its accent", "Como dice Ortega, pasa más de lo que crees."],
      ["by full name without accents", "Luis Ortega lo explica bien."],
    ])("handles an accented surname named %s when its author is not cited", (_caso, desarrollo) => {
      const [r] = revisar([opcion({ desarrollo })], conOrtega)
      expect(r).toMatchObject({ visible: false, motivoRechazo: MOTIVO.credito })
    })

    it("accepts the lowercase word when it is not the surname", () => {
      const conSoto = [...CANDIDATAS, { id: "f6", autor: "Luis Ánimo", texto: "t6", cita: "c6", evidencia: "opinion" }]
      const [r] = revisar([opcion({ desarrollo: "Con ánimo y paciencia se sale de ahí." })], conSoto)
      expect(r?.visible).toBe(true)
    })
  })

  it.each([
    "Los pacientes con TDAH suelen llegar tarde al diagnóstico.",
    "Sus pacientes le dicen lo mismo.",
    "Trabajando con consultantes se ve seguido.",
    "En consulta lo veo todas las semanas.",
  ])("handles clinical framing when the option says «%s»: rejected for patients", (desarrollo) => {
    const [r] = revisar([opcion({ desarrollo })])
    expect(r).toMatchObject({ visible: false, motivoRechazo: MOTIVO.pacientes })
  })

  it("handles two options in a row with patients: the shared pattern keeps no state between them", () => {
    const r = revisar([
      opcion({ desarrollo: "Mis pacientes lo repiten." }),
      opcion({ desarrollo: "Mis pacientes lo repiten.", enfoque: "caso" }),
    ])
    expect(r.map((x) => x.motivoRechazo)).toEqual([MOTIVO.pacientes, MOTIVO.pacientes])
  })

  it("accepts one author when the topics have only one", () => {
    const soloAna = CANDIDATAS.filter((c) => c.autor === "Ana Pérez")
    const [r] = revisar(
      [
        opcion({
          respaldo: [
            { afirmacionId: "f1", aporte: "x" },
            { afirmacionId: "f2", aporte: "y" },
          ],
        }),
      ],
      soloAna,
    )
    expect(r).toMatchObject({ visible: true, nivelEvidencia: "alto", advertencias: ["Una sola persona la respalda."] })
  })

  it("rejects a repeated enfoque and a seventh visible option, but not a repeated «otro»", () => {
    const propuestas = [
      opcion(),
      opcion({ enfoque: "contraste", gancho: "Otro gancho" }),
      opcion({ enfoque: "otro", gancho: "G3" }),
      opcion({ enfoque: "otro", gancho: "G4" }),
      opcion({ enfoque: "escena", gancho: "G5" }),
      opcion({ enfoque: "caso", gancho: "G6" }),
      opcion({ enfoque: "serie", gancho: "G7" }),
      opcion({ enfoque: "pregunta_espejo", gancho: "G8" }),
    ]
    const r = revisar(propuestas)
    expect(r.map((x) => x.motivoRechazo)).toEqual([
      null,
      MOTIVO.enfoqueRepetido,
      null,
      null,
      null,
      null,
      null,
      MOTIVO.sobra,
    ])
  })

  it("keeps only valid values on a rejected option so the database accepts it", () => {
    const [r] = revisar([opcion({ red: "tiktok", pilar: "inventado", formato: "story" })])
    expect(r).toMatchObject({ red: null, pilar: null, formato: null, nivelEvidencia: null })
  })

  it("drops repeated claims when Claude cites one twice", () => {
    const [r] = revisar([
      opcion({
        respaldo: [
          { afirmacionId: "f1", aporte: "a" },
          { afirmacionId: "f1", aporte: "b" },
          { afirmacionId: "f3", aporte: "c" },
        ],
      }),
    ])
    expect(r?.respaldo.map((x) => x.afirmacionId)).toEqual(["f1", "f3"])
  })

  it("marks weak evidence when two authors back it with opinions only", () => {
    const [r] = revisar([
      opcion({
        gancho: "Gancho",
        respaldo: [
          { afirmacionId: "f3", aporte: "x" },
          { afirmacionId: "f5", aporte: "y" },
        ],
      }),
    ])
    expect(r).toMatchObject({
      visible: true,
      nivelEvidencia: "debil",
      advertencias: ["Ninguna afirmación tiene evidencia fuerte."],
    })
  })
})

describe("lineaDeRechazadas", () => {
  it("says nothing when every option is visible", () => {
    expect(lineaDeRechazadas(revisar([opcion()]))).toBeNull()
  })
  it("names one reason when one option was dropped", () => {
    expect(lineaDeRechazadas(revisar([opcion(), opcion({ formato: "texto", enfoque: "caso" })]))).toBe(
      `Dejé fuera 1 opción porque ${MOTIVO.textoEnInstagram}.`,
    )
  })
  it("lists distinct reasons when several were dropped", () => {
    const r = revisar([
      opcion({ formato: "texto" }),
      opcion({ formato: "texto", enfoque: "caso" }),
      opcion({ desarrollo: "Mi paciente lo vivió.", enfoque: "escena" }),
    ])
    expect(lineaDeRechazadas(r)).toBe(`Dejé fuera 3 opciones: ${MOTIVO.textoEnInstagram}; ${MOTIVO.pacientes}.`)
  })
})
