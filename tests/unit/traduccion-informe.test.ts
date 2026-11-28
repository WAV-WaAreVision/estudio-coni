// @vitest-environment node
import { describe, expect, it } from "vitest"
import type { MarcaNormalizada } from "@/lib/dominio/vocabulario"
import { estimarResto, filaDelInforme, totalesDe } from "@/lib/traduccion/informe"
import type { AfirmacionAntigua, Traduccion } from "@/lib/traduccion/pedidos"

const afirmacion = (id: string, gancho: string | null = null): AfirmacionAntigua => ({
  id,
  materialId: "m1",
  texto: `Idea ${id}`,
  cita: `Cita ${id}`,
  publico: "líderes",
  dolor: null,
  emocion: "alivio",
  gancho,
})

const marca = (m: Partial<MarcaNormalizada>): MarcaNormalizada => ({
  marca: "emocion",
  red: "linkedin",
  valor: "alivio",
  frase: null,
  certeza: "media",
  porQue: null,
  versionId: 7,
  ...m,
})

const UNA: Traduccion = {
  afirmacion: afirmacion("a1", "Nadie te lo dijo."),
  marcas: [
    marca({}),
    marca({ red: "instagram", certeza: "baja" }),
    marca({ marca: "problema", valor: "otro", porQue: "fuera de la lista: x", certeza: "baja", versionId: 5 }),
  ],
  gancho: {
    fraseExacta: "Nadie te lo dijo.",
    fraseSinGancho: "Algo no se dice.",
    tipo: "escena",
    certeza: "baja",
    versionId: 8,
  },
}

const OTRA: Traduccion = {
  afirmacion: afirmacion("a2", "Un gancho viejo."),
  marcas: [
    marca({ valor: "otra", porQue: "fuera de la lista: y" }),
    marca({ marca: "dato", red: "todas", valor: "70 %", versionId: null }),
  ],
  gancho: null,
}

describe("totalesDe", () => {
  it("counts marks per kind, low certainty, otro and otra, hooks per type and old hooks left unclassified", () => {
    expect(totalesDe([UNA, OTRA], 2)).toEqual({
      marcasPorTipo: { problema: 1, solucion: 0, emocion: 3, dato: 1, caso: 0, publico: 0 },
      marcasBajas: 2,
      marcasFueraDeLista: 2,
      ganchosPorTipo: { escena: 1 },
      ganchosBajos: 1,
      ganchosAntiguosSinTipo: 1,
      quedanAntiguas: 2,
    })
  })
})

describe("filaDelInforme", () => {
  it("puts the old free text next to the new marks and hook", () => {
    expect(filaDelInforme(UNA)).toEqual({
      id: "a1",
      materialId: "m1",
      texto: "Idea a1",
      antes: { publico: "líderes", dolor: null, emocion: "alivio", gancho: "Nadie te lo dijo." },
      marcas: [
        { marca: "emocion", red: "linkedin", valor: "alivio", frase: null, certeza: "media", porQue: null },
        { marca: "emocion", red: "instagram", valor: "alivio", frase: null, certeza: "baja", porQue: null },
        {
          marca: "problema",
          red: "linkedin",
          valor: "otro",
          frase: null,
          certeza: "baja",
          porQue: "fuera de la lista: x",
        },
      ],
      gancho: { fraseExacta: "Nadie te lo dijo.", fraseSinGancho: "Algo no se dice.", tipo: "escena", certeza: "baja" },
    })
  })
})

describe("estimarResto", () => {
  it("prices the claims still to translate at what the paid ones cost each", () => {
    expect(estimarResto(0.05, 10, 30)).toBe(0.15)
    expect(estimarResto(0.05, 10, 0)).toBe(0)
  })

  it("is zero when nothing was paid to compare with", () => {
    expect(estimarResto(0, 0, 30)).toBe(0)
  })
})
