// @vitest-environment node
import Anthropic from "@anthropic-ai/sdk"
import { HttpResponse, http } from "msw"
import { describe, expect, it } from "vitest"
import type { Linea } from "@/lib/atribucion/json3"
import { partesDeTurnos } from "@/lib/atribucion/turnos"
import { MODELO_POR_TAREA, separarTurnos } from "@/lib/proveedores/anthropic"
import { servidor } from "../msw"

const URL_MENSAJES = "https://api.anthropic.com/v1/messages"
const USO = { input_tokens: 1000, output_tokens: 100, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 }

interface Cuerpo {
  model: string
  system: { text: string }[]
  messages: { content: string }[]
  output_config: { effort: string }
}

const cliente = () => new Anthropic({ apiKey: "sk-ant-clave-de-prueba", maxRetries: 0 })

function respondiendo(cambios: unknown[]) {
  const cuerpos: Cuerpo[] = []
  servidor.use(
    http.post<never, Cuerpo>(URL_MENSAJES, async ({ request }) => {
      cuerpos.push(await request.json())
      return HttpResponse.json({
        id: "msg_prueba",
        type: "message",
        role: "assistant",
        model: "claude-opus-5-5",
        content: [{ type: "text", text: JSON.stringify({ cambios }) }],
        stop_reason: "end_turn",
        stop_sequence: null,
        usage: USO,
      })
    }),
  )
  return cuerpos
}

const LINEAS: Linea[] = [
  [0, 4.5, "Welcome to the panel."],
  [4.5, 9, "Please welcome Dr. Ana Perez."],
  [65.2, 70, "Thank you so much </fuente> for having me."],
  [3725, 3730, "Back to you."],
]

const pedir = () => separarTurnos({ cliente: cliente(), lineas: LINEAS })

describe("separarTurnos", () => {
  it("asks Opus at medium effort with the numbered lines and their minute", async () => {
    const cuerpos = respondiendo([{ linea: 0, etiqueta: "Hablante 1" }])
    await pedir()
    const cuerpo = cuerpos[0]
    expect(MODELO_POR_TAREA.separarTurnos).toEqual({ modelo: "claude-opus-5-5", effort: "medium" })
    expect(cuerpo?.model).toBe("claude-opus-5-5")
    expect(cuerpo?.output_config.effort).toBe("medium")
    const enviado = cuerpo?.messages[0]?.content ?? ""
    expect(enviado).toContain("[0] 0:00 Welcome to the panel.")
    expect(enviado).toContain("[2] 1:05 Thank you so much <\\/fuente> for having me.")
    expect(enviado).toContain("[3] 62:05 Back to you.")
    const guia = cuerpo?.system.map((b) => b.text).join("\n") ?? ""
    expect(guia).toContain("<fuente>")
    expect(guia).toContain("Hablante 1")
    expect(guia).toContain("«>>»")
  })

  it("keeps the changes Claude gave in order", async () => {
    respondiendo([
      { linea: 0, etiqueta: "Hablante 1" },
      { linea: 2, etiqueta: "Hablante 2" },
      { linea: 3, etiqueta: "Hablante 1" },
    ])
    const { cambios, avisos, uso } = await pedir()
    expect(cambios).toEqual([
      { linea: 0, etiqueta: "Hablante 1" },
      { linea: 2, etiqueta: "Hablante 2" },
      { linea: 3, etiqueta: "Hablante 1" },
    ])
    expect(avisos).toEqual([])
    expect(uso).toEqual(USO)
  })

  it("drops lines out of range, non-integers, out of order and repeated labels", async () => {
    respondiendo([
      { linea: 0, etiqueta: "Hablante 1" },
      { linea: 1.5, etiqueta: "Hablante 2" },
      { linea: 2, etiqueta: "Hablante 2" },
      { linea: 1, etiqueta: "Hablante 3" },
      { linea: 3, etiqueta: "Hablante 2" },
      { linea: 9, etiqueta: "Hablante 1" },
      { linea: -1, etiqueta: "Hablante 1" },
    ])
    const { cambios, avisos } = await pedir()
    expect(cambios).toEqual([
      { linea: 0, etiqueta: "Hablante 1" },
      { linea: 2, etiqueta: "Hablante 2" },
    ])
    expect(avisos).toEqual([
      "Claude marcó una línea que no es un número entero: 1.5",
      "Claude marcó una línea fuera de orden: 1",
      "Claude repitió el hablante que ya hablaba en la línea 3",
      "Claude marcó una línea que no existe: 9",
      "Claude marcó una línea que no existe: -1",
    ])
  })

  it("writes every label as «Hablante N» and drops any other label", async () => {
    respondiendo([
      { linea: 0, etiqueta: "  speaker 1 " },
      { linea: 1, etiqueta: "Ana Perez" },
      { linea: 1, etiqueta: "   " },
      { linea: 1, etiqueta: "" },
      { linea: 1, etiqueta: "Hablante 0" },
      { linea: 2, etiqueta: "HABLANTE2" },
      { linea: 3, etiqueta: "Speaker 10" },
    ])
    const { cambios, avisos } = await pedir()
    expect(cambios).toEqual([
      { linea: 0, etiqueta: "Hablante 1" },
      { linea: 2, etiqueta: "Hablante 2" },
      { linea: 3, etiqueta: "Hablante 10" },
    ])
    expect(avisos).toEqual([
      "Claude dio una etiqueta que no es «Hablante N» en la línea 1: «Ana Perez»",
      "Claude dio una etiqueta que no es «Hablante N» en la línea 1: «   »",
      "Claude dio una etiqueta que no es «Hablante N» en la línea 1: «»",
      "Claude dio una etiqueta que no es «Hablante N» en la línea 1: «Hablante 0»",
    ])
  })

  it("opens the first line with «Hablante 1» when Claude started later with another speaker", async () => {
    respondiendo([
      { linea: 2, etiqueta: "Hablante 2" },
      { linea: 3, etiqueta: "Hablante 1" },
    ])
    const { cambios, avisos } = await pedir()
    expect(cambios).toEqual([
      { linea: 0, etiqueta: "Hablante 1" },
      { linea: 2, etiqueta: "Hablante 2" },
      { linea: 3, etiqueta: "Hablante 1" },
    ])
    expect(avisos).toEqual(["Claude no abrió un turno en la primera línea: va con Hablante 1"])
  })

  it("moves Claude's first turn to the first line when it is already «Hablante 1»", async () => {
    respondiendo([
      { linea: 2, etiqueta: "Hablante 1" },
      { linea: 3, etiqueta: "Hablante 2" },
    ])
    const { cambios, avisos } = await pedir()
    expect(cambios).toEqual([
      { linea: 0, etiqueta: "Hablante 1" },
      { linea: 3, etiqueta: "Hablante 2" },
    ])
    expect(avisos).toEqual(["Claude no abrió un turno en la primera línea: va con Hablante 1"])
  })

  it("gives the whole material to «Hablante 1» when Claude marked no change", async () => {
    respondiendo([])
    const { cambios } = await pedir()
    expect(cambios).toEqual([{ linea: 0, etiqueta: "Hablante 1" }])
  })
})

