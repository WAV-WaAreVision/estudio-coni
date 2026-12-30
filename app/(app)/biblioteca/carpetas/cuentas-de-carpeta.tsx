import { Panel } from "@/components/ui/panel"
import type { Avance } from "@/lib/dominio/lotes/estado"
import { sinPartirMontos, textoDeGasto } from "@/lib/dominio/lotes/palabras"

interface Propiedades {
  avance: Avance
  gastado: number
  estimado: { min: number; max: number }
  /** What is not among the materials: how many were already there, how many could not go up. */
  notas: readonly string[]
}

/** How far the folder got and what it cost, as rows of a label and its figure. */
export function CuentasDeCarpeta({ avance, gastado, estimado, notas }: Propiedades) {
  const cuentas = [
    { nombre: "Listos", valor: `${avance.listos} de ${avance.total}` },
    { nombre: "En proceso", valor: avance.enProceso },
    { nombre: "En espera", valor: avance.enEspera },
    { nombre: "Con problemas", valor: avance.conProblemas },
  ].filter(({ nombre, valor }) => nombre === "Listos" || valor !== 0)
  return (
    <Panel className="grid gap-4">
      <dl className="grid">
        {cuentas.map(({ nombre, valor }) => (
          <div
            key={nombre}
            className="flex items-baseline justify-between gap-4 border-b border-hilo py-2 first:pt-0 last:border-b-0 last:pb-0"
          >
            <dt className="text-cuerpo text-apagado">{nombre}</dt>
            <dd className="text-cuerpo font-semibold tabular-nums">{valor}</dd>
          </div>
        ))}
      </dl>
      <div className="grid gap-1 text-meta text-apagado">
        <p className="tabular-nums">{sinPartirMontos(textoDeGasto({ gastado, ...estimado }))}</p>
        {notas.map((nota) => (
          <p key={nota}>{nota}</p>
        ))}
      </div>
    </Panel>
  )
}
