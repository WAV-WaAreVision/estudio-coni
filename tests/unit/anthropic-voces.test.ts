// @vitest-environment node
import Anthropic from "@anthropic-ai/sdk"
import { HttpResponse, http } from "msw"
import { describe, expect, it } from "vitest"
import type { Parte } from "@/lib/ingesta/partes"
import { MODELO_POR_TAREA, proponerVoces } from "@/lib/proveedores/anthropic"
import { sinTitulos } from "@/lib/proveedores/anthropic/voces"
import { servidor } from "../msw"

const URL_MENSAJES = "https://api.anthropic.com/v1/messages"
const USO = { input_tokens: 1000, output_tokens: 100, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 }
const ANA = "a0000000-0000-4000-8000-0000000000a0"

interface Cuerpo {
  model: string
  system: { text: string; cache_control?: { type: string } }[]
  messages: { content: string }[]
  output_config: { effort: string }
}

const cliente = () => new Anthropic({ apiKey: "sk-ant-clave-de-prueba", maxRetries: 0 })

function respondiendo(voces: Record<string, unknown>[]) {
  const cuerpos: Cuerpo[] = []
  servidor.use(
    http.post<never, Cuerpo>(URL_MENSAJES, async ({ request }) => {
      cuerpos.push(await request.json())
      return HttpResponse.json({
        id: "msg_prueba",
        type: "message",
        role: "assistant",
        model: "claude-opus-5-5",
        content: [{ type: "text", text: JSON.stringify({ voces }) }],
        stop_reason: "end_turn",
        stop_sequence: null,
        usage: USO,
      })
    }),
  )
  return cuerpos
}

const voz = (segundo: number, hasta: number, hablante: string, texto: string): Parte => ({
  texto,
  ubicacion: { segundo, hasta, hablante, pista: "voz" },
})

const PARTES: Parte[] = [
  voz(0, 20, "speaker_0", "Buenas tardes, bienvenidas y bienvenidos al Simposio X."),
  voz(20, 30, "speaker_0", "Le damos la palabra a la doctora Ana Pérez."),
  voz(30, 200, "speaker_1", "Gracias. El deseo cambia con los años."),
  voz(230, 260, "speaker_1", "Lo que viene después del minuto tres no se manda salvo presentaciones."),
  voz(260, 270, "speaker_2", "Una pregunta, ¿y en parejas jóvenes?"),
  { texto: "Texto en pantalla", ubicacion: { segundo: 5, pista: "pantalla" } },
]

const AUTORES = [{ id: ANA, nombre: "Ana Pérez", alias: ["Dra. Pérez"] }]

function pedir(partes: readonly Parte[] = PARTES) {
  return proponerVoces({
    cliente: cliente(),
    partes,
    evento: "Simposio X",
    autorDelMaterial: "Constanza del Rosario",
    autores: AUTORES,
  })
}

const respuesta = (etiqueta: string, extra: Record<string, unknown> = {}) => ({
  etiqueta,
  rol: "expositor",
  nombre: null,
  frase: null,
  frase_segundo: null,
  certeza: "baja",
  autor_existente: null,
  ...extra,
})

