import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { leerPresupuesto } from "@/lib/datos/pantallas"
import { leerVocabulario } from "@/lib/datos/vocabulario"
import { FallaDeConfiguracion } from "@/lib/dominio/falla"
import { armarPedidos } from "@/lib/traduccion/pedidos"
import { aplicarTraduccion, probarTraduccion, revertirTraduccion } from "@/lib/traduccion/tareas"
import {
  archivoDePedido,
  ESTIMADO_POR_PEDIDO_USD,
  leerAfirmacionesAntiguas,
  traducirPedido,
} from "@/lib/traduccion/traducir"
import { pool, sinLimiteFijado } from "./db"
import {
  ahoraDeLaBase,
  contar,
  depsDeTraduccion,
  limpiarTraduccion,
  sembrarAntigua,
  sembrarMaterial,
  simularClaudeDeTraduccion,
} from "./traduccion-comun"

afterAll(() => pool.end())
beforeEach(async () => {
  await limpiarTraduccion()
  await sinLimiteFijado()
})
afterEach(limpiarTraduccion)

describe("leerAfirmacionesAntiguas", () => {
  it("reads only old claims of materials not marked for deletion, per material in chunk order", async () => {
    const m1 = await sembrarMaterial()
    const m2 = await sembrarMaterial()
    const segunda = await sembrarAntigua(m1, { tramo: 2 })
    const primera = await sembrarAntigua(m1, { tramo: 1, gancho: "Nadie te lo dijo." })
    await sembrarAntigua(m1, { antigua: false })
    await sembrarAntigua(m2)
    await pool.query("update public.materiales set borrar_desde = now() where id = $1", [m2.materialId])

    const leidas = await leerAfirmacionesAntiguas(depsDeTraduccion().db)

    expect(leidas.map((a) => a.id)).toEqual([primera, segunda])
    expect(leidas[0]).toEqual({
      id: primera,
      materialId: m1.materialId,
      texto: "Una idea.",
      cita: "Una cita de la fuente.",
      publico: "líderes",
      dolor: "sobrecarga",
      emocion: "alivio",
      gancho: "Nadie te lo dijo.",
    })
  })
})

describe("traducirPedido", () => {
  it("pays once, keeps the answer in the material's folder and reuses it while nothing changed", async () => {
    const m = await sembrarMaterial()
    const conGancho = await sembrarAntigua(m, { tramo: 1, gancho: "Nadie te lo dijo." })
    const sinGancho = await sembrarAntigua(m, { tramo: 2 })
    const claude = simularClaudeDeTraduccion()
    const deps = depsDeTraduccion()
    const vocabulario = await leerVocabulario(deps.db)
    const [pedido] = armarPedidos(await leerAfirmacionesAntiguas(deps.db))
    if (!pedido) throw new Error("sin pedido")

    const primero = await traducirPedido(deps, pedido, vocabulario)
    const segundo = await traducirPedido(deps, pedido, vocabulario)

    expect(claude.pedidos).toEqual([[conGancho, sinGancho]])
    expect(primero.costoUsd).toBeGreaterThan(0)
    expect(segundo.costoUsd).toBe(0)
    expect(segundo.realUsd).toBe(primero.realUsd)
    expect(deps.almacen.obtener(`materiales/${m.materialId}/traduccion/001.json`)).toBeDefined()
    expect(primero.resolucion.traducciones.map((t) => t.afirmacion.id)).toEqual([conGancho, sinGancho])
    expect(primero.resolucion.traducciones[0]?.gancho).toMatchObject({
      fraseExacta: "Nadie te lo dijo.",
      tipo: "verdad_incomoda",
    })
    expect(primero.resolucion.traducciones[1]?.gancho).toBeNull()
    const gastos = await pool.query("select proveedor, paso, estado from public.gastos where clave like $1", [
      `traduccion:${m.materialId}:%`,
    ])
    expect(gastos.rows).toEqual([{ proveedor: "anthropic", paso: "traduccion", estado: "confirmado" }])
  })

  it("pays again when a claim of the request changed", async () => {
    const m = await sembrarMaterial()
    const id = await sembrarAntigua(m)
    const claude = simularClaudeDeTraduccion()
    const deps = depsDeTraduccion()
    const vocabulario = await leerVocabulario(deps.db)
    const pedir = async () => {
      const [pedido] = armarPedidos(await leerAfirmacionesAntiguas(deps.db))
      if (!pedido) throw new Error("sin pedido")
      return traducirPedido(deps, pedido, vocabulario)
    }
    await pedir()
    await pool.query("update public.afirmaciones set texto = 'Otra idea.' where id = $1", [id])
    await pedir()
    expect(claude.pedidos).toHaveLength(2)
  })
})

