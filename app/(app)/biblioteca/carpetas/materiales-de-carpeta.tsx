import { Clock } from "@phosphor-icons/react/dist/ssr"
import Link from "next/link"
import { Seccion } from "@/components/seccion"
import { PildoraDeEstado } from "@/components/ui/estado"
import { ICONO } from "@/components/ui/icono"
import type { MaterialDeLote } from "@/lib/datos/lotes"
import { separarParaConi } from "@/lib/diseno/para-coni"
import { MOTIVO_GENERICO } from "@/lib/dominio/biblioteca/estado"
import { etiquetaDeTipo } from "@/lib/dominio/biblioteca/modelo"
import { tieneProblema } from "@/lib/dominio/lotes/estado"
import { EstadoDeMaterial } from "../estado-de-material"

/** The folder's materials: the ones that need her first, the rest in the order they went up. */
export function MaterialesDeCarpeta({ materiales }: { materiales: readonly MaterialDeLote[] }) {
  const conProblemas = materiales.filter(tieneProblema)
  const resto = materiales.filter((material) => !tieneProblema(material))
  return (
    <>
      {conProblemas.length > 0 ? <Lista titulo="Con problemas" id="con-problemas" materiales={conProblemas} /> : null}
      {resto.length > 0 ? <Lista titulo="Materiales" id="materiales-de-carpeta" materiales={resto} /> : null}
    </>
  )
}

function Lista({ titulo, id, materiales }: { titulo: string; id: string; materiales: readonly MaterialDeLote[] }) {
  return (
    <Seccion titulo={titulo} id={id} cifra={materiales.length} espacio="ninguno">
      <ul className="grid">
        {materiales.map((material) => (
          <Fila key={material.id} material={material} />
        ))}
      </ul>
    </Seccion>
  )
}

function Fila({ material }: { material: MaterialDeLote }) {
  const enCola = material.estado === "procesando" && material.motivo_fallo === null && material.corrida_desde === null
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-hilo py-3 last:border-b-0">
      <div className="grid min-w-0 flex-[1_1_9rem]">
        <Link
          href={`/biblioteca/materiales/${material.id}`}
          className="flex min-h-objetivo items-center py-2.5 text-cuerpo font-semibold break-words text-tinta underline-offset-4 hover:underline"
        >
          {material.titulo ?? "Sin título"}
        </Link>
        <p className="-mt-1.5 text-meta text-apagado">{etiquetaDeTipo(material.tipo)}</p>
        {tieneProblema(material) ? (
          <p className="mt-1 text-meta text-tinta">
            {separarParaConi(material.motivo_fallo?.trim() || MOTIVO_GENERICO, MOTIVO_GENERICO).texto}
          </p>
        ) : null}
      </div>
      {enCola ? (
        <PildoraDeEstado
          tipo="neutro"
          icono={<Clock aria-hidden="true" size={ICONO.chico} weight="bold" className="shrink-0" />}
        >
          En espera
        </PildoraDeEstado>
      ) : (
        <EstadoDeMaterial material={material} />
      )}
    </li>
  )
}
