import Link from "next/link"
import { cuentasDeTema } from "@/lib/dominio/biblioteca/cuentas"
import { hrefDeTema } from "@/lib/dominio/biblioteca/filtros-de-temas"
import type { TemaResumido } from "@/lib/dominio/biblioteca/temas"
import type { Calificacion } from "@/lib/dominio/interes"
import type { Adivinanza } from "@/lib/dominio/interes-adivinado"
import type { Red } from "@/lib/dominio/pilares"
import { CalificarInteres } from "./calificar-interes"
import { Insignias } from "./insignias"

/** A topic on the phone: the text opens its page; below, her interest in the chosen network (change 3a). */
export function TarjetaDeTema({
  tema,
  red,
  calificacion,
  adivinanza = null,
}: {
  tema: TemaResumido
  red: Red
  calificacion: Calificacion | null
  /** Change 3b: the guess in `red` while she has not rated it. */
  adivinanza?: Adivinanza | null
}) {
  return (
    <li className="grid gap-2 rounded-panel bg-piedra p-4 shadow-relieve">
      <Link href={hrefDeTema(tema.id)} className="grid gap-1">
        <span className="text-cuerpo font-semibold text-balance text-tinta">{tema.nombre}</span>
        <span className="text-meta text-apagado">{cuentasDeTema(tema)}</span>
      </Link>
      <Insignias tema={tema} />
      <CalificarInteres
        key={`${tema.id}:${red}`}
        temaId={tema.id}
        red={red}
        calificacion={calificacion}
        adivinanza={adivinanza}
      />
    </li>
  )
}
