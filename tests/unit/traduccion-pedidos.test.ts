// @vitest-environment node
import { describe, expect, it } from "vitest"
import type { MarcaNormalizada } from "@/lib/dominio/vocabulario"
import type { GanchoExtraido, RespuestaDeTraduccion } from "@/lib/proveedores/anthropic"
import {
  AFIRMACIONES_POR_PEDIDO,
  type AfirmacionAntigua,
  armarPedidos,
  elegirMuestra,
  MINIMO_POR_CLASE,
  muestraIncompleta,
  pedidosDeLaMuestra,
  pedidosPorMaterial,
  resolverRespuestas,
  TAMANO_DE_MUESTRA,
  tieneGanchoAntiguo,
} from "@/lib/traduccion/pedidos"

const antigua = (n: number, materialId: string, extra: Partial<AfirmacionAntigua> = {}): AfirmacionAntigua => ({
  id: `${materialId}-${n}`,
  materialId,
  texto: `Idea ${n}`,
  cita: `Cita ${n}`,
  publico: "líderes",
  dolor: "sobrecarga",
  emocion: "alivio",
  gancho: null,
  ...extra,
})

const MARCA: MarcaNormalizada = {
  marca: "emocion",
  red: "linkedin",
  valor: "alivio",
  frase: null,
  certeza: "media",
  porQue: null,
  versionId: 7,
}

const PROPUESTO: GanchoExtraido = {
  fraseExacta: '"nadie te lo dijo"',
  fraseSinGancho: "Hay algo que no se dice.",
  tipo: "verdad_incomoda",
  certeza: "media",
  versionId: 8,
}

const respuesta = (id: string, ganchoDetalle: GanchoExtraido | null = null): RespuestaDeTraduccion => ({
  id,
  marcas: [MARCA],
  ganchoDetalle,
})

const serie = (materialId: string, cuantas: number) =>
  Array.from({ length: cuantas }, (_, i) => antigua(i + 1, materialId))

describe("armarPedidos", () => {
  it("groups per material in reading order, at most 20 claims each, numbered from 1, with the old free text", () => {
    const pedidos = armarPedidos([...serie("m1", 45), ...serie("m2", 3)])
    expect(AFIRMACIONES_POR_PEDIDO).toBe(20)
    expect(pedidos.map((p) => [p.materialId, p.numero, p.afirmaciones.length])).toEqual([
      ["m1", 1, 20],
      ["m1", 2, 20],
      ["m1", 3, 5],
      ["m2", 1, 3],
    ])
    expect(pedidos[1]?.afirmaciones[0]).toEqual(antigua(21, "m1"))
  })

  it("gives no request when there is no old claim", () => {
    expect(armarPedidos([])).toEqual([])
  })
})

describe("pedidosPorMaterial", () => {
  it("keeps every material's requests together, in order", () => {
    const grupos = pedidosPorMaterial(armarPedidos([...serie("m1", 25), ...serie("m2", 3)]))
    expect(grupos.map((g) => g.map((p) => `${p.materialId}#${p.numero}`))).toEqual([["m1#1", "m1#2"], ["m2#1"]])
  })
})

describe("tieneGanchoAntiguo", () => {
  it("counts only a non blank old hook", () => {
    expect(tieneGanchoAntiguo(antigua(1, "m", { gancho: "Nadie te lo dijo." }))).toBe(true)
    expect(tieneGanchoAntiguo(antigua(1, "m", { gancho: "   " }))).toBe(false)
    expect(tieneGanchoAntiguo(antigua(1, "m"))).toBe(false)
  })
})

describe("resolverRespuestas", () => {
  const conGancho = antigua(1, "m", { gancho: "Nadie te lo dijo." })
  const sinGancho = antigua(2, "m", { cita: "Dicen que «nadie te lo dijo» y es cierto." })
  const otra = antigua(3, "m")
  const pedido = { materialId: "m", numero: 1, afirmaciones: [conGancho, sinGancho, otra] }

  it("keeps the old hook as the exact phrase, whatever Claude proposed", () => {
    const r = resolverRespuestas(pedido, [
      respuesta(conGancho.id, PROPUESTO),
      respuesta(sinGancho.id),
      respuesta(otra.id),
    ])
    expect(r.traducciones[0]).toEqual({
      afirmacion: conGancho,
      marcas: [MARCA],
      gancho: { ...PROPUESTO, fraseExacta: "Nadie te lo dijo." },
    })
  })

  it("writes no hook for an old hook Claude left without a type", () => {
    const r = resolverRespuestas(pedido, [respuesta(conGancho.id), respuesta(sinGancho.id), respuesta(otra.id)])
    expect(r.traducciones[0]?.gancho).toBeNull()
  })

  it("keeps a proposed hook only when it is in the quote, with the quote's own wording", () => {
    const r = resolverRespuestas(pedido, [
      respuesta(conGancho.id),
      respuesta(sinGancho.id, PROPUESTO),
      respuesta(otra.id, { ...PROPUESTO, fraseExacta: "no está en la cita" }),
    ])
    expect(r.traducciones[1]?.gancho).toEqual({ ...PROPUESTO, fraseExacta: "«nadie te lo dijo»" })
    expect(r.traducciones[2]?.gancho).toBeNull()
  })

  it("leaves old a claim Claude skipped or answered twice, and ignores an id it was not asked", () => {
    const r = resolverRespuestas(pedido, [
      respuesta(conGancho.id),
      respuesta(conGancho.id),
      respuesta(otra.id),
      respuesta("no-pedida"),
    ])
    expect(r.traducciones.map((t) => t.afirmacion.id)).toEqual([otra.id])
    expect(r.repetidas).toEqual([conGancho.id])
    expect(r.faltantes).toEqual([sinGancho.id])
  })

  it("drops and counts a dato or caso mark with neither a value nor a phrase, and keeps one with only the phrase", () => {
    const vacia: MarcaNormalizada = { ...MARCA, marca: "caso", red: "todas", valor: " ", frase: "  ", versionId: null }
    const soloFrase: MarcaNormalizada = { ...vacia, frase: "Una líder que dejó de delegar" }
    const r = resolverRespuestas(pedido, [
      { ...respuesta(conGancho.id), marcas: [MARCA, vacia] },
      { ...respuesta(sinGancho.id), marcas: [soloFrase, { ...vacia, marca: "dato" }] },
      respuesta(otra.id),
    ])
    expect(r.traducciones.map((t) => t.marcas)).toEqual([[MARCA], [soloFrase], [MARCA]])
    expect(r.marcasVacias).toBe(2)
  })

  it("writes no hook whose neutral phrase is blank", () => {
    const r = resolverRespuestas(pedido, [
      respuesta(conGancho.id, { ...PROPUESTO, fraseSinGancho: "   " }),
      respuesta(sinGancho.id),
      respuesta(otra.id),
    ])
    expect(r.traducciones[0]?.gancho).toBeNull()
  })
})

