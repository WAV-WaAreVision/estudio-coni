import Anthropic from "@anthropic-ai/sdk"
import { HttpResponse, http } from "msw"
import type { DepsDebates } from "@/lib/debates/revisar"
import type { VeredictoDePar } from "@/lib/dominio/debates"
import { almacenEnMemoria } from "@/lib/proveedores/almacen"
import { servidor } from "../msw"
import { CONI, pool } from "./db"
import { texto as textoDeVector, vec } from "./huellas-comun"
import { clienteDeServicio } from "./servicio"

const MARCA = "debates-2a"

/** No claims (their pairs cascade), topics, authors or materials of these suites, and no debate spend. */
export async function limpiarDebates(): Promise<void> {
  await pool.query("delete from public.afirmaciones")
  await pool.query("delete from public.temas")
  await pool.query("delete from public.materiales where texto_pegado = $1", [MARCA])
  await pool.query("delete from public.autores where nombre like $1", [`${MARCA} %`])
  await pool.query("delete from public.gastos where clave like 'debates:%'")
}

/** An author with a material of theirs. «Sin autor» is the old filler row, which may already exist. */
export async function autora(nombre: string): Promise<{ autorId: string; materialId: string }> {
  const a = await pool.query<{ id: string }>(
    `insert into public.autores (nombre, tipo) values ($1, 'persona')
     on conflict (nombre_normalizado) do update set nombre = excluded.nombre returning id`,
    [nombre === "Sin autor" ? nombre : `${MARCA} ${nombre}`],
  )
  const autorId = a.rows[0]?.id ?? ""
  const m = await pool.query<{ id: string }>(
    `insert into public.materiales (tipo, titulo, autor_id, rol, texto_pegado, declaracion_sin_pacientes_en, subido_por)
     values ('documento', $1, $2, 'referente', $3, now(), $4) returning id`,
    [`Charla de ${nombre}`, autorId, MARCA, CONI],
  )
  return { autorId, materialId: m.rows[0]?.id ?? "" }
}

/** A claim with a vector of the current model, unless `modelo` says another. */
export async function idea(
  de: { autorId: string | null; materialId: string },
  v: Record<number, number> | null,
  extra: {
    texto?: string
    postura?: string
    tema?: string
    provisorio?: string
    excluida?: boolean
    modelo?: string
  } = {},
): Promise<string> {
  const { rows } = await pool.query<{ id: string }>(
    `insert into public.afirmaciones
       (material_id, autor_id, tramo, ubicacion, texto, postura, cita, tipo, evidencia, tema_id, tema_provisorio_id,
        parecido_provisorio, excluida, vector, modelo_vector)
     values ($1, $2, 0, '{"pagina": 1}', $3, $4, 'cita', 'consejo', 'opinion', $5, $6,
             case when $6::uuid is null then null else 0.5 end, $7, $8::extensions.vector,
             case when $8 is null then null else coalesce($9, public.modelo_de_huellas_vigente()) end)
     returning id`,
    [
      de.materialId,
      de.autorId,
      extra.texto ?? "Una idea.",
      extra.postura ?? null,
      extra.tema ?? null,
      extra.provisorio ?? null,
      extra.excluida ?? false,
      v ? textoDeVector(vec(v)) : null,
      extra.modelo ?? null,
    ],
  )
  return rows[0]?.id ?? ""
}

/** Two ids in the order the database keeps a pair. */
export const enOrden = (x: string, y: string): [string, string] => (x < y ? [x, y] : [y, x])

export function depsDeDebates(): DepsDebates {
  return {
    db: clienteDeServicio(),
    almacen: almacenEnMemoria(),
    claude: new Anthropic({ apiKey: "sk-ant-clave-de-prueba", maxRetries: 0 }),
    ahora: () => new Date().toISOString(),
  }
}

interface IdeaEnviada {
  id: string
  autor: string
  texto: string
  postura: string | null
}
type Respuesta = Partial<Omit<VeredictoDePar, "a" | "b">> | null

/**
 * Claude answers each pair with what `responder` says of its two ideas (null leaves the pair out). `alResponder` runs
 * before each answer with the number of the request (from 1); returning "rechazo" makes Claude decline it.
 */
export function simularClaudeDeDebates(
  responder: (a: IdeaEnviada, b: IdeaEnviada) => Respuesta = () => ({}),
  alResponder: (pedido: number) => Promise<"rechazo" | undefined> = async () => undefined,
): { pedidos: number } {
  const registro = { pedidos: 0 }
  servidor.use(
    http.post<never, { messages: { content: string }[] }>(
      "https://api.anthropic.com/v1/messages",
      async ({ request }) => {
        registro.pedidos += 1
        const rechazo = (await alResponder(registro.pedidos)) === "rechazo"
        const cuerpo = await request.json()
        const dentro = /<fuente>\n([\s\S]*)\n<\/fuente>/.exec(cuerpo.messages[0]?.content ?? "")?.[1] ?? "{}"
        const fuente: { ideas: IdeaEnviada[]; pares: { a: string; b: string }[] } = JSON.parse(dentro)
        const porId = new Map(fuente.ideas.map((i) => [i.id, i]))
        const pares = fuente.pares.flatMap((par) => {
          const a = porId.get(par.a)
          const b = porId.get(par.b)
          const respuesta = a && b ? responder(a, b) : null
          if (!respuesta) return []
          return [
            { ...par, veredicto: "coinciden", razon: "Dicen lo mismo.", dependeDe: [], seguro: true, ...respuesta },
          ]
        })
        return HttpResponse.json({
          id: "msg_prueba",
          type: "message",
          role: "assistant",
          model: "claude-sonnet-5-5",
          content: rechazo ? [] : [{ type: "text", text: JSON.stringify({ pares }) }],
          stop_reason: rechazo ? "refusal" : "end_turn",
          stop_sequence: null,
          usage: { input_tokens: 1000, output_tokens: 1000 },
        })
      },
    ),
  )
  return registro
}