/** 25 claims in one material (5 with an old hook) and 3 in another (1 with one): requests of 20, 5 and 3. */
async function sembrarDosMateriales(): Promise<void> {
  const m1 = await sembrarMaterial()
  const m2 = await sembrarMaterial()
  for (let i = 0; i < 25; i++) await sembrarAntigua(m1, { tramo: i, gancho: i < 5 ? `Gancho ${i}` : null })
  for (let i = 0; i < 3; i++) await sembrarAntigua(m2, { tramo: i, gancho: i === 0 ? "Gancho m2" : null })
}

describe("probarTraduccion", () => {
  it("translates a sample of ten spread over materials, pays only their requests and writes no mark or hook", async () => {
    await sembrarDosMateriales()
    const claude = simularClaudeDeTraduccion()

    const informe = await probarTraduccion(depsDeTraduccion())

    expect(claude.pedidos.map((p) => p.length).sort((a, b) => a - b)).toEqual([3, 20])
    expect(informe.afirmacionesAntiguas).toBe(28)
    expect(informe.muestra).toHaveLength(10)
    expect(informe.sinTraducir).toEqual([])
    expect(informe.muestraIncompleta).toBeNull()
    expect(new Set(informe.muestra.map((f) => f.materialId)).size).toBe(2)
    expect(informe.muestra.filter((f) => f.antes.gancho !== null).length).toBeGreaterThanOrEqual(4)
    expect(informe.muestra.filter((f) => f.antes.gancho === null).length).toBeGreaterThanOrEqual(4)
    expect(informe.totales.marcasPorTipo).toMatchObject({ emocion: 20, problema: 10 })
    expect(informe.costoUsd).toBeGreaterThan(0)
    expect(informe.estimadoRestoUsd).toBeGreaterThan(0)
    expect(await contar("select count(*)::int as n from public.afirmacion_marcas")).toBe(0)
    expect(await contar("select count(*)::int as n from public.ganchos")).toBe(0)
    expect(await contar("select count(*)::int as n from public.afirmaciones where not etiquetas_antiguas")).toBe(0)
  })

  it("reports the counts when the sample misses four with an old hook", async () => {
    const m = await sembrarMaterial()
    for (let i = 0; i < 3; i++) await sembrarAntigua(m, { tramo: i, gancho: i === 0 ? "Nadie te lo dijo." : null })
    simularClaudeDeTraduccion()

    const informe = await probarTraduccion(depsDeTraduccion())

    expect(informe.muestraIncompleta).toEqual({ conGancho: 1, sinGancho: 2 })
  })
})

