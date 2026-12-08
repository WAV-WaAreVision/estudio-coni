import { Warning } from "@phosphor-icons/react/dist/ssr"
import Link from "next/link"
import { ICONO } from "@/components/ui/icono"
import type { Indicador } from "@/lib/presupuesto/indicador"
import { cn } from "@/lib/utils"

const TONO: Record<Indicador["tono"], string> = {
  tinta: "text-apagado",
  aviso: "text-tinta",
  pasado: "text-error",
}

/**
 * The month in one line, linked to the panel (spec 28c). Not role="status": it is the page's state, not news.
 * The name is one string, like Boton's: a hidden prefix in its own node loses the space after the colon in the
 * accessible name.
 */
export function IndicadorDeGasto({ indicador }: { indicador: Indicador }) {
  return (
    <Link
      href="/ajustes/presupuesto"
      aria-label={`Gasto del mes: ${indicador.texto}`}
      className={cn(
        "inline-flex min-h-objetivo w-fit items-start gap-2 py-2.5 text-meta font-medium tabular-nums underline decoration-1 underline-offset-4",
        TONO[indicador.tono],
      )}
    >
      {indicador.tono === "tinta" ? null : (
        <Warning aria-hidden="true" size={ICONO.chico} className="mt-0.5 shrink-0" />
      )}
      <span>{indicador.texto}</span>
    </Link>
  )
}
