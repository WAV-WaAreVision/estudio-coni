import { redondear } from "@/lib/ingesta/gasto-material"
import { costoClaude, MODELO_POR_TAREA } from "@/lib/proveedores/anthropic"

const TOKENS_POR_IMAGEN = 1_600
const TOKENS_DE_SALIDA_POR_IMAGEN = 300

/** Reading `imagenes` images in one request. Apart from `procesar.ts`, whose imports (jsdom) a page must not carry. */
export function estimarLectura(imagenes: number): number {
  return redondear(
    costoClaude(
      {
        input_tokens: 800 + TOKENS_POR_IMAGEN * imagenes,
        output_tokens: 150 + TOKENS_DE_SALIDA_POR_IMAGEN * imagenes,
      },
      MODELO_POR_TAREA.leerTextoEnImagenes.modelo,
    ),
  )
}
