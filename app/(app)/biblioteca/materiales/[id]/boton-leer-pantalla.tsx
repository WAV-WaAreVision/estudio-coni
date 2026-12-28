"use client"

import { leerPantallaAccion } from "../../acciones"
import { BotonQuePregunta } from "../../boton-que-pregunta"

export const PREGUNTA_LEER_PANTALLA =
  "Leo el texto que aparece en la pantalla del video y vuelvo a sacar sus ideas. Pagas esa lectura y las ideas nuevas, no la transcripción, y se pierde lo que corregiste en sus etiquetas. Si no puedo leerla, el material queda con las ideas de lo que se dice."

/** Only for a finished video that was only heard (8a-1), and not for `estrategia`: running it again keeps its card. */
export function BotonLeerPantalla({ materialId }: { materialId: string }) {
  return (
    <BotonQuePregunta
      etiqueta="Leer también la pantalla"
      pregunta={PREGUNTA_LEER_PANTALLA}
      confirmar="Sí, leer la pantalla"
      alConfirmar={() => leerPantallaAccion(materialId)}
    />
  )
}
