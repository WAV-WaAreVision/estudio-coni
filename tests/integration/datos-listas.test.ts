import { randomUUID } from "node:crypto"
import type { SupabaseClient } from "@supabase/supabase-js"
import pg from "pg"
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
import { leerLista, leerNoCalzo, leerResumenDeListas, leerRevisionesDeBorradores } from "@/lib/datos/listas"
import { leerVocabulario } from "@/lib/datos/vocabulario"
import { revisionDe } from "@/lib/dominio/biblioteca/etiquetas-de-afirmacion"
import { type ListaEditable, listaDeClave, RECHAZOS_DE_LISTA, TEXTOS_DE_LISTAS } from "@/lib/dominio/listas"
import { versionDeExtraccion } from "@/lib/proveedores/anthropic/afirmaciones"
import type { Database } from "@/lib/supabase/database.types"
import { asumir, comoConi, pool } from "./db"
import {
  ASIGNAR,
  CONFIRMAR_OTROS,
  DESCARTAR_EN_REVISION,
  GUARDAR,
  PUBLICAR_EN_REVISION,
  restaurarListas,
  VOLVER,
} from "./listas-comun"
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
  it("read each draft's revision in one query, by list key", async () => {
    expect(await leerRevisionesDeBorradores(coni)).toEqual({})
    await cambiarLista({ db: coni }, { clave: "gancho", operacion: { accion: "retira", valor: "mito" } })
    await cambiarLista({ db: coni }, { clave: "dolor-linkedin", operacion: { accion: "retira", valor: "rrhh_tarde" } })
    const revisiones = await leerRevisionesDeBorradores(coni)
    expect(revisiones).toEqual({
      gancho: (await leerLista(coni, lista("gancho"))).borrador?.revision,
      "dolor-linkedin": (await leerLista(coni, lista("dolor-linkedin"))).borrador?.revision,
    })
    expect(Object.values(revisiones).every((r) => r > 0)).toBe(true)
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

  it("refuse a change built on a draft another tab already changed, and take the one built on the current draft", async () => {
    const gancho = { clave: "gancho" as const }
    expect(
      await cambiarLista({ db: coni }, { ...gancho, revision: 0, operacion: { accion: "retira", valor: "mito" } }),
    ).toEqual({ ok: true })
    // This tab still shows the list with no draft (revision 0); the draft now has one.
    expect(
      await cambiarLista({ db: coni }, { ...gancho, revision: 0, operacion: { accion: "retira", valor: "escena" } }),
    ).toEqual({ ok: false, error: RECHAZOS_DE_LISTA.borrador_cambiado })
    const leida = await leerLista(coni, lista("gancho"))
    expect(leida.borrador?.cambios.map((c) => c.valor)).toEqual(["mito"])
    const revision = leida.borrador?.revision ?? 0
    expect(
      await cambiarLista({ db: coni }, { ...gancho, revision, operacion: { accion: "retira", valor: "escena" } }),
    ).toEqual({ ok: true })
    // The discard carries the revision the banner showed: the one before the last save is refused.
    expect(await descartarBorrador({ db: coni }, { ...gancho, revision })).toEqual({
      ok: false,
      error: RECHAZOS_DE_LISTA.borrador_cambiado,
    })
    const actual = (await leerLista(coni, lista("gancho"))).borrador?.revision
    expect(await descartarBorrador({ db: coni }, { ...gancho, revision: actual })).toEqual({ ok: true })
  })

  it("record nothing when an edit leaves the value as it is", async () => {
    const gancho = { clave: "gancho" as const }
    const mito = (await leerLista(coni, lista("gancho"))).vigente.valores.find((v) => v.valor === "mito")
    if (!mito) throw new Error("Falta mito")
    const igual = {
      accion: "edita" as const,
      valor: "mito",
      etiqueta: mito.etiqueta,
      descripcion: mito.descripcion ?? "",
    }
    expect(await cambiarLista({ db: coni }, { ...gancho, revision: 0, operacion: igual })).toEqual({ ok: true })
    expect((await leerLista(coni, lista("gancho"))).borrador).toBeNull()

    await cambiarLista({ db: coni }, { ...gancho, revision: 0, operacion: { accion: "retira", valor: "escena" } })
    const revision = (await leerLista(coni, lista("gancho"))).borrador?.revision ?? 0
    expect(await cambiarLista({ db: coni }, { ...gancho, revision, operacion: igual })).toEqual({ ok: true })
    const despues = (await leerLista(coni, lista("gancho"))).borrador
    expect([despues?.revision, despues?.cambios.map((c) => c.accion)]).toEqual([revision, ["retira"]])
  })

  it("refuse a stale tab's edit and publication after another tab edited the same value again", async () => {
    const gancho = { clave: "gancho" as const }
    const renombra = (etiqueta: string) => ({ accion: "edita" as const, valor: "mito", etiqueta, descripcion: "" })
    await cambiarLista({ db: coni }, { ...gancho, revision: 0, operacion: renombra("Mito uno") })
    const vista = (await leerLista(coni, lista("gancho"))).borrador?.revision ?? 0
    expect(await cambiarLista({ db: coni }, { ...gancho, revision: vista, operacion: renombra("Mito dos") })).toEqual({
      ok: true,
    })
    expect(await cambiarLista({ db: coni }, { ...gancho, revision: vista, operacion: renombra("Mito tres") })).toEqual({
      ok: false,
      error: RECHAZOS_DE_LISTA.borrador_cambiado,
    })
    expect(await publicarLista({ db: coni }, { ...gancho, motivo: "Lo que vi", revision: vista })).toEqual({
      ok: false,
      error: RECHAZOS_DE_LISTA.borrador_cambiado,
    })
    const leida = await leerLista(coni, lista("gancho"))
    expect([leida.anteriores, leida.borrador?.valores.find((v) => v.valor === "mito")?.etiqueta]).toEqual([
      [],
      "Mito dos",
    ])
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

  it("refuse to publish a draft that changed since the banner rendered, and publish the one it showed", async () => {
    const gancho = { clave: "gancho" as const }
    const vigente = (await leerLista(coni, lista("gancho"))).vigente.id
    await cambiarLista({ db: coni }, { ...gancho, revision: 0, operacion: { accion: "retira", valor: "mito" } })
    // Her banner shows this draft; another tab then adds a second change.
    const vista = (await leerLista(coni, lista("gancho"))).borrador?.revision ?? 0
    await cambiarLista({ db: coni }, { ...gancho, revision: vista, operacion: { accion: "retira", valor: "escena" } })
    expect(await publicarLista({ db: coni }, { ...gancho, motivo: "Lo que vi", revision: vista })).toEqual({
      ok: false,
      error: RECHAZOS_DE_LISTA.borrador_cambiado,
    })
    const sinPublicar = await leerLista(coni, lista("gancho"))
    expect(sinPublicar.vigente.id).toBe(vigente)
    expect(sinPublicar.borrador?.cambios.map((c) => c.valor)).toEqual(["mito", "escena"])
    const publicada = await publicarLista(
      { db: coni },
      { ...gancho, motivo: "Lo que vi", revision: sinPublicar.borrador?.revision },
    )
    expect(publicada.ok).toBe(true)
    expect((await leerLista(coni, lista("gancho"))).vigente.id).not.toBe(vigente)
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

/** A transaction as Coni left open, so a test can hold its locks while another one runs. */
async function abierta(): Promise<pg.PoolClient> {
  const c = await pool.connect()
  await c.query("begin")
  await asumir(c, comoConi)
  return c
}

/** The statement's error, or null when it succeeded. */
const errorDe = (consulta: Promise<unknown>): Promise<pg.DatabaseError | null> =>
  consulta.then(
    () => null,
    (error: unknown) => {
      if (error instanceof pg.DatabaseError) return error
      throw error
    },
  )

const espera = () => new Promise((listo) => setTimeout(listo, 300))

describe("two of her actions at once", () => {
  it("refuses an edit built on a draft another save changed meanwhile, in her words", async () => {
    let otra = false
    // The other save lands between this action's read of the draft and its write.
    const carrera = new Proxy(coni, {
      get(destino, propiedad, receptor) {
        const valor: unknown = Reflect.get(destino, propiedad, receptor)
        if (propiedad !== "rpc" || typeof valor !== "function") return valor
        return async (...args: unknown[]) => {
          if (args[0] === "guardar_borrador_de_lista" && !otra) {
            otra = true
            await cambiarLista({ db: coni }, { clave: "gancho", operacion: { accion: "retira", valor: "mito" } })
          }
          return Reflect.apply(valor, destino, args)
        }
      },
    })
    expect(
      await cambiarLista({ db: carrera }, { clave: "gancho", operacion: { accion: "retira", valor: "escena" } }),
    ).toEqual({ ok: false, error: RECHAZOS_DE_LISTA.borrador_cambiado })
    expect((await leerLista(coni, lista("gancho"))).borrador?.cambios).toEqual([
      { accion: "retira", valor: "mito", destino: null },
    ])
  })

  it("refuses to publish when another save changes the draft after the action read it", async () => {
    await cambiarLista({ db: coni }, { clave: "gancho", revision: 0, operacion: { accion: "retira", valor: "mito" } })
    const { vigente: actual, borrador } = await leerLista(coni, lista("gancho"))
    const vigente = actual.id
    let otra = false
    // The other save lands between everything the action reads and the publication itself.
    const carrera = new Proxy(coni, {
      get(destino, propiedad, receptor) {
        const valor: unknown = Reflect.get(destino, propiedad, receptor)
        if (propiedad !== "rpc" || typeof valor !== "function") return valor
        return async (...args: unknown[]) => {
          if (args[0] === "publicar_lista" && !otra) {
            otra = true
            await cambiarLista({ db: coni }, { clave: "gancho", operacion: { accion: "retira", valor: "escena" } })
          }
          return Reflect.apply(valor, destino, args)
        }
      },
    })
    expect(
      await publicarLista({ db: carrera }, { clave: "gancho", motivo: "Lo que vi", revision: borrador?.revision }),
    ).toEqual({
      ok: false,
      error: RECHAZOS_DE_LISTA.borrador_cambiado,
    })
    const leida = await leerLista(coni, lista("gancho"))
    expect(leida.vigente.id).toBe(vigente)
    expect(leida.borrador?.cambios.map((c) => c.valor)).toEqual(["mito", "escena"])
  })

  it("makes a publication wait for a save in progress and then refuses the draft it did not see", async () => {
    await cambiarLista({ db: coni }, { clave: "gancho", revision: 0, operacion: { accion: "retira", valor: "mito" } })
    const { borrador } = await leerLista(coni, lista("gancho"))
    if (!borrador) throw new Error("Falta el borrador")
    const uno = await abierta()
    const dos = await abierta()
    try {
      await uno.query(GUARDAR, [
        "gancho",
        "todas",
        JSON.stringify(borrador.valores.map((v) => (v.valor === "escena" ? { ...v, retirado: true } : v))),
        JSON.stringify([...borrador.cambios, { accion: "retira", valor: "escena", destino: null }]),
        "",
        borrador.revision,
      ])
      const publicar = errorDe(dos.query(PUBLICAR_EN_REVISION, ["gancho", "todas", "Lo que vi", borrador.revision]))
      await espera()
      await uno.query("commit")
      expect((await publicar)?.message).toBe("borrador_cambiado")
    } finally {
      await uno.query("rollback")
      await dos.query("rollback")
      uno.release()
      dos.release()
    }
  })

  it("makes a save wait for a discard in progress and refuses it, so the discarded changes never come back", async () => {
    await cambiarLista({ db: coni }, { clave: "gancho", revision: 0, operacion: { accion: "retira", valor: "mito" } })
    const { borrador } = await leerLista(coni, lista("gancho"))
    if (!borrador) throw new Error("Falta el borrador")
    const uno = await abierta()
    const dos = await abierta()
    try {
      await uno.query(DESCARTAR_EN_REVISION, ["gancho", "todas", borrador.revision])
      const guardar = errorDe(
        dos.query(GUARDAR, [
          "gancho",
          "todas",
          JSON.stringify(borrador.valores.map((v) => (v.valor === "escena" ? { ...v, retirado: true } : v))),
          JSON.stringify([...borrador.cambios, { accion: "retira", valor: "escena", destino: null }]),
          "",
          borrador.revision,
        ]),
      )
      await espera()
      await uno.query("commit")
      expect((await guardar)?.message).toBe("borrador_cambiado")
    } finally {
      await uno.query("rollback")
      await dos.query("rollback")
      uno.release()
      dos.release()
    }
    expect((await leerLista(coni, lista("gancho"))).borrador).toBeNull()
  })

  it("makes a discard wait for a save in progress and then refuses the draft it did not see", async () => {
    await cambiarLista({ db: coni }, { clave: "gancho", revision: 0, operacion: { accion: "retira", valor: "mito" } })
    const { borrador } = await leerLista(coni, lista("gancho"))
    if (!borrador) throw new Error("Falta el borrador")
    const uno = await abierta()
    const dos = await abierta()
    try {
      await uno.query(GUARDAR, [
        "gancho",
        "todas",
        JSON.stringify(borrador.valores.map((v) => (v.valor === "escena" ? { ...v, retirado: true } : v))),
        JSON.stringify([...borrador.cambios, { accion: "retira", valor: "escena", destino: null }]),
        "",
        borrador.revision,
      ])
      const descartar = errorDe(dos.query(DESCARTAR_EN_REVISION, ["gancho", "todas", borrador.revision]))
      await espera()
      await uno.query("commit")
      expect((await descartar)?.message).toBe("borrador_cambiado")
    } finally {
      await uno.query("rollback")
      await dos.query("rollback")
      uno.release()
      dos.release()
    }
    expect((await leerLista(coni, lista("gancho"))).borrador?.cambios.map((c) => c.valor)).toEqual(["mito", "escena"])
  })

  it("refuses to confirm as Otro a mark a concurrent assignment moved", async () => {
    const a = await idea(`Carrera ${SUFIJO}`)
    const m = await marca(a, "problema", "instagram", "otro", "maternidad")
    const uno = await abierta()
    const dos = await abierta()
    try {
      await uno.query(ASIGNAR, [[m], "techo_profesional"])
      const confirmar = errorDe(dos.query(CONFIRMAR_OTROS, [[m]]))
      await espera()
      await uno.query("commit")
      expect((await confirmar)?.message).toBe("no_es_otro")
    } finally {
      await uno.query("rollback")
      await dos.query("rollback")
      uno.release()
      dos.release()
    }
    expect(await valorDe(m)).toEqual({ valor: "techo_profesional", origen: "coni" })
  })

  it("refuses the second of two concurrent returns to an older version", async () => {
    await cambiarLista({ db: coni }, { clave: "gancho", operacion: { accion: "retira", valor: "mito" } })
    await publicarLista({ db: coni }, { clave: "gancho", motivo: "Primera" })
    await cambiarLista({ db: coni }, { clave: "gancho", operacion: { accion: "retira", valor: "escena" } })
    await publicarLista({ db: coni }, { clave: "gancho", motivo: "Segunda" })
    const [primera, inicial] = (await leerLista(coni, lista("gancho"))).anteriores
    if (!primera || !inicial) throw new Error("Faltan las versiones anteriores")
    const uno = await abierta()
    const dos = await abierta()
    try {
      await uno.query(VOLVER, [inicial.id])
      const volver = errorDe(dos.query(VOLVER, [primera.id]))
      await espera()
      await uno.query("commit")
      expect((await volver)?.message).toBe("sin_lista_vigente")
    } finally {
      await uno.query("rollback")
      await dos.query("rollback")
      uno.release()
      dos.release()
    }
    expect((await leerLista(coni, lista("gancho"))).vigente.id).toBe(inicial.id)
  })
})
