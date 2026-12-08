import { Seccion } from "@/components/seccion"
import { ID_DE_LAS_SUGERENCIAS } from "@/lib/dominio/taller/sugerencias"
import type { PanelDelTaller } from "@/lib/taller/panel"
import { TarjetaDeSugerencia } from "./tarjeta-de-sugerencia"

export const SIN_SUGERENCIAS = "No pude cargar las sugerencias de esta semana. Igual puedes elegir tus temas."
export const SIN_MAS_SUGERENCIAS = "Esta semana no tengo más sugerencias para ti. El lunes te propongo otras."
/** Nothing was stored, so the next open looks again (spec amendment 12). */
export const SIN_SUGERENCIAS_ESTA_SEMANA =
  "Esta semana no tengo sugerencias para ti. Vuelvo a buscar la próxima vez que abras el Taller."

/**
 * Change 21b, above the picker: the week's suggestions (2 columns from md, 4 from xl) or how many combinations are
 * missing, then the month's balance. Nothing here is paid.
 */
export function SugerenciasDelTaller({ panel }: { panel: PanelDelTaller }) {
  const { sugerencias, balance } = panel
  return (
    <div className="grid gap-4">
      {sugerencias.tipo === "umbral" ? (
        <p className="text-cuerpo text-apagado">{sugerencias.texto}</p>
      ) : (
        <Seccion titulo="Combinaciones que podrían interesarte" id={ID_DE_LAS_SUGERENCIAS} espacio="ninguno" enfocable>
          {sugerencias.lista.length > 0 ? (
            <ul aria-label="Sugerencias de esta semana" className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
              {sugerencias.lista.map((s) => (
                <TarjetaDeSugerencia key={s.id} sugerencia={s} />
              ))}
            </ul>
          ) : (
            <p className="text-cuerpo text-apagado">
              {sugerencias.huboSugerencias ? SIN_MAS_SUGERENCIAS : SIN_SUGERENCIAS_ESTA_SEMANA}
            </p>
          )}
        </Seccion>
      )}
      {balance.length > 0 ? (
        <ul aria-label="Balance del mes" className="grid gap-1">
          {balance.map((linea) => (
            <li key={linea} className="text-meta text-apagado">
              {linea}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}
