import type { SupabaseClient } from "@supabase/supabase-js"
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { agregarAColeccion, borrarColeccion, quitarDeColeccion, renombrarColeccion } from "@/lib/acciones/colecciones"
import { ERROR_GENERICO } from "@/lib/acciones/resultado"
import { LARGO_MAXIMO_DEL_NOMBRE, TEXTOS_DE_COLECCIONES as T } from "@/lib/dominio/colecciones"
import type { Database } from "@/lib/supabase/database.types"
import { pool } from "./db"
import { afirmacion, reiniciarHuellas, tema, vec } from "./huellas-comun"
import { clienteDeConi, clienteDelMantenedor } from "./sesion-coni"

let coni: SupabaseClient<Database>
let wav: SupabaseClient<Database>
/** Coni's client whose next request to `ruta` with `metodo` answers a server error, to reach the unhappy branches. */
let averiado: SupabaseClient<Database>
type ErrorDePostgrest = { code: string; message: string; details: string | null; hint: string | null }
const CAIDA: ErrorDePostgrest = { code: "XX000", message: "caída simulada", details: null, hint: null }
let falla: { metodo: string; ruta: string; error?: ErrorDePostgrest } | null = null
const conFallas: typeof fetch = async (entrada, init) => {
  const metodo = init?.method ?? "GET"
  if (falla && metodo === falla.metodo && String(entrada).includes(falla.ruta)) {
    const error = falla.error ?? CAIDA
    falla = null
    return new Response(JSON.stringify(error), {
      status: error.code === "XX000" ? 500 : 400,
      headers: { "content-type": "application/json" },
    })
  }
  return fetch(entrada, init)
}
const SOLO_CONI = "Esta app es solo para Coni."

async function limpiar(): Promise<void> {
  await pool.query("delete from public.colecciones")
  await pool.query("delete from public.busquedas")
  await reiniciarHuellas()
}

async function coleccion(nombre: string): Promise<string> {
  const { rows } = await pool.query<{ id: string }>(
    "insert into public.colecciones (nombre) values ($1) returning id",
    [nombre],
  )
  return rows[0]?.id ?? ""
}

const guardadas = async (afirmacionId: string) =>
  (
    await pool.query<{ nombre: string; tema_puente_id: string | null }>(
      `select c.nombre, g.tema_puente_id from public.coleccion_afirmaciones g
         join public.colecciones c on c.id = g.coleccion_id where g.afirmacion_id = $1`,
      [afirmacionId],
    )
  ).rows

const eventos = async () =>
  (await pool.query<{ tipo: string }>("select tipo from public.busqueda_eventos order by creado_en")).rows.map(
    (f) => f.tipo,
  )

async function busquedaCon(afirmacionId: string): Promise<string> {
  const { rows } = await pool.query<{ id: string }>(
    `insert into public.busquedas (frase, filtros, ver_ocultas, modo, motivo_modo, con_reranker, costo_usd)
     values ('soledad', '{}', false, 'completo', null, true, 0.0002) returning id`,
  )
  const id = rows[0]?.id ?? ""
  await pool.query(
    `insert into public.busqueda_resultados
       (busqueda_id, afirmacion_id, puesto, puesto_sin_reranker, via, similitud, puntaje_reranker, bajo_umbral)
     values ($1, $2, 1, 2, 'ambas', 0.8, 0.9, false)`,
    [id, afirmacionId],
  )
  return id
}

beforeAll(async () => {
  coni = await clienteDeConi()
  wav = await clienteDelMantenedor()
  averiado = await clienteDeConi({ fetch: conFallas })
})
beforeEach(limpiar)
afterEach(() => {
  vi.restoreAllMocks()
  falla = null
})
afterAll(async () => {
  await limpiar()
  await pool.end()
})

