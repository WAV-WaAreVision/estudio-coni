import { randomUUID } from "node:crypto"
import type { SupabaseClient } from "@supabase/supabase-js"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import {
  contarParaRevisarEnInicio,
  leerLoteDeLaSemana,
  leerRevisionDeEtiquetas,
  leerVocesDeLaSemana,
} from "@/lib/datos/lote-de-etiquetas"
import { NOMBRE_DE_CAMPO } from "@/lib/dominio/biblioteca/etiquetas-de-afirmacion"
import type { Database } from "@/lib/supabase/database.types"
import { pool } from "./db"
import { SEMANA } from "./lote-de-etiquetas-comun"
import { clienteDeConi, clienteDelMantenedor } from "./sesion-coni"
import { borrarSembrado, sembrarAutor, sembrarMaterial, sembrarVoz } from "./siembra-biblioteca"

const SUFIJO = randomUUID().slice(0, 8)
const VIDEO = "https://youtu.be/z2TSHNK8fY8"

let coni: SupabaseClient<Database>
let wav: SupabaseClient<Database>
let autora = ""
let material = ""
let sinClasificar = ""
let conMarca = ""
let marca = ""
let voz = ""

async function id(sql: string, params: unknown[]): Promise<string> {
  const { rows } = await pool.query<{ id: string }>(sql, params)
  const valor = rows[0]?.id
  if (!valor) throw new Error(`No se creó: ${sql.slice(0, 60)}`)
  return valor
}

const idea = (texto: string, tipo: string) =>
  id(
    `insert into public.afirmaciones (material_id, autor_id, tramo, ubicacion, texto, cita, tipo, evidencia)
     values ($1, $2, 0, '{"pagina":1}'::jsonb, $3, 'cita', $4, 'estudio') returning id`,
    [material, autora, texto, tipo],
  )

beforeAll(async () => {
  coni = await clienteDeConi()
  wav = await clienteDelMantenedor()
  autora = await sembrarAutor(`Autora lote ${SUFIJO}`)
  material = await sembrarMaterial({ titulo: `Material lote ${SUFIJO}`, autorId: autora })
  await pool.query("update public.materiales set origen_url = $2 where id = $1", [material, VIDEO])
  sinClasificar = await idea("Sin clasificar", "sin_clasificar")
  conMarca = await idea("Con una emoción dudosa", "consejo")
  marca = await id(
    `insert into public.afirmacion_marcas (afirmacion_id, marca, red, valor, frase, certeza, origen)
     values ($1, 'emocion', 'linkedin', 'escepticismo', 'No me lo creo', 'baja', 'extraccion') returning id`,
    [conMarca],
  )
  voz = await sembrarVoz(material, {
    etiqueta: "speaker_1",
    orden: 1,
    rol: "moderador",
    nombre: `Moderadora ${SUFIJO}`,
    frase: "Le damos la palabra a la moderadora.",
    segundo: 75,
    afirmaciones: 2,
  })
  // This week's batch written as postgres, so the readers do not depend on what else the local database holds.
  // Positions jump from 1 to 3 on purpose: a batch can have gaps (a voice or claim hidden after it was built).
  await pool.query(`delete from public.lotes_de_etiquetas where semana = ${SEMANA}`)
  const lote = await id(`insert into public.lotes_de_etiquetas (semana) values (${SEMANA}) returning id`, [])
  await pool.query("insert into public.lote_de_voces_items (lote_id, posicion, voz_id) values ($1, 1, $2)", [lote, voz])
  await pool.query(
    `insert into public.lote_de_etiquetas_items (lote_id, posicion, afirmacion_id, campo, red, marca_id, motivo)
     values ($1, 3, $2, 'tipo', 'todas', null, 'sin_clasificar'),
            ($1, 4, $3, 'emocion', 'linkedin', $4, 'certeza_baja')`,
    [lote, sinClasificar, conMarca, marca],
  )
})

afterAll(async () => {
  await pool.query(`delete from public.lotes_de_etiquetas where semana = ${SEMANA}`)
  await borrarSembrado([material], [], [autora])
})

