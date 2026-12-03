import { randomUUID } from "node:crypto"
import type { SupabaseClient } from "@supabase/supabase-js"
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest"
import {
  asignarOtros,
  cambiarLista,
  confirmarOtros,
  descartarBorrador,
  publicarLista,
  volverAVersion,
} from "@/lib/acciones/listas"
import { ERROR_SOLO_CONI } from "@/lib/acciones/resultado"
import { leerAfirmacion } from "@/lib/datos/afirmaciones"
import { leerLista, leerNoCalzo, leerResumenDeListas } from "@/lib/datos/listas"
import { leerVocabulario } from "@/lib/datos/vocabulario"
import { revisionDe } from "@/lib/dominio/biblioteca/etiquetas-de-afirmacion"
import { type ListaEditable, listaDeClave, TEXTOS_DE_LISTAS } from "@/lib/dominio/listas"
import { versionDeExtraccion } from "@/lib/proveedores/anthropic/afirmaciones"
import type { Database } from "@/lib/supabase/database.types"
import { pool } from "./db"
import { restaurarListas } from "./listas-comun"
import { clienteDeServicio } from "./servicio"
import { clienteDeConi, clienteDelMantenedor } from "./sesion-coni"
import { borrarSembrado, sembrarAutor, sembrarMaterial } from "./siembra-biblioteca"

type Db = SupabaseClient<Database>

const SUFIJO = randomUUID().slice(0, 8)

let coni: Db
let wav: Db
let autora = ""
let material = ""

function lista(clave: string): ListaEditable {
  const l = listaDeClave(clave)
  if (!l) throw new Error(`Lista desconocida: ${clave}`)
  return l
}

async function uno(sql: string, params: unknown[]): Promise<string> {
  const { rows } = await pool.query<{ id: string }>(sql, params)
  const id = rows[0]?.id
  if (!id) throw new Error(`No se creó: ${sql.slice(0, 60)}`)
  return id
}

const idea = (texto: string) =>
  uno(
    `insert into public.afirmaciones (material_id, autor_id, tramo, ubicacion, texto, cita, tipo, evidencia)
     values ($1, $2, 0, '{"pagina":1}'::jsonb, $3, 'cita', 'consejo', 'estudio') returning id`,
    [material, autora, texto],
  )

const marca = (afirmacion: string, m: string, red: string, valor: string, porQue: string | null = null) =>
  uno(
    `insert into public.afirmacion_marcas (afirmacion_id, marca, red, valor, frase, certeza, por_que, origen)
     values ($1, $2, $3, $4, $5, 'media', $6, 'extraccion') returning id`,
    [afirmacion, m, red, valor, porQue ? `Frase de ${porQue}` : null, porQue],
  )

const valorDe = async (id: string) =>
  (
    await pool.query<{ valor: string; origen: string }>(
      "select valor, origen from public.afirmacion_marcas where id = $1",
      [id],
    )
  ).rows[0]

beforeAll(async () => {
  coni = await clienteDeConi()
  wav = await clienteDelMantenedor()
  autora = await sembrarAutor(`Autora listas ${SUFIJO}`)
  material = await sembrarMaterial({ titulo: `Material listas ${SUFIJO}`, autorId: autora })
})

afterEach(restaurarListas)

afterAll(async () => {
  await borrarSembrado([material], [], [autora])
  await restaurarListas()
  await pool.end()
})

describe("the readers", () => {
  it("read a list with its values, uses and every key it had, and the navigation", async () => {
    const a = await idea(`Usos ${SUFIJO}`)
    await marca(a, "problema", "linkedin", "rrhh_tarde")
    const leida = await leerLista(coni, lista("dolor-linkedin"))
    expect(leida.vigente.valores).toHaveLength(6)
    expect([leida.borrador, leida.anteriores]).toEqual([null, []])
    expect(leida.usos.rrhh_tarde).toBeGreaterThanOrEqual(1)
    expect(leida.ocupadas).toContain("juzgada_por_ia")
    const resumen = await leerResumenDeListas(coni)
    expect(resumen.listas.map((l) => [l.lista.clave, l.conBorrador])).toEqual(
      [
        "tipo",
        "evidencia",
        "publico-linkedin",
        "publico-instagram",
        "dolor-linkedin",
        "dolor-instagram",
        "emocion",
        "gancho",
      ].map((clave) => [clave, false]),
    )
  })
})

describe("cambiarLista and descartarBorrador", () => {
  it("save each change into one draft, refuse a bad one in her words, and discard it", async () => {
    const dolor = { clave: "dolor-linkedin" as const }
    expect(
      await cambiarLista(
        { db: coni },
        { ...dolor, operacion: { accion: "agrega", etiqueta: "Salud mental en el trabajo", descripcion: "" } },
      ),
    ).toEqual({ ok: true })
    expect(
      await cambiarLista(
        { db: coni },
        {
          ...dolor,
          operacion: {
            accion: "edita",
            valor: "salud_mental_en_el_trabajo",
            etiqueta: "Salud mental",
            descripcion: "Burnout",
          },
        },
      ),
    ).toEqual({ ok: true })
    const leida = await leerLista(coni, lista("dolor-linkedin"))
    expect(leida.borrador?.cambios).toEqual([{ accion: "agrega", valor: "salud_mental_en_el_trabajo", destino: null }])
    expect(leida.borrador?.valores.at(-1)).toEqual({
      valor: "salud_mental_en_el_trabajo",
      etiqueta: "Salud mental",
      descripcion: "Burnout",
    })
    expect((await leerResumenDeListas(coni)).listas.find((l) => l.lista.clave === "dolor-linkedin")?.conBorrador).toBe(
      true,
    )

    expect(
      await cambiarLista({ db: coni }, { clave: "emocion", operacion: { accion: "retira", valor: "otra" } }),
    ).toEqual({
      ok: false,
      error: TEXTOS_DE_LISTAS.protegido,
    })
    expect((await leerLista(coni, lista("emocion"))).borrador).toBeNull()

    expect(await descartarBorrador({ db: coni }, dolor)).toEqual({ ok: true })
    expect((await leerLista(coni, lista("dolor-linkedin"))).borrador).toBeNull()
  })

  it("keep WAV out of the app's actions", async () => {
    expect(
      await cambiarLista({ db: wav }, { clave: "gancho", operacion: { accion: "retira", valor: "mito" } }),
    ).toEqual({
      ok: false,
      error: ERROR_SOLO_CONI,
    })
  })
})

