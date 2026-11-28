import { Star } from "@phosphor-icons/react/dist/ssr"
import Link from "next/link"
import { ICONO } from "@/components/ui/icono"
import { type FiltrosDeGanchos, hrefDeGancho } from "@/lib/dominio/biblioteca/filtros-de-ganchos"
import { etiquetaDeTipo, type GanchoDeLista, type TipoDeGancho } from "@/lib/dominio/biblioteca/ganchos"
import { lineaDePilarProvisorio } from "@/lib/dominio/biblioteca/pilar-provisorio"

/** A hook on the phone: the phrase, its type and author; the whole card opens its page, keeping her filters. */
export function TarjetaDeGancho({
  gancho,
  tipos,
  filtros,
}: {
  gancho: GanchoDeLista
  tipos: readonly TipoDeGancho[]
  filtros: FiltrosDeGanchos
}) {
  const linea = [etiquetaDeTipo(tipos, gancho.tipo), gancho.autor?.nombre].filter(Boolean).join(" · ")
  const provisorio = lineaDePilarProvisorio(gancho.pilares)
  return (
    <li className="grid rounded-panel bg-piedra p-4 shadow-relieve">
      <Link href={hrefDeGancho(gancho.afirmacionId, filtros)} className="grid gap-1">
        <span className="text-cuerpo font-semibold text-balance text-tinta">{`«${gancho.fraseExacta}»`}</span>
        <span className="text-meta text-apagado">{linea}</span>
        {provisorio ? <span className="text-meta text-apagado">{provisorio}</span> : null}
        {gancho.favorito ? (
          <span className="inline-flex items-center gap-1 text-meta font-semibold text-tinta">
            <Star aria-hidden="true" weight="fill" size={ICONO.chico} />
            Favorito
          </span>
        ) : null}
      </Link>
    </li>
  )
}
