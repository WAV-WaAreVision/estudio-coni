import { cache } from "react"
import { leerPresupuesto } from "@/lib/datos/pantallas"
import { type Indicador, indicadorLeido } from "@/lib/presupuesto/indicador"
import { leerSesion } from "@/lib/sesion/coni"

/** Once per request: the layout and Inicio both ask, the four queries run once. */
export const leerIndicadorDeGasto = cache(async (): Promise<Indicador | null> => {
  const sesion = await leerSesion()
  if (sesion.estado !== "coni") return null
  return indicadorLeido(() => leerPresupuesto(sesion.db, Date.now()))
})
