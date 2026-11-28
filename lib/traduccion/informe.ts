import type { Certeza, Marca, RedDeLista } from "@/lib/dominio/vocabulario"
import { redondear } from "@/lib/ingesta/gasto-material"
import { type Traduccion, tieneGanchoAntiguo } from "./pedidos"

export interface MarcaDelInforme {
  marca: Marca
  red: RedDeLista
  valor: string
  frase: string | null
  certeza: Certeza
  porQue: string | null
}

/** One claim of the sample as Federico reads it: what it carried before next to what it gets. */
export interface FilaDelInforme {
  id: string
  materialId: string
  texto: string
  antes: { publico: string | null; dolor: string | null; emocion: string | null; gancho: string | null }
  marcas: MarcaDelInforme[]
  gancho: { fraseExacta: string; fraseSinGancho: string; tipo: string; certeza: Certeza } | null
}

export interface Totales {
  marcasPorTipo: Record<Marca, number>
  marcasBajas: number
  /** Marks whose value is otro or otra. */
  marcasFueraDeLista: number
  ganchosPorTipo: Record<string, number>
  ganchosBajos: number
  /** Claims with an old hook that Claude left without a type: no hook row, the library keeps the free text. */
  ganchosAntiguosSinTipo: number
  quedanAntiguas: number
}

/** What `probar-traduccion` returns. */
export interface InformeDeTraduccion {
  afirmacionesAntiguas: number
  muestra: FilaDelInforme[]
  /** The sample's counts when it misses four claims with an old hook or four without; null when it has both. */
  muestraIncompleta: { conGancho: number; sinGancho: number } | null
  /** Sample claims Claude skipped or answered twice, or whose material was deleted: they stay old. */
  sinTraducir: string[]
  totales: Totales
  /** What this run paid (requests reused from an earlier run cost nothing now). */
  costoUsd: number
  /** The claims outside the paid requests, at what the paid ones cost each. */
  estimadoRestoUsd: number
}

export function filaDelInforme(t: Traduccion): FilaDelInforme {
  const { afirmacion: a } = t
  return {
    id: a.id,
    materialId: a.materialId,
    texto: a.texto,
    antes: { publico: a.publico, dolor: a.dolor, emocion: a.emocion, gancho: a.gancho },
    marcas: t.marcas.map(({ marca, red, valor, frase, certeza, porQue }) => ({
      marca,
      red,
      valor,
      frase,
      certeza,
      porQue,
    })),
    gancho: t.gancho
      ? {
          fraseExacta: t.gancho.fraseExacta,
          fraseSinGancho: t.gancho.fraseSinGancho,
          tipo: t.gancho.tipo,
          certeza: t.gancho.certeza,
        }
      : null,
  }
}

export function totalesDe(traducciones: readonly Traduccion[], quedanAntiguas: number): Totales {
  const totales: Totales = {
    marcasPorTipo: { problema: 0, solucion: 0, emocion: 0, dato: 0, caso: 0, publico: 0 },
    marcasBajas: 0,
    marcasFueraDeLista: 0,
    ganchosPorTipo: {},
    ganchosBajos: 0,
    ganchosAntiguosSinTipo: 0,
    quedanAntiguas,
  }
  for (const t of traducciones) {
    for (const m of t.marcas) {
      totales.marcasPorTipo[m.marca] += 1
      if (m.certeza === "baja") totales.marcasBajas += 1
      if (m.valor === "otro" || m.valor === "otra") totales.marcasFueraDeLista += 1
    }
    if (t.gancho) {
      totales.ganchosPorTipo[t.gancho.tipo] = (totales.ganchosPorTipo[t.gancho.tipo] ?? 0) + 1
      if (t.gancho.certeza === "baja") totales.ganchosBajos += 1
    } else if (tieneGanchoAntiguo(t.afirmacion)) {
      totales.ganchosAntiguosSinTipo += 1
    }
  }
  return totales
}

export function estimarResto(
  costoDeLoPagadoUsd: number,
  afirmacionesPagadas: number,
  afirmacionesRestantes: number,
): number {
  if (afirmacionesPagadas === 0) return 0
  return redondear((costoDeLoPagadoUsd / afirmacionesPagadas) * afirmacionesRestantes)
}
