import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest"
import { CALIBRACION_INICIAL } from "@/lib/dominio/parecido"
import { asignarTemasProvisorios } from "@/lib/ingesta/pilar-provisorio"
import { pool } from "./db"
import { afirmacion, reiniciarHuellas, tema, vec } from "./huellas-comun"
import { clienteDeServicio } from "./servicio"

afterAll(() => pool.end())
beforeEach(reiniciarHuellas)
afterEach(reiniciarHuellas)

const db = clienteDeServicio()

async function provisorioDe(id: string) {
  const { rows } = await pool.query<{ tema: string | null; parecido: number | null }>(
    `select tema_provisorio_id as tema, round(parecido_provisorio::numeric, 4)::float8 as parecido
       from public.afirmaciones where id = $1`,
    [id],
  )
  return rows[0]
}

/** Until the step's update waits on a row lock held by another transaction. */
async function esperarBloqueo() {
  for (let intento = 0; intento < 100; intento += 1) {
    const { rows } = await pool.query(
      `select 1 from pg_stat_activity
        where wait_event_type = 'Lock' and query like '%asignar_temas_provisorios%'`,
    )
    if (rows.length > 0) return
    await new Promise((listo) => setTimeout(listo, 50))
  }
  throw new Error("El paso nunca esperó el bloqueo de la fila.")
}

/**
 * One active topic on axis 0 and one merged into it. Scores against it (inner product of unit vectors): `igual` 1,
 * `media` 0.7071, `lejos` 0.4472.
 */
async function escena() {
  const cercano = await tema("Cercano", vec({ 0: 1 }))
  await tema("Fusionado", vec({ 0: 1 }), { fusionado: cercano })
  return {
    cercano,
    igual: await afirmacion(vec({ 0: 1 })),
    media: await afirmacion(vec({ 0: 1, 1: 1 })),
    lejos: await afirmacion(vec({ 0: 1, 1: 2 })),
    oculta: await afirmacion(vec({ 0: 1 }), { excluida: true }),
    conTema: await afirmacion(vec({ 0: 1 }), { tema: cercano }),
    sinVector: await afirmacion(null),
  }
}

describe("asignarTemasProvisorios", () => {
  it("gives each live claim without topic its nearest active topic from 0.5, and nothing below", async () => {
    const e = await escena()

    const resultado = await asignarTemasProvisorios(db, CALIBRACION_INICIAL)

    expect(resultado).toEqual({ revisadas: 3, conProvisorio: 2, cambiadas: 2 })
    expect(await provisorioDe(e.igual)).toEqual({ tema: e.cercano, parecido: 1 })
    expect(await provisorioDe(e.media)).toEqual({ tema: e.cercano, parecido: expect.closeTo(Math.SQRT1_2, 4) })
    expect(await provisorioDe(e.lejos)).toEqual({ tema: null, parecido: null })
  })

  it("leaves hidden claims, claims with a topic and claims without a vector alone", async () => {
    const e = await escena()

    await asignarTemasProvisorios(db, CALIBRACION_INICIAL)

    for (const id of [e.oculta, e.conTema, e.sinVector]) {
      expect(await provisorioDe(id)).toEqual({ tema: null, parecido: null })
    }
  })

  it("follows the calibration's threshold and clears what no longer reaches it", async () => {
    const e = await escena()
    await asignarTemasProvisorios(db, CALIBRACION_INICIAL)

    const resultado = await asignarTemasProvisorios(db, { ...CALIBRACION_INICIAL, pilarProvisorio: 0.75 })

    expect(resultado).toEqual({ revisadas: 3, conProvisorio: 1, cambiadas: 1 })
    expect(await provisorioDe(e.media)).toEqual({ tema: null, parecido: null })
    expect(await provisorioDe(e.igual)).toEqual({ tema: e.cercano, parecido: 1 })
  })

  it("clears a stale provisional topic that nothing reaches any more", async () => {
    const e = await escena()
    await pool.query(
      "update public.afirmaciones set tema_provisorio_id = $2, parecido_provisorio = 0.9 where id = $1",
      [e.lejos, e.cercano],
    )

    await asignarTemasProvisorios(db, CALIBRACION_INICIAL)

    expect(await provisorioDe(e.lejos)).toEqual({ tema: null, parecido: null })
  })

  it("writes nothing on a second run when nothing moved", async () => {
    await escena()
    await asignarTemasProvisorios(db, CALIBRACION_INICIAL)

    expect(await asignarTemasProvisorios(db, CALIBRACION_INICIAL)).toEqual({
      revisadas: 3,
      conProvisorio: 2,
      cambiadas: 0,
    })
  })

  it("picks the nearer of two active topics", async () => {
    await tema("Lejano", vec({ 0: 1 }))
    const cercano = await tema("Cercano", vec({ 1: 1 }))
    // 0.8944 against `cercano`, 0.4472 against `lejano`: both reach 0.4, the nearer one wins.
    const id = await afirmacion(vec({ 0: 1, 1: 2 }))

    await asignarTemasProvisorios(db, { ...CALIBRACION_INICIAL, pilarProvisorio: 0.4 })

    expect(await provisorioDe(id)).toEqual({ tema: cercano, parecido: 0.8944 })
  })

  it("gives no provisional topic to a claim that enters a topic while the step waits for its row", async () => {
    const e = await escena()
    const otra = await pool.connect()
    try {
      await otra.query("begin")
      await otra.query("update public.afirmaciones set tema_id = $2 where id = $1", [e.media, e.cercano])
      const paso = asignarTemasProvisorios(db, CALIBRACION_INICIAL)
      await esperarBloqueo()
      await otra.query("commit")

      expect(await paso).toEqual({ revisadas: 3, conProvisorio: 2, cambiadas: 1 })
    } finally {
      otra.release()
    }
    expect(await provisorioDe(e.media)).toEqual({ tema: null, parecido: null })
    expect(await provisorioDe(e.igual)).toEqual({ tema: e.cercano, parecido: 1 })
  })
})