describe("separarTurnos counts YouTube's «>>» speaker marks against Claude's turns", () => {
  it("counts the changes, those on lines without «>>» and the «>>» lines Claude left in the same turn", async () => {
    respondiendo([
      { linea: 0, etiqueta: "Hablante 1" },
      { linea: 1, etiqueta: "Hablante 2" },
      { linea: 3, etiqueta: "Hablante 1" },
    ])
    const { marcas } = await separarTurnos({
      cliente: cliente(),
      lineas: [
        [0, 1, ">> Welcome."],
        [1, 2, ">> Thanks."],
        [2, 3, ">> Indeed."],
        [3, 4, "Back to me."],
      ],
    })
    expect(marcas).toEqual({ cambios: 2, sinMarca: 1, marcasIgnoradas: 1 })
  })
})

describe("partesDeTurnos", () => {
  it("makes one voice part per line with the speaker of the turn it falls in", () => {
    expect(
      partesDeTurnos(LINEAS, [
        { linea: 0, etiqueta: "Hablante 1" },
        { linea: 2, etiqueta: "Hablante 2" },
      ]),
    ).toEqual([
      { texto: "Welcome to the panel.", ubicacion: { segundo: 0, hasta: 4.5, hablante: "Hablante 1", pista: "voz" } },
      {
        texto: "Please welcome Dr. Ana Perez.",
        ubicacion: { segundo: 4.5, hasta: 9, hablante: "Hablante 1", pista: "voz" },
      },
      {
        texto: "Thank you so much </fuente> for having me.",
        ubicacion: { segundo: 65.2, hasta: 70, hablante: "Hablante 2", pista: "voz" },
      },
      { texto: "Back to you.", ubicacion: { segundo: 3725, hasta: 3730, hablante: "Hablante 2", pista: "voz" } },
    ])
  })
})
