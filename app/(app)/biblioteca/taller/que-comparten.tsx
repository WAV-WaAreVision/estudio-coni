import { Seccion } from "@/components/seccion"
import { Bloque } from "@/components/ui/bloque"
import type { ComunPresentado } from "@/lib/dominio/taller/comun"
import { NOMBRE_DE_RED } from "@/lib/dominio/taller/seleccion"

const FUERZA = { alta: "fuerte", media: "media", baja: "suave" } as const

function lineaDeAfirmaciones({ total, fuertes }: ComunPresentado["afirmaciones"]): string {
  if (total === 0) return "Sin afirmaciones todavía"
  const de = total === 1 ? "1 afirmación" : `${total} afirmaciones`
  if (fuertes === 0) return `${de}, ninguna con evidencia fuerte`
  return `${de}, ${fuertes} con evidencia fuerte`
}

/** Free: computed in the database as soon as two topics are picked. Debate waits for change 2. */
export function QueComparten({ comun }: { comun: ComunPresentado }) {
  return (
    <Seccion titulo="Qué comparten" id="taller-comun" espacio="ninguno">
      <div className="grid gap-4 rounded-panel bg-piedra-alta p-5" data-contorno>
        <p className="text-pieza text-balance">
          {comun.redSugerida ? `Rinde mejor en ${NOMBRE_DE_RED[comun.redSugerida]}` : "Rinde parecido en las dos redes"}
        </p>
        {comun.porRed.length > 0 ? (
          <ul aria-label="Pilares por red" className="grid gap-3 lg:grid-cols-2">
            {comun.porRed.map((r) => (
              <li key={r.red} className="grid gap-0.5">
                <p className="text-meta font-semibold text-apagado">{NOMBRE_DE_RED[r.red]}</p>
                <p className="text-cuerpo">{r.pilares.map((p) => `${p.nombre} (${FUERZA[p.fuerza]})`).join(", ")}</p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-cuerpo text-apagado">Estos temas todavía no tienen pilar en ninguna red.</p>
        )}
        <p className="text-cuerpo">{lineaDeAfirmaciones(comun.afirmaciones)}</p>
        {comun.autoresEnComun.length > 0 ? (
          <div className="grid gap-1">
            <p className="text-meta font-semibold text-apagado">Personas que hablan de más de uno de estos temas</p>
            <ul className="flex flex-wrap gap-x-4 gap-y-1">
              {comun.autoresEnComun.map((nombre) => (
                <li key={nombre} className="text-cuerpo">
                  {nombre}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
      {comun.avisos.length > 0 ? (
        <Bloque tipo="aviso">
          <ul aria-label="Avisos sobre el respaldo" className="grid gap-1">
            {comun.avisos.map((aviso) => (
              <li key={aviso}>{aviso}</li>
            ))}
          </ul>
        </Bloque>
      ) : null}
    </Seccion>
  )
}
