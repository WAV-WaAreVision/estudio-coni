import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest"
import { leerVocabulario } from "@/lib/datos/vocabulario"
import { armarPedidos } from "@/lib/traduccion/pedidos"
import { leerAfirmacionesAntiguas, traducirPedido } from "@/lib/traduccion/traducir"
import { pool, sinLimiteFijado } from "./db"
import {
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