describe("agregarAColeccion", () => {
  it("saves into an existing collection with the bridge topic and records «guardado» for the search", async () => {
    const idea = await afirmacion(null)
    const puente = await tema("Puente", vec({ 5: 1 }))
    const id = await coleccion("Para el lunes")
    const busquedaId = await busquedaCon(idea)
    expect(
      await agregarAColeccion({ db: coni }, { coleccionId: id, afirmacionId: idea, temaPuenteId: puente, busquedaId }),
    ).toEqual({ ok: true, coleccion: { id, nombre: "Para el lunes" }, yaEstaba: false })
    expect(await guardadas(idea)).toEqual([{ nombre: "Para el lunes", tema_puente_id: puente }])
    expect(await eventos()).toEqual(["guardado"])
  })

  it("creates a collection with a new name and saves into it", async () => {
    const idea = await afirmacion(null)
    const r = await agregarAColeccion({ db: coni }, { nombreNuevo: "Para el lunes", afirmacionId: idea })
    expect(r).toMatchObject({ ok: true, coleccion: { nombre: "Para el lunes" }, yaEstaba: false })
    expect(await guardadas(idea)).toEqual([{ nombre: "Para el lunes", tema_puente_id: null }])
  })

  it("says it was already there, records nothing, and keeps one row", async () => {
    const idea = await afirmacion(null)
    const id = await coleccion("Una")
    const busquedaId = await busquedaCon(idea)
    await agregarAColeccion({ db: coni }, { coleccionId: id, afirmacionId: idea })
    expect(await agregarAColeccion({ db: coni }, { coleccionId: id, afirmacionId: idea, busquedaId })).toEqual({
      ok: true,
      coleccion: { id, nombre: "Una" },
      yaEstaba: true,
    })
    expect(await guardadas(idea)).toHaveLength(1)
    expect(await eventos()).toEqual([])
  })

  it("refuses an idea whose author is still to confirm, and leaves no empty new collection behind", async () => {
    const idea = await afirmacion(null)
    await pool.query("update public.afirmaciones set autor_id = null where id = $1", [idea])
    expect(await agregarAColeccion({ db: coni }, { nombreNuevo: "Nueva", afirmacionId: idea })).toEqual({
      ok: false,
      error: T.autorPorConfirmar,
    })
    expect((await pool.query("select 1 from public.colecciones")).rowCount).toBe(0)
  })

  it("refuses a new name she already uses, whatever its case and spaces", async () => {
    const idea = await afirmacion(null)
    await coleccion("Para el lunes")
    expect(await agregarAColeccion({ db: coni }, { nombreNuevo: "para el LUNES", afirmacionId: idea })).toEqual({
      ok: false,
      error: T.nombreRepetido,
    })
  })

  it("keeps the save when the search event cannot be recorded, and logs the ids only", async () => {
    const idea = await afirmacion(null)
    const otra = await afirmacion(null)
    const id = await coleccion("Una")
    const busquedaId = await busquedaCon(otra)
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined)
    expect(await agregarAColeccion({ db: coni }, { coleccionId: id, afirmacionId: idea, busquedaId })).toMatchObject({
      ok: true,
      yaEstaba: false,
    })
    expect(await guardadas(idea)).toHaveLength(1)
    expect(log).toHaveBeenCalledWith("No pude anotar que guardaste un resultado", {
      busquedaId,
      afirmacionId: idea,
      codigo: "23503",
    })
    expect(JSON.stringify(log.mock.calls)).not.toContain("soledad")
  })

  it("answers «No se pudo guardar» for a collection that no longer exists, and logs it", async () => {
    const idea = await afirmacion(null)
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined)
    expect(
      await agregarAColeccion(
        { db: coni },
        { coleccionId: "00000000-0000-4000-8000-000000000000", afirmacionId: idea },
      ),
    ).toEqual({ ok: false, error: T.noSePudoGuardar })
    expect(log).toHaveBeenCalled()
  })

  it("is only for Coni", async () => {
    const idea = await afirmacion(null)
    expect(await agregarAColeccion({ db: wav }, { nombreNuevo: "X", afirmacionId: idea })).toEqual({
      ok: false,
      error: SOLO_CONI,
    })
  })
})

describe("quitar, renombrar and borrar", () => {
  it("take an idea out, rename with the same uniqueness rule, and delete; a missing collection is fine", async () => {
    const idea = await afirmacion(null)
    const id = await coleccion("Una")
    await coleccion("Otra")
    await agregarAColeccion({ db: coni }, { coleccionId: id, afirmacionId: idea })

    expect(await quitarDeColeccion({ db: coni }, { coleccionId: id, afirmacionId: idea })).toEqual({ ok: true })
    expect(await guardadas(idea)).toEqual([])

    expect(await renombrarColeccion({ db: coni }, { coleccionId: id, nombre: " otra " })).toEqual({
      ok: false,
      error: T.nombreRepetido,
    })
    expect(await renombrarColeccion({ db: coni }, { coleccionId: id, nombre: "Para el lunes" })).toEqual({ ok: true })

    expect(await borrarColeccion({ db: coni }, { coleccionId: id })).toEqual({ ok: true })
    expect(await borrarColeccion({ db: coni }, { coleccionId: id })).toEqual({ ok: true })
    expect((await pool.query("select nombre from public.colecciones")).rows).toEqual([{ nombre: "Otra" }])
    expect(await borrarColeccion({ db: wav }, { coleccionId: id })).toEqual({ ok: false, error: SOLO_CONI })
  })
})

