import { Seccion } from "@/components/seccion"
import { FilaNavegacion } from "@/components/ui/filas"
import { Grupo } from "@/components/ui/grupo"
import { RUTA_DE_LISTAS, TEXTOS_DE_LISTAS } from "@/lib/dominio/listas"

/** Change 6d: the closed lists Claude labels with, and what did not fit them. */
export function TusListas() {
  return (
    <Seccion titulo="Etiquetas" id="ajuste-listas">
      <Grupo>
        <FilaNavegacion href={RUTA_DE_LISTAS}>{TEXTOS_DE_LISTAS.titulo}</FilaNavegacion>
      </Grupo>
    </Seccion>
  )
}
