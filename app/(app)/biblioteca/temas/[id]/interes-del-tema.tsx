import { Seccion } from "@/components/seccion"
import { type InteresDeTema, REDES_DEL_INTERES } from "@/lib/dominio/interes"
import type { AdivinanzasDeTema } from "@/lib/dominio/interes-adivinado"
import { NOMBRE_DE_RED } from "@/lib/dominio/pilares"
import { CalificarInteres } from "../calificar-interes"

/** Change 3a: one row per network, also where the topic has no pillar in it; 3b adds each network's guess. */
export function InteresDelTema({
  temaId,
  interes,
  adivinanzas,
}: {
  temaId: string
  interes: InteresDeTema
  adivinanzas: AdivinanzasDeTema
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
          </div>
        ))}
      </div>
    </Seccion>
  )
}