describe("the name she typed", () => {
  it("is stored as the app reads it: tabs, newlines and no-break spaces around it do not make a new name", async () => {
    const idea = await afirmacion(null)
    expect(await agregarAColeccion({ db: coni }, { nombreNuevo: "\tFoo\n", afirmacionId: idea })).toMatchObject({
      ok: true,
      coleccion: { nombre: "Foo" },
    })
    expect(await agregarAColeccion({ db: coni }, { nombreNuevo: "Foo", afirmacionId: idea })).toEqual({
      ok: false,
      error: T.nombreRepetido,
    })
    const id = await coleccion("Otra")
    expect(await renombrarColeccion({ db: coni }, { coleccionId: id, nombre: "\u00a0foo\t" })).toEqual({
      ok: false,
      error: T.nombreRepetido,
    })
    expect(await renombrarColeccion({ db: coni }, { coleccionId: id, nombre: "\nBar\u00a0" })).toEqual({ ok: true })
    expect((await pool.query("select nombre from public.colecciones order by nombre")).rows).toEqual([
      { nombre: "Bar" },
      { nombre: "Foo" },
    ])
  })

  it("counts characters, not code units: 120 emoji save and 121 are refused before anything is written", async () => {
    const idea = await afirmacion(null)
    const largo = "🌱".repeat(LARGO_MAXIMO_DEL_NOMBRE)
    expect(await agregarAColeccion({ db: coni }, { nombreNuevo: largo, afirmacionId: idea })).toMatchObject({
      ok: true,
      coleccion: { nombre: largo },
    })
    const id = await coleccion("ñ".repeat(LARGO_MAXIMO_DEL_NOMBRE))
    expect(
      await renombrarColeccion({ db: coni }, { coleccionId: id, nombre: "ñ".repeat(LARGO_MAXIMO_DEL_NOMBRE) }),
    ).toEqual({ ok: true })

    vi.spyOn(console, "error").mockImplementation(() => undefined)
    const escrituras = vi.spyOn(coni, "from")
    const demasiado = `${largo}🌱`
    expect(await agregarAColeccion({ db: coni }, { nombreNuevo: demasiado, afirmacionId: idea })).toEqual({
      ok: false,
      error: ERROR_GENERICO,
    })
    expect(await renombrarColeccion({ db: coni }, { coleccionId: id, nombre: demasiado })).toEqual({
      ok: false,
      error: ERROR_GENERICO,
    })
    expect(escrituras).not.toHaveBeenCalled()
    expect((await pool.query("select count(*)::int as n from public.colecciones")).rows).toEqual([{ n: 2 }])
  })
})

describe("the «guardado» event", () => {
  it("is not recorded for a save that does not come from a search", async () => {
    const idea = await afirmacion(null)
    const id = await coleccion("Una")
    await busquedaCon(idea)
    expect(
      await agregarAColeccion({ db: coni }, { coleccionId: id, afirmacionId: idea, busquedaId: null }),
    ).toMatchObject({
      ok: true,
      yaEstaba: false,
    })
    expect(await eventos()).toEqual([])
  })
})

