import Link from "next/link"
import { clasesDeBoton } from "@/components/ui/clases-de-boton"
import { hrefDeAfirmacion } from "@/lib/dominio/biblioteca/etiquetas-de-afirmacion"
import { hrefDeIdeaEnMaterial, RUTA_DE_BUSCAR, TEXTOS_DEL_BUSCADOR as TB } from "@/lib/dominio/buscador"
import {
  type DetalleDeColeccion,
  type IdeaGuardada,
  rutaParaCombinar,
  TEXTOS_DE_COLECCIONES as T,
} from "@/lib/dominio/colecciones"
import { cn } from "@/lib/utils"
import { BorrarColeccion, QuitarDeColeccion, RenombrarColeccion } from "./gestion-de-coleccion"

/** One collection: its name with rename and delete, then its ideas newest first, drawn like Buscar's cards. */
export function ColeccionAbierta({ coleccion }: { coleccion: DetalleDeColeccion }) {
  return (
    <section aria-labelledby="coleccion-abierta" className="grid gap-5">
      <div className="grid gap-3">
        <h2 id="coleccion-abierta" className="text-pieza break-words">
          {coleccion.nombre}
        </h2>
        <div className="flex flex-wrap items-start gap-3">
          <RenombrarColeccion coleccionId={coleccion.id} nombre={coleccion.nombre} />
          <BorrarColeccion coleccionId={coleccion.id} nombre={coleccion.nombre} />
        </div>
      </div>
      {coleccion.ideas.length === 0 ? (
        <Link href={RUTA_DE_BUSCAR} className={cn(clasesDeBoton({ variante: "callado" }), "w-fit")}>
          {T.vacia}
        </Link>
      ) : (
        <ol className="grid gap-4 xl:grid-cols-2">
          {coleccion.ideas.map((idea) => (
            <li key={idea.afirmacionId} className="grid">
              <TarjetaGuardada coleccionId={coleccion.id} idea={idea} />
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}

function TarjetaGuardada({ coleccionId, idea }: { coleccionId: string; idea: IdeaGuardada }) {
  const origen = [idea.materialTitulo ?? TB.sinTitulo, idea.autorNombre ?? TB.sinAutor, idea.temaNombre ?? TB.sinTema]
  const combinar = rutaParaCombinar({ temaPuenteId: idea.temaPuente?.id ?? null, temaId: idea.temaId })
  return (
    <article className="grid content-start gap-3 rounded-panel bg-piedra p-4 shadow-relieve">
      <Link
        href={hrefDeAfirmacion(idea.afirmacionId)}
        className="text-cuerpo font-semibold text-tinta underline-offset-4 hover:underline"
      >
        {idea.texto}
      </Link>
      <p className="text-meta text-apagado">{origen.join(" · ")}</p>
      {idea.oculta ? (
        <p className="text-meta">
          <span className="rounded-casilla bg-piedra-honda px-2.5 py-1 font-semibold text-tinta">{TB.oculta}</span>
        </p>
      ) : null}
      <Link
        href={hrefDeIdeaEnMaterial(idea.materialId, idea.afirmacionId)}
        className={clasesDeBoton({ variante: "callado" })}
      >
        {TB.verEnElMaterial}
      </Link>
      {combinar ? (
        <Link href={combinar} className={clasesDeBoton({ variante: "callado" })}>
          {T.combinarEnElTaller}
        </Link>
      ) : null}
      <QuitarDeColeccion coleccionId={coleccionId} afirmacionId={idea.afirmacionId} />
    </article>
  )
}
