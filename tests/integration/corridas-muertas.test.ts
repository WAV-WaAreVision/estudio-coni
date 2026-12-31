import { randomUUID } from "node:crypto"
import { afterAll, describe, expect, it } from "vitest"
import { procesarMaterial } from "@/lib/ingesta/procesar"
import {
  EDAD_DE_CORRIDA_MUERTA_MS,
  MOTIVO_CORRIDA_MUERTA,
  MOTIVO_SIN_CORRIDA,
  rescatarCorridasMuertas,
  rescatarSinCorrida,
} from "@/lib/mantenimiento/corridas-muertas"
import { CONI, como, comoConi, pool } from "./db"
import { almacenEnMemoria, crearMaterial, deps, limpiar, simularClaude, TEXTO_CHILENO } from "./procesar-comun"
import { clienteDeServicio } from "./servicio"
import { borrarSembrado, sembrarAutor, sembrarMaterial } from "./siembra-biblioteca"

const SUFIJO = randomUUID().slice(0, 8)
const materiales: string[] = []
const autores: string[] = []

afterAll(async () => {
  await limpiar()
  await borrarSembrado(materiales, [], autores)
  await pool.end()
})

const haceHoras = (horas: number) => new Date(Date.now() - horas * 60 * 60 * 1000).toISOString()
const ahora = () => new Date().toISOString()

async function tomado(
  corridaDesde: string | null,
  extra: { estado?: "listo" | "procesando" | "fallido"; motivo?: string; corrida?: string | null } = {},
): Promise<string> {
  const autor = await sembrarAutor(`Autora de corrida ${SUFIJO} ${randomUUID().slice(0, 4)}`)
  autores.push(autor)
  const id = await sembrarMaterial({
    titulo: `Corrida ${SUFIJO}`,
    autorId: autor,
    estado: extra.estado ?? "procesando",
    creadoEn: haceHoras(24),
    motivo: extra.motivo,
  })
  materiales.push(id)
  await pool.query("update public.materiales set corrida_id = $2, corrida_desde = $3 where id = $1", [
    id,
    extra.corrida !== undefined ? extra.corrida : corridaDesde ? "run_muerta" : null,
    corridaDesde,
  ])
  return id
}

async function fila(id: string) {
  const { rows } = await pool.query<{
    estado: string
    motivo_fallo: string | null
    corrida_id: string | null
    corrida_desde: string | null
  }>("select estado, motivo_fallo, corrida_id, corrida_desde from public.materiales where id = $1", [id])
  return rows[0]
}

describe("rescatarCorridasMuertas", () => {
  it("waits two hours: far past the 30-minute limit of one attempt of procesar-material", () => {
    expect(EDAD_DE_CORRIDA_MUERTA_MS).toBe(2 * 60 * 60 * 1000)
  })

  it("releases a run that has not renewed its claim in two hours and gives Coni Reintentar", async () => {
    const muerta = await tomado(haceHoras(3))

    const resultado = await rescatarCorridasMuertas({ db: clienteDeServicio(), ahora })

    expect(resultado.materiales).toContain(muerta)
    expect(await fila(muerta)).toEqual({
      estado: "procesando",
      motivo_fallo: MOTIVO_CORRIDA_MUERTA,
      corrida_id: null,
      corrida_desde: null,
    })
  })

  it("rescues a material handed to a chained run that never started, and leaves a recent hand-off alone (5c)", async () => {
    const perdido = await tomado(haceHoras(3), { corrida: null })
    const reciente = await tomado(haceHoras(1), { corrida: null })

    const resultado = await rescatarCorridasMuertas({ db: clienteDeServicio(), ahora })

    expect(resultado.materiales).toContain(perdido)
    expect(resultado.materiales).not.toContain(reciente)
    expect(await fila(perdido)).toEqual({
      estado: "procesando",
      motivo_fallo: MOTIVO_CORRIDA_MUERTA,
      corrida_id: null,
      corrida_desde: null,
    })
    expect((await fila(reciente))?.motivo_fallo).toBeNull()
  })

  it("leaves a live run, an untaken material, a ready one and one marked to delete alone", async () => {
    const viva = await tomado(haceHoras(1))
    const sinCorrida = await tomado(null)
    const listo = await tomado(haceHoras(3), { estado: "listo" })
    const marcado = await tomado(haceHoras(3))
    await pool.query("update public.materiales set borrar_desde = now() where id = $1", [marcado])

    const resultado = await rescatarCorridasMuertas({ db: clienteDeServicio(), ahora })

    for (const id of [viva, sinCorrida, listo, marcado]) expect(resultado.materiales).not.toContain(id)
    expect((await fila(viva))?.corrida_id).toBe("run_muerta")
    expect((await fila(viva))?.motivo_fallo).toBeNull()
    expect((await fila(listo))?.corrida_id).toBe("run_muerta")
    expect((await fila(marcado))?.corrida_id).toBe("run_muerta")
  })
})