describe("a save that goes wrong", () => {
  it("still saves the idea when its bridge topic is gone, without the bridge", async () => {
    const idea = await afirmacion(null)
    const id = await coleccion("Una")
    expect(
      await agregarAColeccion(
        { db: coni },
        { coleccionId: id, afirmacionId: idea, temaPuenteId: "00000000-0000-4000-8000-0000000000aa" },
      ),
    ).toEqual({ ok: true, coleccion: { id, nombre: "Una" }, yaEstaba: false })
    expect(await guardadas(idea)).toEqual([{ nombre: "Una", tema_puente_id: null }])
  })

  it("takes the new collection back when the idea cannot go in", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined)
    expect(
      await agregarAColeccion(
        { db: coni },
        { nombreNuevo: "Nueva", afirmacionId: "00000000-0000-4000-8000-0000000000bb" },
      ),
    ).toEqual({ ok: false, error: T.noSePudoGuardar })
    expect((await pool.query("select 1 from public.colecciones")).rowCount).toBe(0)
    expect(log).toHaveBeenCalledWith(
      "No pude guardar la idea en la colección",
      expect.objectContaining({ codigo: "23503" }),
    )
  })

  it("logs the id and code when even taking the new collection back fails, and answers «No se pudo guardar»", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined)
    falla = { metodo: "DELETE", ruta: "/rest/v1/colecciones" }
    expect(
      await agregarAColeccion(
        { db: averiado },
        { nombreNuevo: "Nueva", afirmacionId: "00000000-0000-4000-8000-0000000000bb" },
      ),
    ).toEqual({ ok: false, error: T.noSePudoGuardar })
    const { rows } = await pool.query<{ id: string }>("select id from public.colecciones")
    expect(log).toHaveBeenCalledWith("No pude deshacer la colección nueva", {
      coleccionId: rows[0]?.id,
      codigo: "XX000",
    })
  })

  it("answers «No se pudo guardar» when the new collection cannot be created, logging the code only", async () => {
    const idea = await afirmacion(null)
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined)
    falla = { metodo: "POST", ruta: "/rest/v1/colecciones" }
    expect(await agregarAColeccion({ db: averiado }, { nombreNuevo: "Nueva", afirmacionId: idea })).toEqual({
      ok: false,
      error: T.noSePudoGuardar,
    })
    expect(log).toHaveBeenCalledWith("No pude crear la colección", { codigo: "XX000" })
    expect(JSON.stringify(log.mock.calls)).not.toContain("Nueva")
  })

  it("answers «No se pudo guardar» when the collection cannot be read, logging its id and the code", async () => {
    const idea = await afirmacion(null)
    const id = await coleccion("Una")
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined)
    falla = { metodo: "GET", ruta: "/rest/v1/colecciones" }
    expect(await agregarAColeccion({ db: averiado }, { coleccionId: id, afirmacionId: idea })).toEqual({
      ok: false,
      error: T.noSePudoGuardar,
    })
    expect(log).toHaveBeenCalledWith("No pude leer la colección donde guardar", { coleccionId: id, codigo: "XX000" })
  })
})

describe("a write that fails with the row in the error", () => {
  const NOMBRE = "Secreto del lunes"
  /** What Postgres answers when a check fails: the message and details quote the row, her name included. */
  const conLaFila: ErrorDePostgrest = {
    code: "23514",
    message: `new row for relation "colecciones" violates check constraint, failing row contains (${NOMBRE})`,
    details: `Failing row contains (00000000-0000-4000-8000-0000000000cc, ${NOMBRE}, 2026-12-22).`,
    hint: null,
  }

  /** Everything a log line carries, errors unfolded with their message, stack and causes. */
  function textoDelLog(llamadas: unknown[][]): string {
    const desplegar = (valor: unknown): unknown =>
      valor instanceof Error
        ? { ...valor, message: valor.message, stack: valor.stack, cause: desplegar(valor.cause) }
        : valor
    return JSON.stringify(llamadas.map((args) => args.map(desplegar)))
  }

  it.each([
    ["renombrarColeccion", "PATCH", "/rest/v1/colecciones"],
    ["quitarDeColeccion", "DELETE", "/rest/v1/coleccion_afirmaciones"],
    ["borrarColeccion", "DELETE", "/rest/v1/colecciones"],
  ] as const)("%s logs the collection id and the code, never the name", async (accion, metodo, ruta) => {
    const idea = await afirmacion(null)
    const id = await coleccion(NOMBRE)
    await agregarAColeccion({ db: coni }, { coleccionId: id, afirmacionId: idea })
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined)
    falla = { metodo, ruta, error: conLaFila }
    const resultado =
      accion === "renombrarColeccion"
        ? await renombrarColeccion({ db: averiado }, { coleccionId: id, nombre: NOMBRE })
        : accion === "quitarDeColeccion"
          ? await quitarDeColeccion({ db: averiado }, { coleccionId: id, afirmacionId: idea })
          : await borrarColeccion({ db: averiado }, { coleccionId: id })
    expect(resultado).toEqual({ ok: false, error: ERROR_GENERICO })
    expect(log).toHaveBeenCalledWith(expect.any(String), { coleccionId: id, codigo: "23514" })
    expect(textoDelLog(log.mock.calls)).not.toContain(NOMBRE)
  })
})
