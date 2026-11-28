// @vitest-environment node
import { describe, expect, it } from "vitest"
import type { MarcaNormalizada } from "@/lib/dominio/vocabulario"
import type { GanchoExtraido, RespuestaDeTraduccion } from "@/lib/proveedores/anthropic"
import {
  AFIRMACIONES_POR_PEDIDO,
  type AfirmacionAntigua,
  armarPedidos,
  pedidosPorMaterial,
  resolverRespuestas,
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
