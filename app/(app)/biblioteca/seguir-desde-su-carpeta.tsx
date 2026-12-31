import Link from "next/link"
import { clasesDeBoton } from "@/components/ui/clases-de-boton"
import type { MaterialDeLista } from "@/lib/datos/biblioteca"
import { esperaASuCarpeta } from "@/lib/dominio/biblioteca/estado"
import { rutaDeCarpeta } from "@/lib/dominio/lotes/estado"

/** A material stopped by its folder's pause goes on from the folder, so it leads there instead of offering a retry. */
export function SeguirDesdeSuCarpeta({
  material,
}: {
  material: Pick<MaterialDeLista, "estado" | "motivo_fallo" | "lote_id">
}) {
  if (material.lote_id === null || !esperaASuCarpeta(material)) return null
  return (
    <div className="grid justify-items-start gap-1">
      <p className="text-meta text-apagado">Su carpeta está en pausa.</p>
      <Link href={rutaDeCarpeta(material.lote_id)} className={clasesDeBoton({ variante: "callado" })}>
        Ver la carpeta
      </Link>
    </div>
  )
}
