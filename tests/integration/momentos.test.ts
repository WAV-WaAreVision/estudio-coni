import { randomUUID } from "node:crypto"
import type { SupabaseClient } from "@supabase/supabase-js"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { momentosDelRespaldo } from "@/lib/datos/momentos"
import type { Database } from "@/lib/supabase/database.types"
import { pool } from "./db"
import { clienteDeConi } from "./sesion-coni"
import { borrarSembrado, sembrarAutor, sembrarMaterial } from "./siembra-biblioteca"

const SUFIJO = randomUUID().slice(0, 8)
const VIDEO = "https://www.youtube.com/watch?v=z2TSHNK8fY8"

let coni: SupabaseClient<Database>
let autor = ""
const materiales: string[] = []

async function sembrar(tipo: "link" | "audio" | "documento"): Promise<string> {
  const id = await sembrarMaterial({ titulo: `Momentos ${SUFIJO}`, autorId: autor, tipo })
  materiales.push(id)
  if (tipo === "link") await pool.query("update public.materiales set origen_url = $2 where id = $1", [id, VIDEO])
  if (tipo === "audio") {
    await pool.query("update public.materiales set archivo_clave = $2 where id = $1", [
      id,
      `materiales/${id}/original.mp3`,
    ])
  }
  return id
}

async function afirmacion(materialId: string, ubicacion: object): Promise<string> {
  const { rows } = await pool.query<{ id: string }>(
    `insert into public.afirmaciones (material_id, autor_id, tramo, ubicacion, texto, cita, tipo, evidencia)
     values ($1, $2, 0, $3::jsonb, 'texto', 'cita', 'consejo', 'opinion') returning id`,
    [materialId, autor, JSON.stringify(ubicacion)],
  )
  const id = rows[0]?.id
  if (!id) throw new Error("No se creó la afirmación")
  return id
}

beforeAll(async () => {
  coni = await clienteDeConi()
  autor = await sembrarAutor(`Autora momentos ${SUFIJO}`)
})

afterAll(async () => {
  await borrarSembrado(materiales, [], [autor])
  await pool.end()
})

describe("momentosDelRespaldo", () => {
  it("reads each claim's second and material through Coni's session, keeping the backing's authors and order", async () => {
    const enVideo = await afirmacion(await sembrar("link"), { segundo: 621, hablante: "speaker_0", pista: "voz" })
    const audio = await sembrar("audio")
    const enAudio = await afirmacion(audio, { segundo: 30, hasta: 44.5, pista: "voz" })
    const enPagina = await afirmacion(await sembrar("documento"), { pagina: 3 })

    expect(
      await momentosDelRespaldo(coni, [
        { id: enAudio, autor: "Jane P. Kim" },
        { id: enVideo, autor: "Kilian M. Pohl" },
        { id: enPagina, autor: "OMS" },
        { id: randomUUID(), autor: "Una afirmación borrada" },
      ]),
    ).toEqual([
      {
        afirmacionId: enAudio,
        autor: "Jane P. Kim",
        desde: 30,
        hasta: 44.5,
        origen: { tipo: "archivo", materialId: audio },
      },
      {
        afirmacionId: enVideo,
        autor: "Kilian M. Pohl",
        desde: 621,
        hasta: null,
        origen: { tipo: "youtube", enlace: VIDEO },
      },
    ])
  })

  it("leaves out a claim whose material is marked for deletion", async () => {
    const audio = await sembrar("audio")
    const id = await afirmacion(audio, { segundo: 30, pista: "voz" })
    await pool.query("update public.materiales set borrar_desde = now() where id = $1", [audio])
    expect(await momentosDelRespaldo(coni, [{ id, autor: "Jane P. Kim" }])).toEqual([])
  })

  it("reads nothing for a backing without claims", async () => {
    expect(await momentosDelRespaldo(coni, [])).toEqual([])
  })
})
