import { Plus, X } from "@phosphor-icons/react/dist/ssr"
import Link from "next/link"
import { clasesDeBoton } from "@/components/ui/clases-de-boton"
import { ICONO } from "@/components/ui/icono"
import type { TemaParaElegir } from "@/lib/datos/taller"
import { type EntradaDelTaller, MAXIMO_DE_TEMAS, RUTA_DEL_TALLER } from "@/lib/dominio/taller/seleccion"
import { Campo, CLASES_DE_CAMPO } from "../campo"

/** The origin's parameters, carried through every link and the search so the picking does not lose it. */
function parametrosDeOrigen(origen: { entrada: EntradaDelTaller; ideaOrigen: string | null }): [string, string][] {
  if (origen.entrada === "idea" && origen.ideaOrigen !== null) return [["idea", origen.ideaOrigen]]
  if (origen.entrada === "temas" || origen.entrada === "buscador") return [["desde", origen.entrada]]
  return []
}

function direccion(temas: readonly string[], parametros: [string, string][]): string {
  const partes = [...(temas.length > 0 ? [`temas=${temas.join(",")}`] : []), ...parametros.map(([k, v]) => `${k}=${v}`)]
  return partes.length === 0 ? RUTA_DEL_TALLER : `${RUTA_DEL_TALLER}?${partes.join("&")}`
}

/**
 * Links and a GET form only: picking a topic changes the address, so the back button undoes it. The attached
 * suggestion rides along too: a third topic keeps it (spec amendment 8), and removing one of its two topics drops it
 * on the next page, where it no longer fits.
 */
export function SeleccionDeTemas(props: {
  elegidos: readonly { id: string; nombre: string }[]
  disponibles: readonly TemaParaElegir[]
  busqueda: string
  origen: { entrada: EntradaDelTaller; ideaOrigen: string | null }
  sugerencia: string | null
}) {
  const ids = props.elegidos.map((t) => t.id)
  const sugerencia: [string, string][] = props.sugerencia ? [["sugerencia", props.sugerencia]] : []
  const parametros = [...parametrosDeOrigen(props.origen), ...sugerencia]
  const otros = props.disponibles.filter((t) => !ids.includes(t.id))
  return (
    <div className="grid gap-4">
      {props.elegidos.length > 0 ? (
        <ul aria-label="Temas elegidos" className="flex flex-wrap gap-2">
          {props.elegidos.map((t) => (
            <li key={t.id} className="flex items-center gap-1 rounded-control bg-piedra py-1 pr-1 pl-4 shadow-relieve">
              <span className="text-cuerpo font-semibold">{t.nombre}</span>
              <Link
                href={direccion(
                  ids.filter((id) => id !== t.id),
                  parametros,
                )}
                className="grid size-objetivo place-items-center rounded-control text-apagado active:opacity-70"
                aria-label={`Quitar ${t.nombre}`}
              >
                <X aria-hidden="true" size={ICONO.chico} />
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
      {ids.length >= MAXIMO_DE_TEMAS ? (
        <p className="text-meta text-apagado">Ya elegiste tres temas, el máximo.</p>
      ) : (
        <>
          <search>
            <form method="get" action={RUTA_DEL_TALLER} className="grid gap-2">
              {ids.length > 0 ? <input type="hidden" name="temas" value={ids.join(",")} /> : null}
              {parametros.map(([nombre, valor]) => (
                <input key={nombre} type="hidden" name={nombre} value={valor} />
              ))}
              <Campo id="buscar-tema" etiqueta="Buscar entre tus temas">
                <div className="flex gap-2">
                  <input
                    id="buscar-tema"
                    type="search"
                    name="buscar"
                    defaultValue={props.busqueda}
                    className={CLASES_DE_CAMPO}
                  />
                  <button type="submit" className={clasesDeBoton({ variante: "secundario", tamano: "chico" })}>
                    Buscar
                  </button>
                </div>
              </Campo>
            </form>
          </search>
          {otros.length > 0 ? (
            <ul aria-label="Tus temas" className="grid gap-2 lg:grid-cols-2">
              {otros.map((t) => (
                <li key={t.id} className="min-w-0">
                  <Link
                    href={direccion([...ids, t.id], parametros)}
                    className={clasesDeBoton({ variante: "secundario", tamano: "chico", className: "w-full" })}
                  >
                    <span className="min-w-0 break-words">{t.nombre}</span>
                    <Plus aria-hidden="true" size={ICONO.chico} className="shrink-0" />
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-cuerpo text-apagado">
              {props.busqueda ? "Ningún tema coincide con esa búsqueda." : "Todavía no tienes temas."}
            </p>
          )}
        </>
      )}
    </div>
  )
}
