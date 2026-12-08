"use client"

import { usePathname } from "next/navigation"
import { IndicadorDeGasto } from "@/components/indicador-de-gasto"
import type { Indicador } from "@/lib/presupuesto/indicador"

/** Inicio draws its own copy under the greeting and the budget panel says more: neither gets the layout's. */
const DICEN_EL_MES = new Set(["/", "/ajustes/presupuesto"])

/**
 * The layout's copy (spec 28c): from 80% of the cap, on every screen but the two that say the month. Decided by the
 * path, so the server renders nothing there (no copy in the DOM, no jump while Inicio loads). A page that shows the
 * limit text after render marks it (data-sin-indicador) and the line hides.
 */
export function IndicadorFueraDeInicio({ inicial }: { inicial: Indicador | null }) {
  const ruta = usePathname()
  if (inicial === null || !inicial.fueraDeInicio || DICEN_EL_MES.has(ruta)) return null
  return (
    <div className="mb-2 group-has-[[data-sin-indicador]]/main:hidden">
      <IndicadorDeGasto indicador={inicial} />
    </div>
  )
}