describe("proponerVoces", () => {
  it("asks Opus at low effort with the event, the upload author, the authors and each speaker", async () => {
    const cuerpos = respondiendo([respuesta("speaker_0"), respuesta("speaker_1"), respuesta("speaker_2")])
    await pedir()
    const cuerpo = cuerpos[0]
    expect(cuerpo?.model).toBe(MODELO_POR_TAREA.proponerVoces.modelo)
    expect(MODELO_POR_TAREA.proponerVoces).toEqual(MODELO_POR_TAREA.escribirFicha)
    expect(cuerpo?.output_config.effort).toBe("low")
    expect(cuerpo?.messages[0]?.content).toMatchInlineSnapshot(`
      "Identifica las voces de este material.

      <fuente>
      {"evento":"Simposio X","autorElegidoAlSubir":"Constanza del Rosario","autores":[{"id":"a0000000-0000-4000-8000-0000000000a0","nombre":"Ana Pérez","alias":["Dra. Pérez"]}],"voces":[{"etiqueta":"speaker_0","porcentajeDelTiempo":13,"inicio":"Buenas tardes, bienvenidas y bienvenidos al Simposio X. Le damos la palabra a la doctora Ana Pérez.","presentaciones":[{"segundo":0,"texto":"Buenas tardes, bienvenidas y bienvenidos al Simposio X.","siguiente":"speaker_1"},{"segundo":20,"texto":"Le damos la palabra a la doctora Ana Pérez.","siguiente":"speaker_1"}]},{"etiqueta":"speaker_1","porcentajeDelTiempo":83,"inicio":"Gracias. El deseo cambia con los años.","presentaciones":[]},{"etiqueta":"speaker_2","porcentajeDelTiempo":4,"inicio":"Una pregunta, ¿y en parejas jóvenes?","presentaciones":[]}]}
      </fuente>"
    `)
  })

  it("tells Claude the rules for the audience, Coni and certainty", async () => {
    const cuerpos = respondiendo([respuesta("speaker_0")])
    await pedir()
    const guia = cuerpos[0]?.system.map((bloque) => bloque.text).join("\n") ?? ""
    expect(guia).toContain("El público nunca recibe nombre")
    expect(guia).toContain("Constanza del Rosario")
    expect(guia).toContain('"alta" solo')
    expect(guia).toContain("speaker_0 o Hablante 1")
    expect(guia).toContain("en inglés")
    expect(guia).toContain("please welcome")
    expect(cuerpos[0]?.system.every((bloque) => bloque.cache_control === undefined)).toBe(true)
  })

  it("caps the first minutes of each speaker and sends every introduction", async () => {
    const largo = "palabra ".repeat(1_000)
    const cuerpos = respondiendo([respuesta("speaker_0")])
    await pedir([
      voz(0, 100, "speaker_0", largo),
      voz(100, 170, "speaker_0", largo),
      voz(400, 410, "speaker_0", "Mi nombre es Luis y modero hoy."),
      voz(410, 420, "speaker_0", "Esto ya no va."),
    ])
    const enviado = cuerpos[0]?.messages[0]?.content ?? ""
    expect(enviado.length).toBeLessThan(5_000)
    expect(enviado).toContain("Mi nombre es Luis y modero hoy.")
    expect(enviado).not.toContain("Esto ya no va.")
  })

  it("reads the answer into proposals in order of first appearance", async () => {
    respondiendo([
      respuesta("speaker_1", {
        nombre: "Ana Pérez",
        frase: "Le damos la palabra a la doctora Ana Pérez.",
        frase_segundo: 20,
        certeza: "alta",
        autor_existente: ANA,
      }),
      respuesta("speaker_0", { rol: "moderador", certeza: "media" }),
      respuesta("speaker_2", { rol: "Público", certeza: "alta" }),
    ])
    const { voces, uso } = await pedir()
    expect(uso).toEqual(USO)
    expect(voces).toEqual([
      {
        etiqueta: "speaker_0",
        rol: "moderador",
        nombre: null,
        frase: null,
        fraseSegundo: null,
        certeza: "media",
        autorExistente: null,
      },
      {
        etiqueta: "speaker_1",
        rol: "expositor",
        nombre: "Ana Pérez",
        frase: "Le damos la palabra a la doctora Ana Pérez.",
        fraseSegundo: 20,
        certeza: "alta",
        autorExistente: ANA,
      },
      {
        etiqueta: "speaker_2",
        rol: "publico",
        nombre: null,
        frase: null,
        fraseSegundo: null,
        certeza: "alta",
        autorExistente: null,
      },
    ])
  })

  it("drops an unknown author and an unknown speaker, and fills a missing speaker as a doubtful one", async () => {
    respondiendo([
      respuesta("speaker_0", { autor_existente: "otro-id", nombre: "Luis", certeza: "alta" }),
      respuesta("speaker_9", { nombre: "Nadie" }),
    ])
    const { voces, avisos } = await pedir()
    expect(voces.map((v) => [v.etiqueta, v.autorExistente, v.certeza])).toEqual([
      ["speaker_0", null, "media"],
      ["speaker_1", null, "baja"],
      ["speaker_2", null, "baja"],
    ])
    expect(voces[1]).toMatchObject({ rol: "expositor", nombre: null })
    expect(avisos).toEqual([
      "Claude propuso un autor que no estaba en la lista: otro-id",
      "Claude dio por seguro un nombre que no se dijo para speaker_0: Luis",
      "Claude habló de una voz que no existe: speaker_9",
      "Claude no dijo nada de la voz speaker_1",
      "Claude no dijo nada de la voz speaker_2",
    ])
  })

  it("keeps only a phrase that is literally in the transcription and never an em dash in a name", async () => {
    respondiendo([
      respuesta("speaker_0", { nombre: "Ana — Pérez", frase: "Una frase inventada", frase_segundo: 3 }),
      respuesta("speaker_1", { frase: "Le damos  la palabra a la doctora Ana Pérez", frase_segundo: 20 }),
    ])
    const { voces } = await pedir()
    expect(voces[0]).toMatchObject({ nombre: "Ana, Pérez", frase: null, fraseSegundo: null })
    expect(voces[1]).toMatchObject({ frase: "Le damos la palabra a la doctora Ana Pérez", fraseSegundo: 20 })
  })
})

