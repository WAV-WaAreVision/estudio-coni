import { cache } from "react"
import { leerPresupuesto } from "@/lib/datos/pantallas"
import { type Indicador, indicadorLeido } from "@/lib/presupuesto/indicador"
import { leerSesion } from "@/lib/sesion/coni"

/**
 * Once per request: the layout and Inicio both ask, the four queries run once. The session is read inside the guard
 * too, so the server action that refreshes the line on navigation never throws to the screen.
 */
export const leerIndicadorDeGasto = cache(
  (): Promise<Indicador | null> =>
    indicadorLeido(async () => {
      const sesion = await leerSesion()
      return sesion.estado === "coni" ? leerPresupuesto(sesion.db, Date.now()) : null
    }),
)
