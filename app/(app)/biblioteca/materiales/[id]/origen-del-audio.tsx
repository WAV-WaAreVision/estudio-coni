import type { OrigenDelAudio as Origen } from "@/lib/dominio/podcasts/origen"
import { textoDeEpisodio } from "@/lib/dominio/podcasts/palabras"

/** Where an audio that came from a link was published (change 8b); nothing for a file she uploaded. */
export function OrigenDelAudio({ origen }: { origen: Origen | null }) {
  if (!origen) return null
  return (
    <p className="text-meta break-words text-apagado">
      {origen.podcast ? `${textoDeEpisodio(origen.podcast)} · ` : null}
      <a href={origen.enlace} target="_blank" rel="noreferrer" className="font-semibold text-tinta underline">
        Abrir el original
        <span className="sr-only"> (se abre en otra pestaña)</span>
      </a>
    </p>
  )
}