describe("proponerVoces holds a sure name to the recording", () => {
  it("keeps «alta» when the name was said in an introduction, whatever its accents and case", async () => {
    respondiendo([
      respuesta("speaker_0", { rol: "moderador" }),
      respuesta("speaker_1", { nombre: "ANA PEREZ", certeza: "alta" }),
      respuesta("speaker_2", { rol: "publico", certeza: "alta" }),
    ])
    const { voces, avisos } = await pedir()
    expect(voces[1]).toMatchObject({ nombre: "ANA PEREZ", certeza: "alta" })
    expect(avisos).toEqual([])
  })

  it("keeps «alta» for an existing author whose alias the voice said about itself", async () => {
    const partes = [
      voz(0, 10, "speaker_0", "Hola, buenas tardes."),
      voz(10, 20, "speaker_1", "Soy la Dra. Pérez y hoy hablo del deseo."),
    ]
    respondiendo([respuesta("speaker_0"), respuesta("speaker_1", { autor_existente: ANA, certeza: "alta" })])
    const { voces } = await pedir(partes)
    expect(voces[1]).toMatchObject({ autorExistente: ANA, certeza: "alta" })
  })

  it("keeps «alta» for a name said in an English introduction past the host's first minutes (5e captions)", async () => {
    const partes = [
      voz(0, 200, "speaker_0", "Good afternoon and thank you all for being here today."),
      voz(300, 310, "speaker_0", "Next, please welcome Ana Perez to the stage."),
      voz(310, 400, "speaker_1", "It is great to be here."),
      voz(400, 410, "speaker_0", "I'd like to introduce our last speaker."),
      voz(410, 420, "speaker_2", "My name is Rosa Diaz."),
    ]
    respondiendo([
      respuesta("speaker_0", { rol: "moderador" }),
      respuesta("speaker_1", { nombre: "Ana Perez", certeza: "alta" }),
      respuesta("speaker_2", { nombre: "Rosa Diaz", certeza: "alta" }),
    ])
    const { voces, avisos } = await pedir(partes)
    expect(voces[1]).toMatchObject({ nombre: "Ana Perez", certeza: "alta" })
    expect(voces[2]).toMatchObject({ nombre: "Rosa Diaz", certeza: "alta" })
    expect(avisos).toEqual([])
  })

  it("reads an introduction on until the name when captions split it over the host's next lines (5e)", async () => {
    const partes = [
      voz(0, 200, "speaker_0", "Good afternoon and thanks for being here today."),
      voz(300, 303, "speaker_0", "Our next speaker, please welcome"),
      voz(303, 306, "speaker_0", "Dr. Ana"),
      voz(306, 309, "speaker_0", "Perez from Stanford."),
      voz(309, 312, "speaker_0", "This line is past the introduction."),
      voz(312, 400, "speaker_1", "It is great to be here."),
    ]
    const cuerpos = respondiendo([
      respuesta("speaker_0", { rol: "moderador" }),
      respuesta("speaker_1", { nombre: "Ana Perez", certeza: "alta" }),
    ])
    const { voces, avisos } = await pedir(partes)
    expect(cuerpos[0]?.messages[0]?.content).toContain(
      '"texto":"Our next speaker, please welcome Dr. Ana Perez from Stanford.","siguiente":"speaker_1"',
    )
    expect(voces[1]).toMatchObject({ nombre: "Ana Perez", certeza: "alta" })
    expect(avisos).toEqual([])
  })

  it("keeps a phrase that runs over consecutive lines of the same speaker, and not one across speakers", async () => {
    const partes = [
      voz(0, 3, "speaker_0", "Our next speaker, please welcome"),
      voz(3, 6, "speaker_0", "Dr. Ana Perez."),
      voz(6, 9, "speaker_1", "Thank you so"),
      voz(9, 12, "speaker_2", "much for this."),
    ]
    respondiendo([
      respuesta("speaker_0", { rol: "moderador" }),
      respuesta("speaker_1", { frase: "please welcome Dr. Ana Perez", frase_segundo: 0 }),
      respuesta("speaker_2", { frase: "Thank you so much", frase_segundo: 6 }),
    ])
    const { voces } = await pedir(partes)
    expect(voces[1]).toMatchObject({ frase: "please welcome Dr. Ana Perez", fraseSegundo: 0 })
    expect(voces[2]).toMatchObject({ frase: null, fraseSegundo: null })
  })

  it("takes only real English hand-offs as introductions, not a polite «you're welcome» or a past «introduced»", async () => {
    const frases = [
      "Please welcome our first panelist.",
      "Welcome to the stage our keynote.",
      "Join me in welcoming the panel.",
      "I'm introducing someone special.",
      "Let me introduce our moderator.",
      "You're welcome.",
      "The welcome application is open.",
      "She introduced herself earlier.",
      "It reintroduces the old idea.",
      "Thank you, everyone.",
    ]
    const cuerpos = respondiendo([respuesta("speaker_0")])
    await pedir(frases.map((texto, n) => voz(n * 10, n * 10 + 10, "speaker_0", texto)))
    const enviado = cuerpos[0]?.messages[0]?.content ?? ""
    const datos = JSON.parse(enviado.split("<fuente>\n")[1]?.split("\n</fuente>")[0] ?? "{}")
    expect(datos.voces[0].presentaciones.map((p: { texto: string }) => p.texto)).toEqual(frases.slice(0, 5))
  })

  it("lowers an invented name to «media» and says so", async () => {
    respondiendo([
      respuesta("speaker_0", { rol: "moderador" }),
      respuesta("speaker_1", { nombre: "Rodrigo Fuentes", certeza: "alta" }),
      respuesta("speaker_2", { rol: "publico", certeza: "alta" }),
    ])
    const { voces, avisos } = await pedir()
    expect(voces[1]).toMatchObject({ nombre: "Rodrigo Fuentes", certeza: "media" })
    expect(avisos).toEqual(["Claude dio por seguro un nombre que no se dijo para speaker_1: Rodrigo Fuentes"])
  })
})