describe("aplicarTraduccion", () => {
  it("reuses the requests the test paid, pays the rest and makes every old claim new", async () => {
    await sembrarDosMateriales()
    const claude = simularClaudeDeTraduccion()
    const deps = depsDeTraduccion()
    await probarTraduccion(deps)

    const r = await aplicarTraduccion(deps)

    expect(claude.pedidos).toHaveLength(3)
    expect(claude.pedidos[2]).toHaveLength(5)
    expect(r).toMatchObject({ aplicadas: 28, omitidas: 0, quedanAntiguas: 0 })
    expect(r.costoUsd).toBeGreaterThan(0)
    expect(await contar("select count(*)::int as n from public.afirmaciones where etiquetas_antiguas")).toBe(0)
    expect(await contar("select count(*)::int as n from public.afirmacion_marcas where origen = 'traduccion'")).toBe(84)
    const ganchos = await pool.query<{ frase_exacta: string; origen: string }>(
      "select g.frase_exacta, g.origen from public.ganchos g join public.afirmaciones a on a.id = g.afirmacion_id where g.frase_exacta = a.gancho",
    )
    expect(ganchos.rows).toHaveLength(6)
    expect(await contar("select count(*)::int as n from public.ganchos")).toBe(6)
  })

  it("finds nothing to do on a second run", async () => {
    const m = await sembrarMaterial()
    await sembrarAntigua(m)
    const claude = simularClaudeDeTraduccion()
    const deps = depsDeTraduccion()
    await aplicarTraduccion(deps)

    expect(await aplicarTraduccion(deps)).toEqual({
      aplicadas: 0,
      omitidas: 0,
      quedanAntiguas: 0,
      rechazadas: 0,
      costoUsd: 0,
    })
    expect(claude.pedidos).toHaveLength(1)
  })

  it("leaves a claim Claude skipped old and translates it on the next run", async () => {
    const m = await sembrarMaterial()
    await sembrarAntigua(m, { tramo: 1 })
    const saltada = await sembrarAntigua(m, { tramo: 2 })
    const deps = depsDeTraduccion()
    simularClaudeDeTraduccion({ omitir: [saltada] })

    expect(await aplicarTraduccion(deps)).toMatchObject({ aplicadas: 1, quedanAntiguas: 1 })
    expect(
      await contar("select count(*)::int as n from public.afirmaciones where etiquetas_antiguas and id = $1", [
        saltada,
      ]),
    ).toBe(1)

    const claude = simularClaudeDeTraduccion()
    expect(await aplicarTraduccion(deps)).toMatchObject({ aplicadas: 1, quedanAntiguas: 0 })
    expect(claude.pedidos).toEqual([[saltada]])
  })
})

/** Rewrites the stored answer of a material's first request, as a checkpoint paid under an older list would read. */
async function alterarRespuesta(
  deps: ReturnType<typeof depsDeTraduccion>,
  materialId: string,
  cambiar: (respuestas: { id: string; marcas: { valor: string }[] }[]) => void,
): Promise<void> {
  const archivo = archivoDePedido({ materialId, numero: 1, afirmaciones: [] })
  const guardado = JSON.parse(new TextDecoder().decode(await deps.almacen.bajar(archivo)))
  cambiar(guardado.datos.respuestas)
  await deps.almacen.subir(archivo, new TextEncoder().encode(JSON.stringify(guardado)), "application/json")
}

const escritoDelMaterial = async (materialId: string) => ({
  marcas: await contar(
    "select count(*)::int as n from public.afirmacion_marcas mk join public.afirmaciones a on a.id = mk.afirmacion_id where a.material_id = $1",
    [materialId],
  ),
  ganchos: await contar(
    "select count(*)::int as n from public.ganchos g join public.afirmaciones a on a.id = g.afirmacion_id where a.material_id = $1",
    [materialId],
  ),
  antiguas: await contar(
    "select count(*)::int as n from public.afirmaciones where material_id = $1 and etiquetas_antiguas",
    [materialId],
  ),
})

