"use client"

import { hastaDolares } from "@/lib/dominio/material-de-lote/palabras"
import { leerPantallaAccion } from "../../acciones"
import { BotonQuePregunta } from "../../boton-que-pregunta"

interface Precio {
  hastaUsd: number
  /** False for an old material without its estimate: the ideas of what is said come on top of `hastaUsd`. */
  conSusIdeas: boolean
}

export function preguntaLeerPantalla(hastaUsd: number, conSusIdeas: boolean): string {
  const ademas = conSusIdeas ? "" : ", más lo que costaron sus ideas la primera vez"
  return [
    `Puede costar ${hastaDolares(hastaUsd)}${ademas}.`,
    "Leo el texto que aparece en la pantalla del video y vuelvo a sacar sus ideas.",
    "Pagas esa lectura y las ideas nuevas, no la transcripción, y se pierde lo que corregiste en sus etiquetas.",
    "Si no puedo leerla, el material queda con las ideas de lo que se dice.",
  ].join(" ")
}

/** Only for a finished video that was only heard (8a-1), and not for `estrategia`: running it again keeps its card. */
export function BotonLeerPantalla({ materialId, hastaUsd, conSusIdeas }: Precio & { materialId: string }) {
  return (
    <BotonQuePregunta
      etiqueta="Leer también la pantalla"
      precio={conSusIdeas ? hastaDolares(hastaUsd) : undefined}
      pregunta={preguntaLeerPantalla(hastaUsd, conSusIdeas)}
      confirmar="Sí, leer la pantalla"
      alConfirmar={() => leerPantallaAccion(materialId)}
    />
  )
}