describe("proponerVoces with what Gemini read in the video (5c)", () => {
  const PARTES_GEMINI: Parte[] = [
    voz(0, 20, "Hablante 1", "Buenas tardes, empezamos."),
    voz(20, 60, "Hablante 2", "El deseo cambia con los años."),
  ]
  const PISTAS = [
    { etiqueta: "Hablante 1", nombre: null, pista: "Moderadora" },
    { etiqueta: "Hablante 2", nombre: "Marlynn Wei", pista: "Psiquiatra, nombre en pantalla" },
  ]

  it("sends each voice's name and hint from the video, and tells Claude they count as said", async () => {
    const cuerpos = respondiendo([respuesta("Hablante 1"), respuesta("Hablante 2")])
    await proponerVoces({ ...base(), partes: PARTES_GEMINI, pistas: PISTAS })
    const contenido = cuerpos[0]?.messages[0]?.content ?? ""
    expect(contenido).toContain('"etiqueta":"Hablante 2"')
    expect(contenido).toContain('"enVideo":{"nombre":"Marlynn Wei","pista":"Psiquiatra, nombre en pantalla"}')
    expect(contenido).toContain('"enVideo":{"nombre":null,"pista":"Moderadora"}')
    const guia = cuerpos[0]?.system.map((bloque) => bloque.text).join("\n") ?? ""
    expect(guia).toContain("enVideo")
  })

  it("keeps «alta» for a name Gemini read for that voice, even if nobody said it", async () => {
    respondiendo([respuesta("Hablante 1"), respuesta("Hablante 2", { nombre: "Marlynn Wei", certeza: "alta" })])
    const r = await proponerVoces({ ...base(), partes: PARTES_GEMINI, pistas: PISTAS })
    expect(r.voces[1]).toMatchObject({ nombre: "Marlynn Wei", certeza: "alta" })
  })

  it("sends names shown on screen with no known voice apart, and never takes them as said for a voice", async () => {
    const conPantalla = [...PISTAS, { etiqueta: null, nombre: "Vaile Wright", pista: "APA" }]
    const cuerpos = respondiendo([
      respuesta("Hablante 1", { nombre: "Vaile Wright", certeza: "alta" }),
      respuesta("Hablante 2"),
    ])
    const r = await proponerVoces({ ...base(), partes: PARTES_GEMINI, pistas: conPantalla })
    const contenido = cuerpos[0]?.messages[0]?.content ?? ""
    expect(contenido).toContain('"enPantallaSinVoz":[{"nombre":"Vaile Wright","rol":"APA"}]')
    expect(contenido).not.toContain('"etiqueta":null')
    const guia = cuerpos[0]?.system.map((bloque) => bloque.text).join("\n") ?? ""
    expect(guia).toContain("enPantallaSinVoz")
    expect(r.voces[0]).toMatchObject({ nombre: "Vaile Wright", certeza: "media" })
  })

  it("still lowers a name Gemini read for another voice", async () => {
    respondiendo([respuesta("Hablante 1", { nombre: "Marlynn Wei", certeza: "alta" }), respuesta("Hablante 2")])
    const r = await proponerVoces({ ...base(), partes: PARTES_GEMINI, pistas: PISTAS })
    expect(r.voces[0]).toMatchObject({ certeza: "media" })
  })
})