describe("aplicarTraduccion with Claude's loose answers", () => {
  it("normalizes what Claude got wrong so the base takes every claim", async () => {
    const m = await sembrarMaterial()
    const conGancho = await sembrarAntigua(m, { tramo: 1, gancho: "Nadie te lo dijo." })
    const simple = await sembrarAntigua(m, { tramo: 2 })
    simularClaudeDeTraduccion({
      respuestas: (id) =>
        id === simple
          ? { marcas: [{ marca: "emocion", red: "linkedin", valor: "alivio", certeza: "media" }], gancho_detalle: null }
          : {
              marcas: [
                {
                  marca: "problema",
                  red: "linkedin",
                  valor: "Algo inventado",
                  frase: null,
                  certeza: "baja",
                  porQue: null,
                },
                {
                  marca: "emocion",
                  red: "instagram",
                  valor: "otra",
                  frase: "nostalgia",
                  certeza: "baja",
                  porQue: "  ",
                },
                { marca: "emocion", red: "todas", valor: "alivio", frase: null, certeza: "media", porQue: null },
                { marca: "dato", red: "todas", valor: " ", frase: null, certeza: "alta", porQue: null },
                {
                  marca: "dato",
                  red: "todas",
                  valor: "",
                  frase: "El 70 % trabaja solo",
                  certeza: "alta",
                  porQue: null,
                },
              ],
              gancho_detalle: {
                fraseExacta: "Nadie te lo dijo.",
                fraseSinGancho: "Hay algo que no se dice.",
                tipo: "tipo_inventado",
                certeza: "media",
              },
            },
    })

    const r = await aplicarTraduccion(depsDeTraduccion())

    expect(r).toMatchObject({ aplicadas: 2, omitidas: 0, quedanAntiguas: 0, rechazadas: 0 })
    const marcas = await pool.query<{
      marca: string
      red: string
      valor: string
      frase: string | null
      por_que: string | null
    }>(
      `select marca, red, valor, frase, por_que from public.afirmacion_marcas where afirmacion_id = $1
       order by marca, red, valor`,
      [conGancho],
    )
    expect(marcas.rows).toEqual([
      { marca: "dato", red: "todas", valor: "El 70 % trabaja solo", frase: "El 70 % trabaja solo", por_que: null },
      { marca: "emocion", red: "instagram", valor: "alivio", frase: null, por_que: null },
      { marca: "emocion", red: "instagram", valor: "otra", frase: "nostalgia", por_que: expect.stringMatching(/\S/) },
      { marca: "emocion", red: "linkedin", valor: "alivio", frase: null, por_que: null },
      {
        marca: "problema",
        red: "linkedin",
        valor: "otro",
        frase: "Algo inventado",
        por_que: expect.stringMatching(/\S/),
      },
    ])
    const gancho = await pool.query("select frase_exacta, tipo from public.ganchos where afirmacion_id = $1", [
      conGancho,
    ])
    expect(gancho.rows).toEqual([{ frase_exacta: "Nadie te lo dijo.", tipo: "ninguno" }])
  })
})

// The cap other suites expect, and no limit of her own.
const sinCapNiLimite = () => pool.query("update public.ajustes set tope_mensual_usd = 40, limite_duro_usd = null")

describe("aplicarTraduccion cut in the middle of a material", () => {
  afterEach(sinCapNiLimite)

  it("writes nothing of a material whose second request the limit stops, and pays only that request later", async () => {
    const m = await sembrarMaterial()
    for (let i = 0; i < 25; i++) await sembrarAntigua(m, { tramo: i, gancho: i < 5 ? `Gancho ${i}` : null })
    const claude = simularClaudeDeTraduccion()
    const deps = depsDeTraduccion()
    const { usado } = await leerPresupuesto(deps.db, Date.now())
    // Room for one request's reservation and not for a second one on top of the first's real cost. Cap and limit at
    // the same figure (the limit may not sit under the cap).
    const limite = usado + ESTIMADO_POR_PEDIDO_USD + 0.001
    await pool.query("update public.ajustes set tope_mensual_usd = $1, limite_duro_usd = $1", [limite])

    await expect(aplicarTraduccion(deps)).rejects.toBeInstanceOf(FallaDeConfiguracion)

    expect(claude.pedidos.map((p) => p.length)).toEqual([20])
    expect(await escritoDelMaterial(m.materialId)).toEqual({ marcas: 0, ganchos: 0, antiguas: 25 })

    await sinCapNiLimite()
    const r = await aplicarTraduccion(deps)

    expect(claude.pedidos.map((p) => p.length)).toEqual([20, 5])
    expect(r).toMatchObject({ aplicadas: 25, omitidas: 0, quedanAntiguas: 0, rechazadas: 0 })
    expect(await escritoDelMaterial(m.materialId)).toMatchObject({ marcas: 75, antiguas: 0 })
  })

  it("writes nothing of a material deleted between its requests and goes on with the next one", async () => {
    const borrado = await sembrarMaterial()
    const otro = await sembrarMaterial()
    for (let i = 0; i < 25; i++) await sembrarAntigua(borrado, { tramo: i })
    await sembrarAntigua(otro)
    const claude = simularClaudeDeTraduccion({
      // Only the deleted material's first request holds 20 claims: it is paid, and its second one finds it gone.
      alResponder: async (ids) => {
        if (ids.length === 20) {
          await pool.query("update public.materiales set borrar_desde = now() where id = $1", [borrado.materialId])
        }
      },
    })

    const r = await aplicarTraduccion(depsDeTraduccion())

    expect(claude.pedidos.map((p) => p.length).sort((a, b) => a - b)).toEqual([1, 20])
    expect(r).toMatchObject({ aplicadas: 1, omitidas: 25, quedanAntiguas: 0, rechazadas: 0 })
    expect(await escritoDelMaterial(borrado.materialId)).toEqual({ marcas: 0, ganchos: 0, antiguas: 25 })
    expect(await escritoDelMaterial(otro.materialId)).toMatchObject({ antiguas: 0 })
  })
})

