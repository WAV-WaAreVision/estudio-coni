import { FolderOpen } from "@phosphor-icons/react/dist/ssr"
import Link from "next/link"
import { clasesDeBoton } from "@/components/ui/clases-de-boton"
import { ICONO } from "@/components/ui/icono"
import type { LoteDeLista } from "@/lib/datos/lotes"
import { rutaDeCarpeta } from "@/lib/dominio/lotes/estado"
import { avanceEnPalabras, PALABRA_DE_LOTE, tituloDeCarpeta } from "@/lib/dominio/lotes/palabras"

/** The Biblioteca's line while a folder works or waits in pause. */
export function LineaDeCarpeta({ carpeta }: { carpeta: LoteDeLista }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-panel bg-piedra-alta px-5 py-2">
      <p className="flex min-w-0 items-start gap-2.5 text-cuerpo tabular-nums">
        <FolderOpen aria-hidden="true" size={ICONO.medio} className="shrink-0" />
        <span className="min-w-0">
          <span className="font-semibold">{tituloDeCarpeta(carpeta.autor)}</span>
          <span className="text-apagado">
            {` · ${PALABRA_DE_LOTE[carpeta.estado]} · ${avanceEnPalabras(carpeta.avance)}`}
          </span>
        </span>
      </p>
      <Link href={rutaDeCarpeta(carpeta.id)} className={clasesDeBoton({ variante: "callado" })}>
        Ver cómo va
      </Link>
    </div>
  )
}
