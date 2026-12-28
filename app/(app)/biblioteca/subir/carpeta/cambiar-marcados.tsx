"use client"

import type { ComponentProps } from "react"
import { Boton } from "@/components/ui/boton"
import { Casilla } from "@/components/ui/casilla"
import { ETIQUETA_DE_ROL, ROLES } from "@/lib/dominio/biblioteca/modelo"
import { AYUDA_DE_PANTALLA, LEER_PANTALLA } from "@/lib/dominio/material-de-lote/palabras"
import type { MaterialListo, Respuestas } from "@/lib/dominio/material-de-lote/propuesta"
import type { ArchivoRevisado } from "@/lib/navegador/revisar-carpeta"
import { cn } from "@/lib/utils"
import { SelectorDeAutor } from "../../selector-de-autor"
import { SelectorDeFuente } from "../../selector-de-fuente"

export interface OpcionesDeRespuesta {
  autores: ComponentProps<typeof SelectorDeAutor>["autores"]
  fuentes: ComponentProps<typeof SelectorDeFuente>["fuentes"]
  alCrearAutor: ComponentProps<typeof SelectorDeAutor>["alCrear"]
  alCrearFuente: ComponentProps<typeof SelectorDeFuente>["alCrear"]
}

interface Propiedades extends OpcionesDeRespuesta {
  marcados: MaterialListo<ArchivoRevisado>[]
  /** Whether she already said who this material's author is to her: before that no role reads as chosen. */
  conRol: (id: string) => boolean
  alCambiar: (ids: string[], cambio: Partial<Respuestas>) => void
  alTerminar: () => void
  className?: string
}

/** Corrects several materials at once. On a computer it takes the place of the folder's answers, beside the list. */
export function CambiarMarcados({ marcados, conRol, alCambiar, alTerminar, className, ...opciones }: Propiedades) {
  const [primero] = marcados
  if (!primero) return null
  const ids = marcados.map(({ id }) => id)
  const titulo = ids.length === 1 ? "Cambiar 1 material" : `Cambiar ${ids.length} materiales`
  return (
    // biome-ignore lint/a11y/useSemanticElements: a <legend> cannot share its row with the button
    <div role="group" aria-label={titulo} className={cn("grid gap-4", className)}>
      <div className="flex items-center justify-between gap-3">
        <p className="text-cuerpo font-semibold">{titulo}</p>
        <Boton variante="callado" onClick={alTerminar}>
          Listo
        </Boton>
      </div>
      <SelectorDeAutor
        autores={opciones.autores}
        valor={primero.autorId}
        alElegir={(autorId) => alCambiar(ids, { autorId })}
        alCrear={opciones.alCrearAutor}
      />
      <SelectorDeFuente
        fuentes={opciones.fuentes}
        valor={primero.fuenteId}
        alCambiar={(fuenteId) => alCambiar(ids, { fuenteId })}
        alCrear={opciones.alCrearFuente}
      />
      <div className="flex flex-wrap gap-2">
        {ROLES.map((rol) => {
          const elegido = marcados.every((material) => conRol(material.id) && material.rol === rol)
          return (
            <Boton
              key={rol}
              variante={elegido ? "primario" : "secundario"}
              tamano="chico"
              aria-pressed={elegido}
              onClick={() => alCambiar(ids, { rol })}
            >
              {ETIQUETA_DE_ROL[rol]}
            </Boton>
          )
        })}
      </div>
      {marcados.every(({ tipo }) => tipo === "video") ? (
        <Casilla
          etiqueta={LEER_PANTALLA}
          detalle={AYUDA_DE_PANTALLA}
          marcada={marcados.every(({ leerPantalla }) => leerPantalla)}
          alCambiar={(leerPantalla) => alCambiar(ids, { leerPantalla })}
        />
      ) : null}
    </div>
  )
}
