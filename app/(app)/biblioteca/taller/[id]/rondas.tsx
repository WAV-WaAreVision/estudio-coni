import { Seccion } from "@/components/seccion"
import { LineaDeEstado } from "@/components/ui/linea-de-estado"
import type { RondaDelTaller } from "@/lib/datos/taller"
import { BotonReintentar } from "./botones-de-ronda"
import { TarjetaDeOpcion } from "./tarjeta-de-opcion"

/** One paid round: writing, failed (with its reason and a retry) or ready (its options, two columns from md, three from xl). */
export function BloqueDeRonda({ ronda, bloqueo }: { ronda: RondaDelTaller; bloqueo: string | null }) {
  const titulo = ronda.numero === 1 ? "Opciones" : `Más opciones (${ronda.numero})`
  const reintentar = ronda.reintentable ? <BotonReintentar rondaId={ronda.id} bloqueo={bloqueo} /> : undefined
  return (
    <Seccion titulo={titulo} id={`ronda-${ronda.numero}`} espacio="ninguno">
      {ronda.estado === "pedida" || ronda.estado === "generando" ? (
        <LineaDeEstado
          tipo="neutro"
          titulo="Escribiendo opciones…"
          detalle="Suele tardar menos de dos minutos. Puedes salir y volver."
          accion={reintentar}
        />
      ) : null}
      {ronda.estado === "fallida" ? (
        <LineaDeEstado
          tipo="error"
          titulo={ronda.motivoFallo ?? "No pude escribir las opciones."}
          accion={reintentar}
        />
      ) : null}
      {ronda.estado === "lista" ? (
        <>
          {ronda.lineaDeRechazadas ? <p className="text-meta text-apagado">{ronda.lineaDeRechazadas}</p> : null}
          {ronda.opciones.length > 0 ? (
            <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {ronda.opciones.map((opcion) => (
                <li key={opcion.id} className="grid">
                  <TarjetaDeOpcion opcion={opcion} />
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-cuerpo text-apagado">Esta vez no quedó ninguna opción que pudiera mostrarte.</p>
          )}
        </>
      ) : null}
    </Seccion>
  )
}
