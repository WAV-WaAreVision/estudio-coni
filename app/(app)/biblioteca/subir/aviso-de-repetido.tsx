import Link from "next/link"
import { Boton } from "@/components/ui/boton"
import { textoDeRepetido } from "@/lib/dominio/material-de-lote/palabras"
import type { Repetido } from "@/lib/dominio/material-de-lote/repetidos"

interface Props {
  repetido: Repetido
  /** When the answer arrived: taken in the browser after her tap, so the server never renders this notice. */
  hoy: Date
  alSubirIgual: () => void
}

export function AvisoDeRepetido({ repetido, hoy, alSubirIgual }: Props) {
  return (
    <div aria-live="polite" className="grid gap-3 rounded-bloque bg-piedra-honda p-3">
      <p className="text-cuerpo">{textoDeRepetido(repetido, hoy)}</p>
      <div className="flex flex-wrap items-center gap-3">
        <Link href={`/biblioteca/materiales/${repetido.material_id}`} className="text-cuerpo font-semibold underline">
          Ver el que ya está
        </Link>
        <Boton variante="secundario" tamano="chico" onClick={alSubirIgual}>
          Subir igual
        </Boton>
      </div>
    </div>
  )
}
