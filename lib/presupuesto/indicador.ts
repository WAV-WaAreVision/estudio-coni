import { ESTIMADO_POR_GUION_USD } from "@/lib/dominio/estimados"
import { dosDecimales, montoContraElTope, type TonoDelGasto, tonoDelGasto } from "./presentar"
import { TEXTO_LIMITE } from "./texto-limite"

export interface Indicador {
  texto: string
  tono: TonoDelGasto
  /** Shown on screens other than Inicio, which always shows it. */
  fueraDeInicio: boolean
}

/** What the month needs: `Presupuesto` of lib/datos/pantallas.ts fits it. */
export interface GastoDelMes {
  tope: number
  limite: number
  usado: number
}

/** 22,80 of 40 is 57%, not the 56% that `0.57 * 100` floors to. */
export function porcentajeDelTope(usado: number, tope: number): number {
  return Math.floor(Number(((usado / tope) * 100).toFixed(6)))
}

/** Spec 28c, section 3. The hard limit uses the panel's rule: no room for one more script. */
export function indicadorDeGasto(p: GastoDelMes): Indicador | null {
  if (p.tope <= 0) return null
  const tono = tonoDelGasto(p.usado, p.tope)
  const monto = montoContraElTope(p.usado, p.tope)
  if (p.usado + ESTIMADO_POR_GUION_USD > p.limite) {
    return { texto: TEXTO_LIMITE, tono: tono === "tinta" ? "aviso" : tono, fueraDeInicio: true }
  }
  if (tono === "pasado") return { texto: `Pasaste el tope · ${monto}`, tono, fueraDeInicio: true }
  if (tono === "aviso") {
    return {
      texto: `Va en el ${porcentajeDelTope(dosDecimales(p.usado), p.tope)}% · ${monto}`,
      tono,
      fueraDeInicio: true,
    }
  }
  return { texto: monto, tono, fueraDeInicio: false }
}

/**
 * The read of the month for the layout, Inicio and the refresh on navigation: no month (not her session) is no line,
 * and a failure is logged and the screen goes on without it.
 */
export async function indicadorLeido(leer: () => Promise<GastoDelMes | null>): Promise<Indicador | null> {
  try {
    const mes = await leer()
    return mes === null ? null : indicadorDeGasto(mes)
  } catch (error) {
    console.error("No pude leer el gasto del mes para el indicador", error)
    return null
  }
}