describe("aplicarTraduccion when the base refuses a claim", () => {
  it("counts a claim refused with 22023 as rechazada, logs it and applies the rest", async () => {
    const m = await sembrarMaterial()
    const refusada = await sembrarAntigua(m, { tramo: 1 })
    await sembrarAntigua(m, { tramo: 2 })
    const claude = simularClaudeDeTraduccion()
    const deps = depsDeTraduccion()
    await probarTraduccion(deps)
    await alterarRespuesta(deps, m.materialId, (respuestas) => {
      const marca = respuestas.find((r) => r.id === refusada)?.marcas[0]
      if (!marca) throw new Error("sin marca que alterar")
      marca.valor = "feliz"
    })
    const aviso = vi.spyOn(console, "warn").mockImplementation(() => {})

    const r = await aplicarTraduccion(deps)

    expect(r).toMatchObject({ aplicadas: 1, omitidas: 0, quedanAntiguas: 0, rechazadas: 1 })
    expect(claude.pedidos).toHaveLength(1)
    expect(aviso).toHaveBeenCalledWith(expect.stringMatching(new RegExp(`${refusada}.*22023`)))
    expect(await contar("select count(*)::int as n from public.afirmaciones where etiquetas_antiguas")).toBe(1)
    expect(
      await contar("select count(*)::int as n from public.afirmacion_marcas where afirmacion_id = $1", [refusada]),
    ).toBe(0)
    aviso.mockRestore()
  })

  it("still fails the run on any other error of the base", async () => {
    const m = await sembrarMaterial()
    const conGancho = await sembrarAntigua(m, { gancho: "Nadie te lo dijo." })
    // An old claim that somehow already has a hook row: the second hook breaks the one-hook-per-claim key (23505).
    await pool.query(
      `insert into public.ganchos (afirmacion_id, frase_exacta, frase_sin_gancho, tipo, certeza, version_id, origen)
       select $1, 'Nadie te lo dijo.', 'Hay algo que no se dice.', 'ninguno', 'baja', id, 'coni'
         from public.versiones_de_vocabulario where lista = 'gancho' and estado = 'vigente'`,
      [conGancho],
    )
    simularClaudeDeTraduccion()

    await expect(aplicarTraduccion(depsDeTraduccion())).rejects.toThrow(conGancho)
    expect(await contar("select count(*)::int as n from public.afirmaciones where etiquetas_antiguas")).toBe(1)
  })
})

describe("revertirTraduccion", () => {
  it("undoes what aplicar wrote and leaves the claims old again", async () => {
    const m = await sembrarMaterial()
    await sembrarAntigua(m, { tramo: 1, gancho: "Nadie te lo dijo." })
    await sembrarAntigua(m, { tramo: 2 })
    simularClaudeDeTraduccion()
    const deps = depsDeTraduccion()
    const desde = await ahoraDeLaBase()
    await aplicarTraduccion(deps)

    expect(await revertirTraduccion({ db: deps.db }, { desde })).toEqual({ revertidas: 2, omitidas: 0 })
    expect(await contar("select count(*)::int as n from public.afirmacion_marcas")).toBe(0)
    expect(await contar("select count(*)::int as n from public.ganchos")).toBe(0)
    expect(await contar("select count(*)::int as n from public.afirmaciones where not etiquetas_antiguas")).toBe(0)
  })
})
