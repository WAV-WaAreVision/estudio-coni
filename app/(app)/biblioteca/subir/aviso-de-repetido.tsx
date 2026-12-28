import Link from "next/link"
import { Boton } from "@/components/ui/boton"
import { textoDeFotosRepetidas, textoDeRepetido } from "@/lib/dominio/material-de-lote/palabras"
import type { Repetido } from "@/lib/dominio/material-de-lote/repetidos"

export interface Hallazgo {
  previo: Repetido
  /** When the answer arrived: taken in the browser after her tap, so the server never renders this notice. */
  hoy: Date
  /** Only when she picked several photos: which of them were already there. */
  fotos: { repetidas: readonly File[]; total: number } | null
}

interface Props {
  hallazgo: Hallazgo
  /** The id of the line that says why nothing can be sent now; null when it can. */
  bloqueo: string | null
  alSubirIgual: () => void
  alQuitar: (repetidas: readonly File[]) => void
}

/** What the form's live region says; the region itself is the form's, so it exists before its text. */
export function AvisoDeRepetido({ hallazgo: { previo, hoy, fotos }, bloqueo, alSubirIgual, alQuitar }: Props) {
  return (
    <div className="grid gap-3 rounded-bloque bg-piedra-honda p-3">
      <p className="text-cuerpo break-words">
        {fotos
          ? textoDeFotosRepetidas(
              fotos.repetidas.map(({ name }) => name),
              fotos.total,
            )
          : textoDeRepetido(previo, hoy)}
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <Link href={`/biblioteca/materiales/${previo.material_id}`} className="text-cuerpo font-semibold underline">
          Ver el que ya está
        </Link>
        {fotos && fotos.repetidas.length < fotos.total ? (
          <Boton variante="secundario" tamano="chico" onClick={() => alQuitar(fotos.repetidas)}>
            Quitar las repetidas
          </Boton>
        ) : null}
        <Boton
          variante="secundario"
          tamano="chico"
          deshabilitado={bloqueo !== null}
          aria-describedby={bloqueo ?? undefined}
          onClick={alSubirIgual}
        >
          Subir igual
        </Boton>
      </div>
    </div>
  )
}
