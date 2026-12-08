import type Anthropic from "@anthropic-ai/sdk"
import { z } from "zod"
import { cobroDeFalla, marcarCobro, modeloQueCobra, pedirJson, sumarUso, type UsoClaude } from "./nucleo"

const IMAGENES_POR_PEDIDO = 20

const SalidaTextoEnImagenes = z.object({
  lecturas: z.array(z.object({ id: z.string(), texto: z.string(), idioma: z.string() })),
})

export interface TextoLeido {
  id: string
  texto: string
  idioma: string
}

const GUIA_DE_LECTURA = `Eres un lector de texto en imágenes. Recibes capturas de un video o fotos y copias el texto que aparece escrito en ellas: subtítulos quemados, rótulos, titulares, texto superpuesto.

REGLAS
- Transcribe solo el texto visible, de forma literal y en su idioma original, tal como está escrito.
- Sin describir la imagen, sin traducir, sin resumir y sin corregir.
- Si una imagen no tiene texto, devuelve una cadena vacía en texto y en idioma.
- Devuelve el idioma de cada texto como código ISO 639-1 en minúsculas (por ejemplo es, en, pt).
- Devuelve exactamente una lectura por imagen, con el mismo id que se te dio.`

function pedidoDeLectura(
  lote: readonly { id: string; jpeg: Uint8Array }[],
): Anthropic.Beta.Messages.BetaContentBlockParam[] {
  return [
    { type: "text", text: "Lee el texto de cada una de estas imágenes. Cada imagen va precedida de su id." },
    ...lote.flatMap(({ id, jpeg }): Anthropic.Beta.Messages.BetaContentBlockParam[] => [
      { type: "text", text: `Imagen con id "${id}":` },
      {
        type: "image",
        source: { type: "base64", media_type: "image/jpeg", data: Buffer.from(jpeg).toString("base64") },
      },
    ]),
  ]
}

function mismosIds(pedidos: readonly string[], lecturas: readonly TextoLeido[]): boolean {
  const recibidos = new Set(lecturas.map((l) => l.id))
  return (
    lecturas.length === pedidos.length && recibidos.size === pedidos.length && pedidos.every((id) => recibidos.has(id))
  )
}

/**
 * Transcribes the text burned on screen in each image, in batches of 20. The ids of the answer must match the request.
 * A billed failure carries what every batch so far cost, so the caller confirms the whole spend.
 */
export async function leerTextoEnImagenes(entrada: {
  cliente: Anthropic
  imagenes: readonly { id: string; jpeg: Uint8Array }[]
}): Promise<{ lecturas: TextoLeido[]; uso: UsoClaude }> {
  const lecturas: TextoLeido[] = []
  let uso: UsoClaude = { input_tokens: 0, output_tokens: 0, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 }
  for (let desde = 0; desde < entrada.imagenes.length; desde += IMAGENES_POR_PEDIDO) {
    const lote = entrada.imagenes.slice(desde, desde + IMAGENES_POR_PEDIDO)
    let respuesta: Awaited<ReturnType<typeof pedirJson<typeof SalidaTextoEnImagenes>>>
    try {
      respuesta = await pedirJson(entrada.cliente, "leerTextoEnImagenes", {
        guia: GUIA_DE_LECTURA,
        usuario: pedidoDeLectura(lote),
        esquema: SalidaTextoEnImagenes,
      })
    } catch (error) {
      const cobro = cobroDeFalla(error)
      if (cobro && typeof error === "object" && error !== null) {
        marcarCobro(error, { uso: sumarUso(uso, cobro.uso), modelo: cobro.modelo })
      }
      throw error
    }
    const { salida, uso: usoDelLote, modelo } = respuesta
    if (
      !mismosIds(
        lote.map((i) => i.id),
        salida.lecturas,
      )
    ) {
      throw marcarCobro(new Error("Claude devolvió ids de imagen que no coinciden con los pedidos."), {
        uso: sumarUso(uso, usoDelLote),
        modelo: modeloQueCobra(modelo),
      })
    }
    const porId = new Map(salida.lecturas.map((l) => [l.id, l]))
    for (const { id } of lote) {
      const lectura = porId.get(id)
      if (lectura) lecturas.push(lectura)
    }
    uso = sumarUso(uso, usoDelLote)
  }
  return { lecturas, uso }
}