function base() {
  return { cliente: cliente(), evento: null, autorDelMaterial: "Constanza del Rosario", autores: [] }
}

describe("proponerVoces with the video description (#166)", () => {
  const partes = [
    voz(0, 20, "Hablante 1", "Welcome to the panel. Our first speaker studies depression."),
    voz(20, 60, "Hablante 2", "Thank you. Today I will talk about depression and language models."),
  ]
  const DESCRIPCION = "Título: Panel\nCanal: Stanford\nDescripción:\nSpeakers: H. Andrew Schwartz, PhD (Stony Brook)"

  it("sends the description to Claude and keeps a name it holds as sure, without degrees", async () => {
    const cuerpos = respondiendo([
      {
        etiqueta: "Hablante 1",
        rol: "moderador",
        nombre: null,
        frase: null,
        frase_segundo: null,
        certeza: "baja",
        autor_existente: null,
      },
      {
        etiqueta: "Hablante 2",
        rol: "expositor",
        nombre: "H. Andrew Schwartz, PhD",
        frase: null,
        frase_segundo: null,
        certeza: "alta",
        autor_existente: null,
      },
    ])
    const r = await proponerVoces({
      cliente: cliente(),
      partes,
      evento: null,
      autorDelMaterial: null,
      autores: [],
      descripcion: DESCRIPCION,
    })
    expect(cuerpos[0]?.messages[0]?.content).toContain("descripcionDelVideo")
    expect(cuerpos[0]?.messages[0]?.content).toContain("Stony Brook")
    expect(r.voces[1]).toMatchObject({ nombre: "H. Andrew Schwartz", certeza: "alta" })
    expect(r.avisos).toEqual([])
  })

  it("lowers a sure name that is neither in the description nor said, even with a description", async () => {
    respondiendo([
      {
        etiqueta: "Hablante 1",
        rol: "moderador",
        nombre: null,
        frase: null,
        frase_segundo: null,
        certeza: "baja",
        autor_existente: null,
      },
      {
        etiqueta: "Hablante 2",
        rol: "expositor",
        nombre: "Ana Pérez",
        frase: null,
        frase_segundo: null,
        certeza: "alta",
        autor_existente: null,
      },
    ])
    const r = await proponerVoces({
      cliente: cliente(),
      partes,
      evento: null,
      autorDelMaterial: null,
      autores: [],
      descripcion: DESCRIPCION,
    })
    expect(r.voces[1]).toMatchObject({ nombre: "Ana Pérez", certeza: "media" })
  })

  it("does not send the field without a description, and lowers a sure name nobody said or wrote", async () => {
    const cuerpos = respondiendo([
      {
        etiqueta: "Hablante 1",
        rol: "moderador",
        nombre: null,
        frase: null,
        frase_segundo: null,
        certeza: "baja",
        autor_existente: null,
      },
      {
        etiqueta: "Hablante 2",
        rol: "expositor",
        nombre: "Ana Pérez",
        frase: null,
        frase_segundo: null,
        certeza: "alta",
        autor_existente: null,
      },
    ])
    const r = await proponerVoces({ cliente: cliente(), partes, evento: null, autorDelMaterial: null, autores: [] })
    expect(cuerpos[0]?.messages[0]?.content).not.toContain("descripcionDelVideo")
    expect(r.voces[1]?.certeza).toBe("media")
  })
})