describe("rescatarSinCorrida", () => {
  async function enCola(horas: number, confirmado: boolean): Promise<string> {
    const id = await tomado(null)
    await pool.query(
      "update public.materiales set en_cola_desde = $2, confirmado_en = case when $3 then $2::timestamptz end where id = $1",
      [id, haceHoras(horas), confirmado],
    )
    return id
  }

  it("offers Reintentar only for a confirmed material nobody took in a day", async () => {
    const perdido = await enCola(25, true)
    const esperando = await enCola(20, true)
    const sinConfirmar = await enCola(25, false)

    const { materiales: rescatados } = await rescatarSinCorrida({ db: clienteDeServicio(), ahora })

    expect(rescatados).toContain(perdido)
    expect((await fila(perdido))?.motivo_fallo).toBe(MOTIVO_SIN_CORRIDA)
    for (const id of [esperando, sinConfirmar]) expect((await fila(id))?.motivo_fallo).toBeNull()
  })

  it("waits for the queue of a folder while a folder is still paying, and only then", async () => {
    const { rows } = await pool.query<{ id: string }>(
      `insert into public.lotes (autor_id, rol, archivos, repetidos, estimado_min_usd, estimado_max_usd, desglose,
         declaracion_sin_pacientes_en, creado_por)
       select id, 'referente', 1, 0, 0, 1, '{}', now(), $1 from public.autores where tipo = 'coni' returning id`,
      [CONI],
    )
    const carpeta = rows[0]?.id
    const clave = `prueba:${randomUUID()}`
    try {
      const enFila = await enCola(25, true)
      await pool.query("update public.materiales set lote_id = $2 where id = $1", [enFila, carpeta])
      await pool.query(
        `insert into public.gastos (proveedor, paso, mes, estimado_usd, real_usd, estado, clave, lote_id)
         values ('anthropic', 'afirmaciones', date_trunc('month', now())::date, 0.01, 0.01, 'confirmado', $1, $2)`,
        [clave, carpeta],
      )
      const rescatar = async () => (await rescatarSinCorrida({ db: clienteDeServicio(), ahora })).materiales
      expect(await rescatar()).not.toContain(enFila)
      // Its queue is another one, and three days is no queue at all.
      const [suelto, perdido] = [await enCola(25, true), await enCola(73, true)]
      await pool.query("update public.materiales set lote_id = $2 where id = any($1)", [[suelto, perdido], carpeta])
      await pool.query("update public.materiales set reprocesado_en = now() where id = $1", [suelto])
      expect(await rescatar()).toEqual(expect.arrayContaining([suelto, perdido]))
      expect((await fila(enFila))?.motivo_fallo).toBeNull()
      await pool.query("update public.gastos set creado_en = $2 where clave = $1", [clave, haceHoras(25)])
      expect(await rescatar()).toContain(enFila)
    } finally {
      await pool.query("delete from public.gastos where clave = $1", [clave])
      await pool.query("delete from public.lotes where id = $1", [carpeta])
    }
  })

  it("leaves alone what a live run holds, what is between two chained runs, what has a reason and what she deleted", async () => {
    const viva = await enCola(25, true)
    const entreCorridas = await enCola(25, true)
    const conMotivo = await enCola(25, true)
    const borrado = await enCola(25, true)
    const reciente = haceHoras(0.1)
    await pool.query("update public.materiales set corrida_id = 'run_viva', corrida_desde = $2 where id = $1", [
      viva,
      reciente,
    ])
    await pool.query("update public.materiales set corrida_desde = $2 where id = $1", [entreCorridas, reciente])
    await pool.query("update public.materiales set motivo_fallo = 'Llegaste al límite.' where id = $1", [conMotivo])
    await pool.query("update public.materiales set borrar_desde = now() where id = $1", [borrado])
    const antes = await Promise.all([viva, entreCorridas, conMotivo, borrado].map(fila))

    const { materiales: rescatados } = await rescatarSinCorrida({ db: clienteDeServicio(), ahora })

    for (const id of [viva, entreCorridas, conMotivo, borrado]) expect(rescatados).not.toContain(id)
    expect(await Promise.all([viva, entreCorridas, conMotivo, borrado].map(fila))).toEqual(antes)
  })

  it("is taken only once when the lost run starts after Reintentar, and the reason goes", async () => {
    const almacen = almacenEnMemoria()
    let otra: unknown
    const claude = simularClaude({
      // The run of Reintentar arrives while the late one works.
      antesDeExtraer: async () => {
        otra = await procesarMaterial(await deps(almacen, { corrida: "run_reintento" }), id)
      },
    })
    const id = await crearMaterial(almacen, { tipo: "documento", texto_pegado: TEXTO_CHILENO })
    await pool.query("update public.materiales set en_cola_desde = $2, confirmado_en = $2 where id = $1", [
      id,
      haceHoras(25),
    ])
    await rescatarSinCorrida({ db: clienteDeServicio(), ahora })
    expect((await fila(id))?.motivo_fallo).toBe(MOTIVO_SIN_CORRIDA)
    await como(comoConi, async (c) => {
      await c.query("select public.reintentar_material($1)", [id])
      await c.query("commit")
    })

    const tardia = await procesarMaterial(await deps(almacen, { corrida: "run_tardia" }), id)

    expect(tardia).toEqual({ resultado: "listo" })
    expect(otra).toEqual({ resultado: "en_curso" })
    expect(claude.afirmaciones).toHaveLength(1)
    expect(await fila(id)).toEqual({ estado: "listo", motivo_fallo: null, corrida_id: null, corrida_desde: null })
  })
})
