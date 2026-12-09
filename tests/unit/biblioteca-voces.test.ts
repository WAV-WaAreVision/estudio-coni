import { describe, expect, it } from "vitest"
import { asignarVoces, hablantesDistintos, type VozPropuesta } from "@/lib/dominio/biblioteca/voces"

const CONI = "c0000000-0000-4000-8000-0000000000c0"
const ANA = "a0000000-0000-4000-8000-0000000000a0"

const propuesta = (etiqueta: string, extra: Partial<VozPropuesta> = {}): VozPropuesta => ({
  etiqueta,
  rol: "expositor",
  nombre: null,
  frase: null,
  fraseSegundo: null,
  certeza: "baja",
  autorExistente: null,
  ...extra,
})

const contexto = (evento: string | null, orden: string[]) => ({ coniId: CONI, evento, ordenDeAparicion: orden })

describe("asignarVoces", () => {
  it("confirms Coni's voice with her author only when Claude is sure", () => {
    const [voz] = asignarVoces([propuesta("s0", { rol: "coni", certeza: "alta" })], contexto(null, ["s0"]))
    expect(voz).toMatchObject({
      etiqueta: "s0",
      rol: "coni",
      estado: "confirmada",
      autor: { id: CONI },
      nombrePropuesto: "Constanza del Rosario",
      nombreDeClaude: true,
    })
  })

  it("proposes Coni's voice, with her author as the suggestion, when Claude is not sure", () => {
    const [voz] = asignarVoces([propuesta("s0", { rol: "coni", certeza: "media" })], contexto(null, ["s0"]))
    expect(voz).toMatchObject({ rol: "coni", estado: "propuesta", autor: { id: CONI }, nombreDeClaude: true })
  })

  it("says which proposed names Claude heard and which are only placeholders", () => {
    const voces = asignarVoces(
      [propuesta("s0", { rol: "moderador" }), propuesta("s1", { nombre: "Ana Pérez", certeza: "media" })],
      contexto("Simposio", ["s0", "s1"]),
    )
    expect(voces.map((v) => [v.nombrePropuesto, v.nombreDeClaude])).toEqual([
      ["Moderador de Simposio", false],
      ["Ana Pérez", true],
    ])
  })

  it("confirms the audience without author", () => {
    const [voz] = asignarVoces(
      [propuesta("s0", { rol: "publico", certeza: "alta", nombre: "Marta" })],
      contexto(null, ["s0"]),
    )
    expect(voz).toMatchObject({ rol: "publico", estado: "confirmada", autor: null, nombrePropuesto: "Público" })
  })

  it("confirms a sure voice that matches an existing author", () => {
    const [voz] = asignarVoces(
      [
        propuesta("s0", {
          certeza: "alta",
          nombre: "Ana Pérez",
          autorExistente: ANA,
          frase: "Le damos la palabra a Ana",
        }),
      ],
      contexto(null, ["s0"]),
    )
    expect(voz).toMatchObject({
      estado: "confirmada",
      autor: { id: ANA },
      nombrePropuesto: "Ana Pérez",
      frase: "Le damos la palabra a Ana",
    })
  })

  it("confirms a sure voice with a new name by creating its author", () => {
    const [voz] = asignarVoces(
      [propuesta("s0", { rol: "moderador", certeza: "alta", nombre: "Luis Soto", fraseSegundo: 12 })],
      contexto(null, ["s0"]),
    )
    expect(voz).toMatchObject({
      rol: "moderador",
      estado: "confirmada",
      autor: { crear: "Luis Soto" },
      nombrePropuesto: "Luis Soto",
      fraseSegundo: 12,
    })
  })

  it("leaves a doubtful voice proposed, without author and with its name", () => {
    for (const certeza of ["media", "baja"] as const) {
      const [voz] = asignarVoces(
        [propuesta("s0", { certeza, nombre: "Ana Pérez", autorExistente: ANA })],
        contexto(null, ["s0"]),
      )
      expect(voz).toMatchObject({ estado: "propuesta", autor: null, nombrePropuesto: "Ana Pérez", certeza })
    }
  })

  it("leaves a sure voice without a name proposed", () => {
    const [voz] = asignarVoces([propuesta("s0", { certeza: "alta" })], contexto(null, ["s0"]))
    expect(voz).toMatchObject({ estado: "propuesta", autor: null })
  })

  it("names unnamed speakers by their order among the speakers of the event", () => {
    const voces = asignarVoces(
      [
        propuesta("s2"),
        propuesta("s0", { rol: "moderador" }),
        propuesta("s1", { nombre: "Ana Pérez", certeza: "alta" }),
        propuesta("s3", { rol: "publico" }),
      ],
      contexto("Simposio X", ["s0", "s1", "s3", "s2"]),
    )
    expect(voces.map((voz) => [voz.etiqueta, voz.nombrePropuesto])).toEqual([
      ["s0", "Moderador de Simposio X"],
      ["s1", "Ana Pérez"],
      ["s3", "Público"],
      ["s2", "Expositor 2 de Simposio X"],
    ])
  })

  it("says «de este material» without event", () => {
    const voces = asignarVoces([propuesta("s0"), propuesta("s1", { rol: "moderador" })], contexto(null, ["s0", "s1"]))
    expect(voces.map((voz) => voz.nombrePropuesto)).toEqual([
      "Expositor 1 de este material",
      "Moderador de este material",
    ])
  })

  it("keeps a voice missing from the order at the end", () => {
    const voces = asignarVoces([propuesta("s9"), propuesta("s0")], contexto(null, ["s0"]))
    expect(voces.map((voz) => [voz.etiqueta, voz.nombrePropuesto])).toEqual([
      ["s0", "Expositor 1 de este material"],
      ["s9", "Expositor 2 de este material"],
    ])
  })
})

describe("hablantesDistintos", () => {
  it("lists each speaker once in order of first appearance and ignores parts without one", () => {
    const voz = (segundo: number, hablante: string | null | undefined) => ({
      texto: "t",
      ubicacion: { segundo, pista: "voz" as const, ...(hablante === undefined ? {} : { hablante }) },
    })
    expect(
      hablantesDistintos([
        voz(0, "speaker_1"),
        voz(1, null),
        voz(2, "speaker_0"),
        voz(3, undefined),
        voz(4, "speaker_1"),
        { texto: "p", ubicacion: { pagina: 1 } },
        { texto: "pantalla", ubicacion: { segundo: 5, pista: "pantalla" } },
      ]),
    ).toEqual(["speaker_1", "speaker_0"])
  })
})
