import { createHash } from "node:crypto"
import { z } from "zod"
import type { Linea } from "@/lib/atribucion/json3"
import { type Contexto, LIMITE, type Limite, pagadoAntes, pagar, redondear } from "@/lib/ingesta/gasto-material"
import type { Parte } from "@/lib/ingesta/partes"
import {
  type CambioDeTurno,
  contarMarcas,
  costoClaude,
  GUIA_DE_TURNOS,
  type MarcasDeTurnos,
  MODELO_POR_TAREA,
  pedidoDeTurnos,
  separarTurnos,
} from "@/lib/proveedores/anthropic"

/** Pessimistic: English caption text runs nearer 4 characters per token. */
const CARACTERES_POR_TOKEN = 3
const LINEAS_POR_CAMBIO = 3
const TOKENS_POR_CAMBIO = 20

/** The worst case of the turns request: everything sent, and a speaker change every few lines. */
export function estimarTurnos(lineas: readonly Linea[]): number {
  const enviados = GUIA_DE_TURNOS.length + pedidoDeTurnos(lineas).length
  return redondear(
    costoClaude(
      {
        input_tokens: Math.ceil(enviados / CARACTERES_POR_TOKEN),
        output_tokens: Math.ceil(lineas.length / LINEAS_POR_CAMBIO) * TOKENS_POR_CAMBIO,
      },
      MODELO_POR_TAREA.separarTurnos.modelo,
    ),
  )
}

/** One voice part per caption line, spoken by whoever opened the turn that line falls in. */
export function partesDeTurnos(lineas: readonly Linea[], cambios: readonly CambioDeTurno[]): Parte[] {
  const abre = new Map(cambios.map((c) => [c.linea, c.etiqueta]))
  let hablante: string | null = null
  return lineas.map(([segundo, hasta, texto], n) => {
    hablante = abre.get(n) ?? hablante
    return { texto, ubicacion: { segundo, hasta, hablante, pista: "voz" } }
  })
}

/** Everything Claude reads: a new model, guide or request template pays again instead of reusing old turns. */
export function huellaDeTurnos(entrada: { modelo: string; guia: string; pedido: string }): string {
  return createHash("sha256").update([entrada.modelo, entrada.guia, entrada.pedido].join("\0")).digest("hex")
}

const Turnos = z.object({
  huella: z.string(),
  cambios: z.array(z.object({ linea: z.number(), etiqueta: z.string() })),
})

/**
 * The paid turns step of change 5e: Claude's speaker changes over a material's captions, kept in the store with a
 * fingerprint of the lines so a rerun does not pay again. Writes nothing in the base.
 */
export async function turnosDelMaterial(
  ctx: Contexto,
  lineas: readonly Linea[],
): Promise<Limite | { limite: false; partes: Parte[]; turnos: MarcasDeTurnos }> {
  const { deps, material } = ctx
  const modelo = MODELO_POR_TAREA.separarTurnos.modelo
  const huella = huellaDeTurnos({ modelo, guia: GUIA_DE_TURNOS, pedido: pedidoDeTurnos(lineas) })
  const archivo = `materiales/${material.id}/atribucion/turnos.json`
  const previo = await pagadoAntes(ctx, archivo, Turnos)
  let cambios = previo?.huella === huella ? previo.cambios : null
  if (!cambios) {
    const pagado = await pagar(ctx, {
      archivo,
      proveedor: "anthropic",
      paso: "turnos",
      estimadoUsd: estimarTurnos(lineas),
      llamar: async () => {
        const r = await separarTurnos({ cliente: deps.claude, lineas })
        if (r.avisos.length > 0) console.warn(`Turnos del material ${material.id}: ${JSON.stringify(r.avisos)}`)
        return { datos: { huella, cambios: r.cambios }, realUsd: costoClaude(r.uso, modelo) }
      },
    })
    if (pagado.limite) return LIMITE
    cambios = pagado.datos.cambios
  }
  return { limite: false, partes: partesDeTurnos(lineas, cambios), turnos: contarMarcas(lineas, cambios) }
}