describe("sinTitulos", () => {
  it.each([
    ["Laura Roberts, MD, MA", "Laura Roberts"],
    ["Kilian M. Pohl, PhD", "Kilian M. Pohl"],
    ["Dr. Carolyn Rodriguez", "Carolyn Rodriguez"],
    ["Dra. Ana Pérez", "Ana Pérez"],
    ["Prof. Russ B. Altman", "Russ B. Altman"],
    ["Jane P. Kim", "Jane P. Kim"],
    ["Prof. Dr. Ana Ruiz", "Ana Ruiz"],
    ["Professor Ana Ruiz", "Ana Ruiz"],
    ["Professora Ana Ruiz", "Ana Ruiz"],
    ["Doctor Ana Ruiz", "Ana Ruiz"],
    ["Doctora. Ana Ruiz", "Ana Ruiz"],
    ["Ana Ruiz, MSW", "Ana Ruiz"],
    ["Ana Ruiz, LMFT", "Ana Ruiz"],
    ["Ana Ruiz, MSc", "Ana Ruiz"],
    ["Ana Ruiz, MPhil", "Ana Ruiz"],
    ["Ana Ruiz, DPhil", "Ana Ruiz"],
    ["Ana Ruiz, PhD, ABPP", "Ana Ruiz"],
    ["Ana Ruiz, MD (Stanford)", "Ana Ruiz"],
    ["Ana Ruiz (Stanford)", "Ana Ruiz"],
    ["Draper Lee", "Draper Lee"],
    ["Profeta Ruiz", "Profeta Ruiz"],
  ])("%s → %s", (entrada, salida) => {
    expect(sinTitulos(entrada)).toBe(salida)
  })
})