/** `conGancho` claims with an old hook first, then `sinGancho` without, numbered from 1. */
const material = (m: string, conGancho: number, sinGancho: number) => [
  ...Array.from({ length: conGancho }, (_, i) => antigua(i + 1, m, { gancho: `Gancho ${i + 1}` })),
  ...Array.from({ length: sinGancho }, (_, i) => antigua(conGancho + i + 1, m)),
]

const conGanchoEn = (muestra: readonly AfirmacionAntigua[]) => muestra.filter(tieneGanchoAntiguo).length

describe("elegirMuestra", () => {
  it("takes ten claims spread over the materials, at least four with an old hook and four without", () => {
    const muestra = elegirMuestra(
      armarPedidos([...material("m1", 2, 4), ...material("m2", 2, 4), ...material("m3", 2, 4)]),
    )
    expect(TAMANO_DE_MUESTRA).toBe(10)
    expect(MINIMO_POR_CLASE).toBe(4)
    expect(muestra).toHaveLength(10)
    expect(new Set(muestra.map((a) => a.id)).size).toBe(10)
    expect(conGanchoEn(muestra)).toBeGreaterThanOrEqual(4)
    expect(muestra.length - conGanchoEn(muestra)).toBeGreaterThanOrEqual(4)
    expect(new Set(muestra.map((a) => a.materialId))).toEqual(new Set(["m1", "m2", "m3"]))
  })

  it("still reaches four with an old hook when only one material has them", () => {
    const muestra = elegirMuestra(
      armarPedidos([...material("m1", 5, 1), ...material("m2", 0, 6), ...material("m3", 0, 6)]),
    )
    expect(muestra).toHaveLength(10)
    expect(conGanchoEn(muestra)).toBeGreaterThanOrEqual(4)
  })

  it("draws only from each material's first request when those hold ten claims", () => {
    const pedidos = armarPedidos([...material("m1", 5, 20), ...material("m2", 1, 3)])
    const muestra = elegirMuestra(pedidos)
    const segundo = new Set(pedidos.find((p) => p.materialId === "m1" && p.numero === 2)?.afirmaciones.map((a) => a.id))
    expect(muestra).toHaveLength(10)
    expect(muestra.some((a) => segundo.has(a.id))).toBe(false)
    expect(pedidosDeLaMuestra(pedidos, muestra).map((p) => `${p.materialId}#${p.numero}`)).toEqual(["m1#1", "m2#1"])
  })

  it("draws from every request when the first ones hold fewer than ten claims", () => {
    const pedidos = [
      { materialId: "m1", numero: 1, afirmaciones: material("m1", 2, 2) },
      { materialId: "m1", numero: 2, afirmaciones: material("m1b", 2, 4) },
    ]
    expect(elegirMuestra(pedidos)).toHaveLength(10)
  })

  it("takes every claim when there are fewer than ten", () => {
    expect(elegirMuestra(armarPedidos(material("m1", 1, 2)))).toHaveLength(3)
  })
})

describe("muestraIncompleta", () => {
  it("says nothing when the sample has four with an old hook and four without", () => {
    expect(
      muestraIncompleta(elegirMuestra(armarPedidos([...material("m1", 4, 4), ...material("m2", 2, 4)]))),
    ).toBeNull()
  })

  it("gives both counts when the sample has fewer than four with an old hook", () => {
    const muestra = elegirMuestra(armarPedidos([...material("m1", 1, 8), ...material("m2", 0, 6)]))
    expect(muestraIncompleta(muestra)).toEqual({ conGancho: 1, sinGancho: 9 })
  })

  it("gives both counts when the sample has fewer than four without an old hook", () => {
    expect(muestraIncompleta(elegirMuestra(armarPedidos(material("m1", 8, 2))))).toEqual({ conGancho: 8, sinGancho: 2 })
  })

  it("flags an old hook left out because only each material's first request is drawn from", () => {
    const pedidos = armarPedidos([
      ...material("m1", 0, 20),
      ...material("m1x", 5, 0).map((a) => ({ ...a, materialId: "m1" })),
    ])
    expect(muestraIncompleta(elegirMuestra(pedidos))).toEqual({ conGancho: 0, sinGancho: 10 })
  })
})
