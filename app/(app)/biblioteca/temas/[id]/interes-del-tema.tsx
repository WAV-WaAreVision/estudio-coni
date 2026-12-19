import { Seccion } from "@/components/seccion"
import { type InteresDeTema, REDES_DEL_INTERES } from "@/lib/dominio/interes"
import type { AdivinanzasDeTema } from "@/lib/dominio/interes-adivinado"
import type { PesosDeTema } from "@/lib/dominio/interes-con-peso"
import { NOMBRE_DE_RED, type Red } from "@/lib/dominio/pilares"
import { AnclaDelTema } from "../ancla-del-tema"
import { CalificarInteres } from "../calificar-interes"

/**
 * Change 3a: one row per network, also where the topic has no pillar in it; 3b adds each network's guess; 3c its
 * anchor and the fading line.
 */
export function InteresDelTema({
  temaId,
  interes,
  adivinanzas,
  pesos = {},
  anclas = { instagram: 0, linkedin: 0 },
  ahora = Date.now(),
}: {
  temaId: string
  interes: InteresDeTema
  adivinanzas: AdivinanzasDeTema
  /** Change 3c: the topic's weights; empty when they could not be read (no anchors, no fading line). */
  pesos?: PesosDeTema
  /** Anchors that apply per network, for the limit. */
  anclas?: Record<Red, number>
  /** The server's clock at render. */
  ahora?: number
}) {
  return (
    <Seccion titulo="Tu interés" id="interes-del-tema" espacio="ninguno">
      <div className="grid gap-4">
        {REDES_DEL_INTERES.map((red) => (
          <div key={red} className="grid gap-2">
            <p className="text-cuerpo font-medium">{NOMBRE_DE_RED[red]}</p>
            <CalificarInteres
              key={`${temaId}:${red}`}
              temaId={temaId}
              red={red}
              calificacion={interes[red] ?? null}
              conFecha
              adivinanza={adivinanzas[red] ?? null}
              adivinanzaCompleta
            />
            <AnclaDelTema
              key={`ancla:${temaId}:${red}`}
              temaId={temaId}
              red={red}
              peso={pesos[red] ?? null}
              anclasEnRed={anclas[red]}
              ahora={ahora}
            />
          </div>
        ))}
      </div>
    </Seccion>
  )
}
