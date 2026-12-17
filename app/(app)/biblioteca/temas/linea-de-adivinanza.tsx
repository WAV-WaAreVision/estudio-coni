import { type Adivinanza, lineaDeAdivinanza, TERRITORIO_NUEVO } from "@/lib/dominio/interes-adivinado"
import type { Red } from "@/lib/dominio/pilares"

/** Change 3b: the mark «Territorio nuevo», with the same look as the topic's other badges. */
export function MarcaDeTerritorioNuevo() {
  return (
    <span className="w-fit rounded-casilla bg-piedra-honda px-2.5 py-1 text-meta font-semibold text-tinta">
      {TERRITORIO_NUEVO}
    </span>
  )
}

/** Change 3b: the guess (or «Territorio nuevo») under the interest buttons of an unrated topic. */
export function LineaDeAdivinanza({
  id,
  adivinanza,
  red,
  completa = false,
}: {
  /** The line's id, for the buttons' group to be described by it. */
  id?: string
  adivinanza: Adivinanza
  red: Red
  completa?: boolean
}) {
  const linea = lineaDeAdivinanza(adivinanza, red, { completa })
  if (!linea && !adivinanza.territorioNuevo) return null
  return (
    <div className="grid gap-1.5">
      {adivinanza.territorioNuevo ? <MarcaDeTerritorioNuevo /> : null}
      {linea ? (
        <p id={id} className="text-meta text-apagado">
          {linea}
        </p>
      ) : null}
    </div>
  )
}