describe("leerLoteDeLaSemana", () => {
  it("reads the week's tag items in order, each with whether it is done, for Coni and for WAV", async () => {
    const esperado = [
      {
        posicion: 3,
        afirmacionId: sinClasificar,
        campo: "tipo",
        red: "todas",
        marcaId: null,
        motivo: "sin_clasificar",
        hecha: false,
      },
      {
        posicion: 4,
        afirmacionId: conMarca,
        campo: "emocion",
        red: "linkedin",
        marcaId: marca,
        motivo: "certeza_baja",
        hecha: false,
      },
    ]
    expect(await leerLoteDeLaSemana(coni)).toEqual(esperado)
    expect(await leerLoteDeLaSemana(wav)).toEqual(esperado)
  })
})

describe("leerVocesDeLaSemana (change 5d-3)", () => {
  it("reads the week's voices with their material's title and «Escuchar» at the phrase", async () => {
    expect(await leerVocesDeLaSemana(coni)).toMatchObject([
      {
        posicion: 1,
        hecha: false,
        voz: { id: voz, nombre: `Moderadora ${SUFIJO}`, frase: "Le damos la palabra a la moderadora.", segundo: 75 },
        material: `Material lote ${SUFIJO}`,
        momento: { autor: `Moderadora ${SUFIJO}`, desde: 75, hasta: null, origen: { tipo: "youtube", enlace: VIDEO } },
      },
    ])
  })
})

describe("leerRevisionDeEtiquetas and contarParaRevisarEnInicio", () => {
  it("give the voices and a card per tag item, and one count for both that drops as she confirms", async () => {
    expect(await contarParaRevisarEnInicio(coni)).toBe(3)
    expect(await leerRevisionDeEtiquetas(coni)).toMatchObject({
      estado: "lista",
      voces: [{ posicion: 1, hecha: false }],
      tarjetas: [
        { posicion: 3, estado: "pendiente", texto: "Sin clasificar", titulo: NOMBRE_DE_CAMPO.tipo },
        { posicion: 4, estado: "pendiente", texto: "Con una emoción dudosa", titulo: "Emoción en LinkedIn" },
      ],
    })

    const { error } = await coni.rpc("confirmar_etiqueta", {
      p_afirmacion: conMarca,
      p_campo: "emocion",
      p_red: "linkedin",
      p_marca_id: marca,
    })
    expect(error).toBeNull()
    expect(await contarParaRevisarEnInicio(coni)).toBe(2)

    const { error: errorDeVoz } = await coni.rpc("confirmar_voz", { p_voz: voz, p_autor: autora, p_rol: "moderador" })
    expect(errorDeVoz).toBeNull()
    expect(await leerRevisionDeEtiquetas(coni)).toMatchObject({
      estado: "lista",
      voces: [{ posicion: 1, hecha: true }],
      tarjetas: [
        { posicion: 3, estado: "pendiente" },
        { posicion: 4, estado: "hecha", revision: "Confirmada por ti" },
      ],
    })
    expect(await contarParaRevisarEnInicio(coni)).toBe(1)
  })
})

// Last on purpose: it drops the hand-written batch above. `voces_de_la_semana` never builds the batch, so a reader
// that asked for the voices before (or alongside) `lote_de_la_semana` would see none on her first read of a week.
describe("the first read of a new week (change 5d-3)", () => {
  let nueva = ""

  // Seeded once for the block, so each test also runs alone (`-t`).
  beforeAll(async () => {
    nueva = await sembrarVoz(material, {
      etiqueta: "speaker_2",
      orden: 2,
      rol: "expositor",
      nombre: `Expositora ${SUFIJO}`,
      // Far above any voice the shared local database may hold, so it is among the batch's five.
      afirmaciones: 100000,
    })
  })

  it("builds the batch before reading the voices, so a waiting voice shows on that very read", async () => {
    await pool.query(`delete from public.lotes_de_etiquetas where semana = ${SEMANA}`)

    const revision = await leerRevisionDeEtiquetas(coni)
    expect(revision.estado).toBe("lista")
    if (revision.estado !== "lista") return
    expect(revision.voces).toContainEqual(
      expect.objectContaining({ hecha: false, voz: expect.objectContaining({ id: nueva }) }),
    )
  })

  it("counts that voice in Inicio on the first read of a new week too", async () => {
    await pool.query(`delete from public.lotes_de_etiquetas where semana = ${SEMANA}`)
    expect(await contarParaRevisarEnInicio(coni)).toBeGreaterThanOrEqual(1)
    const voces = await leerVocesDeLaSemana(coni)
    expect(voces.filter((v) => v.voz.nombre === `Expositora ${SUFIJO}` && !v.hecha)).toHaveLength(1)
  })
})