describe("publicarLista and volverAVersion", () => {
  it("publish with a motivo, move the fused tags, and the extraction then reads the new list", async () => {
    const a = await idea(`Fusión ${SUFIJO}`)
    const m = await marca(a, "problema", "linkedin", "rrhh_tarde")
    const servicio = clienteDeServicio()
    const antes = await leerVocabulario(servicio)
    await cambiarLista(
      { db: coni },
      {
        clave: "dolor-linkedin",
        operacion: { accion: "fusiona", valor: "rrhh_tarde", destino: "liderar_incertidumbre" },
      },
    )
    await cambiarLista(
      { db: coni },
      { clave: "dolor-linkedin", operacion: { accion: "retira", valor: "juzgada_por_ia" } },
    )
    expect(await publicarLista({ db: coni }, { clave: "dolor-linkedin", motivo: "  " })).toEqual({
      ok: false,
      error: TEXTOS_DE_LISTAS.faltaMotivo,
    })
    const publicada = await publicarLista({ db: coni }, { clave: "dolor-linkedin", motivo: "Ordenar los dolores" })
    expect(publicada.ok && publicada.movidas).toBeGreaterThanOrEqual(1)
    expect(await valorDe(m)).toEqual({ valor: "liderar_incertidumbre", origen: "extraccion" })
    // The claim page still reads the fused claim, and does not credit Coni with the fusion.
    const fusionada = await leerAfirmacion(coni, a)
    expect(fusionada?.correcciones.map((c) => [c.accion, c.marcaId])).toEqual([["fusiona", m]])
    expect(revisionDe(fusionada?.correcciones ?? [], "problema", "linkedin", m)).toBeNull()

    const despues = await leerVocabulario(servicio)
    expect(despues.dolor.linkedin.valores.map((v) => v.valor)).not.toContain("juzgada_por_ia")
    expect(despues.dolor.linkedin.valores.map((v) => v.valor)).not.toContain("rrhh_tarde")
    expect(despues.dolor.linkedin.versionId).not.toBe(antes.dolor.linkedin.versionId)
    expect(versionDeExtraccion(despues)).not.toBe(versionDeExtraccion(antes))
  })

  it("go back to the previous version, and refuse a version of another list", async () => {
    await cambiarLista({ db: coni }, { clave: "gancho", operacion: { accion: "retira", valor: "detras_de_escena" } })
    await publicarLista({ db: coni }, { clave: "gancho", motivo: "Casi no sale" })
    const conRetiro = await leerLista(coni, lista("gancho"))
    const inicial = conRetiro.anteriores[0]
    if (!inicial) throw new Error("Falta la versión anterior")
    const otraLista = (await leerLista(coni, lista("emocion"))).vigente.id
    expect(await volverAVersion({ db: coni }, { clave: "gancho", versionId: otraLista })).toEqual({
      ok: false,
      error: TEXTOS_DE_LISTAS.versionNoDisponible,
    })
    expect(await volverAVersion({ db: coni }, { clave: "gancho", versionId: inicial.id })).toEqual({ ok: true })
    expect((await leerLista(coni, lista("gancho"))).vigente.id).toBe(inicial.id)
  })
})

describe("Lo que no calzó", () => {
  it("reads the undecided otro marks, and assigns or confirms them", async () => {
    const a = await idea(`No calzó ${SUFIJO}`)
    const m1 = await marca(a, "problema", "instagram", "otro", "maternidad")
    const m2 = await marca(a, "solucion", "instagram", "otro", "crianza")
    const filas = await leerNoCalzo(coni)
    expect(filas.filter((f) => f.afirmacionId === a)).toEqual([
      {
        marcaId: m1,
        afirmacionId: a,
        lista: "dolor",
        red: "instagram",
        marca: "problema",
        redDeMarca: "instagram",
        frase: "Frase de maternidad",
        porQue: "maternidad",
        texto: `No calzó ${SUFIJO}`,
      },
      expect.objectContaining({ marcaId: m2, marca: "solucion" }),
    ])
    expect(await asignarOtros({ db: coni }, { marcas: [m1], valor: "techo_profesional" })).toEqual({
      ok: true,
      movidas: 1,
    })
    expect(await confirmarOtros({ db: coni }, { marcas: [m2] })).toEqual({ ok: true, confirmadas: 1 })
    expect(await valorDe(m1)).toEqual({ valor: "techo_profesional", origen: "coni" })
    expect(await valorDe(m2)).toEqual({ valor: "otro", origen: "coni" })
    expect((await leerNoCalzo(coni)).some((f) => f.afirmacionId === a)).toBe(false)
    expect(await asignarOtros({ db: wav }, { marcas: [m1], valor: "techo_profesional" })).toEqual({
      ok: false,
      error: ERROR_SOLO_CONI,
    })
  })
})
