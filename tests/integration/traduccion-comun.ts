import { randomUUID } from "node:crypto"
import Anthropic from "@anthropic-ai/sdk"
import { HttpResponse, http } from "msw"
import { type AlmacenEnMemoria, almacenEnMemoria } from "@/lib/proveedores/almacen"
import type { DepsTraduccion } from "@/lib/traduccion/traducir"
import { servidor } from "../msw"
import { CONI, pool } from "./db"
import { clienteDeServicio } from "./servicio"

const TEXTO_DEL_MATERIAL = "traduccion-7a"
const AUTORA = "Autora traduccion 7a"

/** No claims (no other suite leaves any), none of this suite's materials or authors, and no translation spend. */
export async function limpiarTraduccion(): Promise<void> {
  await pool.query("delete from public.afirmaciones")
  await pool.query("delete from public.materiales where texto_pegado = $1", [TEXTO_DEL_MATERIAL])
  await pool.query("delete from public.autores where nombre like $1", [`${AUTORA}%`])
  await pool.query("delete from public.gastos where clave like 'traduccion:%'")
}

export interface MaterialSembrado {
  materialId: string
  autorId: string
}

export async function sembrarMaterial(): Promise<MaterialSembrado> {
  // Author names are unique, and some tests seed two materials.
  const a = await pool.query<{ id: string }>(
    "insert into public.autores (nombre, tipo) values ($1, 'persona') returning id",
    [`${AUTORA} ${randomUUID()}`],
  )
  const autorId = a.rows[0]?.id ?? ""
  const m = await pool.query<{ id: string }>(
    `insert into public.materiales (tipo, autor_id, rol, texto_pegado, declaracion_sin_pacientes_en, subido_por)
     values ('documento', $1, 'referente', $2, now(), $3) returning id`,
    [autorId, TEXTO_DEL_MATERIAL, CONI],
  )
  return { materialId: m.rows[0]?.id ?? "", autorId }
}

/** An old claim as the 6c-1 backfill left it: free text, no marks, no hook row. */
export async function sembrarAntigua(
  m: MaterialSembrado,
  opciones: { gancho?: string | null; tramo?: number; antigua?: boolean } = {},
): Promise<string> {
  const { rows } = await pool.query<{ id: string }>(
    `insert into public.afirmaciones
       (material_id, autor_id, tramo, ubicacion, texto, cita, tipo, evidencia, publico, dolor, emocion, gancho,
        etiquetas_antiguas)
     values ($1, $2, $3, '{"pagina":1}'::jsonb, 'Una idea.', 'Una cita de la fuente.', 'dato', 'estudio', 'líderes',
             'sobrecarga', 'alivio', $4, $5)
     returning id`,
    [m.materialId, m.autorId, opciones.tramo ?? 1, opciones.gancho ?? null, opciones.antigua ?? true],
  )
  return rows[0]?.id ?? ""
}

export async function contar(sql: string, params: unknown[] = []): Promise<number> {
  return (await pool.query<{ n: number }>(sql, params)).rows[0]?.n ?? -1
}

export async function ahoraDeLaBase(): Promise<string> {
  return (await pool.query<{ ahora: Date }>("select now() as ahora")).rows[0]?.ahora.toISOString() ?? ""
}

interface CuerpoDeClaude {
  messages: { content: string }[]
}

/** Claude's default entry for a claim: three marks and a hook whose phrase is in no quote. */
const respuestaComun = (id: string) => ({
  id,
  marcas: [
    { marca: "emocion", red: "linkedin", valor: "alivio", frase: null, certeza: "media", porQue: null },
    { marca: "emocion", red: "instagram", valor: "alivio", frase: null, certeza: "baja", porQue: null },
    { marca: "problema", red: "linkedin", valor: "rrhh_tarde", frase: null, certeza: "media", porQue: null },
  ],
  gancho_detalle: {
    fraseExacta: "lo que sea",
    fraseSinGancho: "Una idea dicha directo.",
    tipo: "verdad_incomoda",
    certeza: "media",
  },
})

/**
 * Claude answers every claim it is sent (except `omitir`) with `respuestas` (raw, as Claude would write it; the default
 * entry otherwise), and keeps the ids of each request. `alResponder` runs before each answer, with that request's ids.
 */
export function simularClaudeDeTraduccion(
  opciones: {
    omitir?: readonly string[]
    alResponder?: (ids: string[]) => Promise<void>
    respuestas?: (id: string) => object
  } = {},
): { pedidos: string[][] } {
  const registro: { pedidos: string[][] } = { pedidos: [] }
  servidor.use(
    http.post<never, CuerpoDeClaude>("https://api.anthropic.com/v1/messages", async ({ request }) => {
      const cuerpo = await request.json()
      const texto = cuerpo.messages[0]?.content ?? ""
      const ids = [...texto.matchAll(/"id":"([0-9a-f-]{36})"/g)].flatMap((m) => (m[1] ? [m[1]] : []))
      registro.pedidos.push(ids)
      await opciones.alResponder?.(ids)
      const afirmaciones = ids
        .filter((id) => !opciones.omitir?.includes(id))
        .map((id) => ({ id, ...(opciones.respuestas ?? respuestaComun)(id) }))
      return HttpResponse.json({
        id: "msg_prueba",
        type: "message",
        role: "assistant",
        model: "claude-sonnet-5-5",
        content: [{ type: "text", text: JSON.stringify({ afirmaciones }) }],
        stop_reason: "end_turn",
        stop_sequence: null,
        usage: { input_tokens: 3000, output_tokens: 2000, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 },
      })
    }),
  )
  return registro
}

export function depsDeTraduccion(): DepsTraduccion & { almacen: AlmacenEnMemoria } {
  return {
    db: clienteDeServicio(),
    almacen: almacenEnMemoria(),
    claude: new Anthropic({ apiKey: "sk-ant-clave-de-prueba", maxRetries: 0 }),
    ahora: () => new Date().toISOString(),
  }
}
