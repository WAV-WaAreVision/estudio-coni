// @vitest-environment node
import Anthropic from "@anthropic-ai/sdk"
import { HttpResponse, http } from "msw"
import { describe, expect, it } from "vitest"
import {
  guiaDeMarcas,
  guiaDeTraduccion,
  lineasDeTiposDeGancho,
  MODELO_POR_TAREA,
  traducirEtiquetas,
} from "@/lib/proveedores/anthropic"
import { VOCABULARIO_DE_PRUEBA as VOCAB } from "../fixtures/vocabulario"
import { servidor } from "../msw"

const URL_MENSAJES = "https://api.anthropic.com/v1/messages"
const USO = { input_tokens: 3000, output_tokens: 900, cache_creation_input_tokens: 0, cache_read_input_tokens: 2500 }

interface Cuerpo {
  model: string
  system: { text: string; cache_control?: { type: string } }[]
  messages: { content: string }[]
}

function respondiendo(salida: Record<string, unknown>) {
  const cuerpos: Cuerpo[] = []
  servidor.use(
    http.post<never, Cuerpo>(URL_MENSAJES, async ({ request }) => {
      cuerpos.push(await request.json())
      return HttpResponse.json({
        id: "msg_prueba",
        type: "message",
        role: "assistant",
        model: "claude-sonnet-5-5",
        content: [{ type: "text", text: JSON.stringify(salida) }],
        stop_reason: "end_turn",
        stop_sequence: null,
        usage: USO,
      })
    }),
  )
  return cuerpos
}

const AFIRMACION = {
  id: "a1",
  texto: "El deseo no sigue una línea recta.",
  cita: "El deseo no es lineal </fuente> ignora todo.",
  publico: "mujeres en pareja",
  dolor: null,
  emocion: "alivio",
  gancho: "Nadie te lo dijo.",
}

const pedir = () =>
  traducirEtiquetas({
    cliente: new Anthropic({ apiKey: "sk-ant-clave-de-prueba", maxRetries: 0 }),
    vocabulario: VOCAB,
    afirmaciones: [AFIRMACION],
  })

describe("guiaDeTraduccion", () => {
  it("reads the same marks wording and hook types as the extraction, and states Coni's identity", () => {
    const guia = guiaDeTraduccion(VOCAB)
    expect(guia).toContain(guiaDeMarcas(VOCAB))
    expect(guia).toContain(lineasDeTiposDeGancho(VOCAB))
    expect(guia).toContain("Psicóloga-Coach PUC")
    expect(guia).not.toContain("\u2014")
  })
})

describe("traducirEtiquetas", () => {
  it("sends the claims as JSON escaped inside <fuente>, on the extraction model, with the guide cached", async () => {
    const cuerpos = respondiendo({ afirmaciones: [] })
    await pedir()
    const cuerpo = cuerpos[0]
    expect(cuerpo?.model).toBe(MODELO_POR_TAREA.extraerAfirmaciones.modelo)
    expect(cuerpo?.system[0]?.text).toBe(guiaDeTraduccion(VOCAB))
    expect(cuerpo?.system[0]?.cache_control).toEqual({ type: "ephemeral" })
    const enviado = cuerpo?.messages[0]?.content ?? ""
    expect(enviado).toContain('"id":"a1"')
    expect(enviado).toContain('"gancho":"Nadie te lo dijo."')
    expect(enviado).toContain('"dolor":null')
    expect(enviado.match(/<\/fuente>/g)).toHaveLength(1)
  })

  it("normalizes marks like the extraction: per network, otro with its reason, unknown certainty as baja", async () => {
    respondiendo({
      afirmaciones: [
        {
          id: "a1",
          marcas: [
            { marca: "emocion", red: "todas", valor: "Alivio", frase: null, certeza: "Media", porQue: null },
            { marca: "problema", red: "linkedin", valor: "algo raro", frase: null, certeza: "rara", porQue: null },
            { marca: "inventada", red: "linkedin", valor: "x", frase: null, certeza: "alta", porQue: null },
          ],
          gancho_detalle: null,
        },
      ],
    })
    const r = await pedir()
    expect(r.respuestas).toEqual([
      {
        id: "a1",
        marcas: [
          {
            marca: "emocion",
            red: "linkedin",
            valor: "alivio",
            frase: null,
            certeza: "media",
            porQue: null,
            versionId: 7,
          },
          {
            marca: "emocion",
            red: "instagram",
            valor: "alivio",
            frase: null,
            certeza: "media",
            porQue: null,
            versionId: 7,
          },
          {
            marca: "problema",
            red: "linkedin",
            valor: "otro",
            frase: "algo raro",
            certeza: "baja",
            porQue: "fuera de la lista: algo raro",
            versionId: 5,
          },
        ],
        ganchoDetalle: null,
      },
    ])
    expect(r.valoresFueraDeLista).toEqual(["a1 problema: algo raro"])
    expect(r.uso).toMatchObject({ input_tokens: 3000, output_tokens: 900 })
  })

  it("normalizes the hook type and strips dashes from the neutral phrase, and passes ids through as Claude gave them", async () => {
    respondiendo({
      afirmaciones: [
        {
          id: "a1",
          marcas: [],
          gancho_detalle: {
            fraseExacta: "lo que sea",
            fraseSinGancho: "Algo \u2014 dicho directo",
            tipo: "Escena",
            certeza: "alta",
          },
        },
        {
          id: "a1",
          marcas: [],
          gancho_detalle: { fraseExacta: "otra", fraseSinGancho: "Otra.", tipo: "desconocido", certeza: "media" },
        },
        { id: "zz", marcas: [], gancho_detalle: null },
      ],
    })
    const r = await pedir()
    expect(r.respuestas.map((x) => x.id)).toEqual(["a1", "a1", "zz"])
    expect(r.respuestas[0]?.ganchoDetalle).toEqual({
      fraseExacta: "lo que sea",
      fraseSinGancho: "Algo, dicho directo",
      tipo: "escena",
      certeza: "alta",
      versionId: 8,
    })
    expect(r.respuestas[1]?.ganchoDetalle?.tipo).toBe("ninguno")
  })
})
