import Link from "next/link"
import { clasesDeBoton } from "@/components/ui/clases-de-boton"
import { subidoHace, ZONA_DE_LA_BIBLIOTECA } from "@/lib/dominio/biblioteca/fechas"
import { RUTA_DE_BUSCAR } from "@/lib/dominio/buscador"
import {
  ideasEnPalabras,
  type ResumenDeColeccion,
  rutaDeColeccion,
  TEXTOS_DE_COLECCIONES as T,
} from "@/lib/dominio/colecciones"
import { cn } from "@/lib/utils"

/**
 * «grilla»: alone on its page, raised tiles that fill the width from md (a lone narrow column wasted a computer's
 * screen). «columna»: beside an open collection, a sunken track whose open one is raised, like the tabs.
 */
type Disposicion = "grilla" | "columna"

const LISTA: Record<Disposicion, string> = {
  grilla: "grid gap-3 md:grid-cols-[repeat(auto-fill,minmax(18rem,1fr))]",
  columna: "grid gap-1 rounded-panel bg-piedra-honda p-1 shadow-hundido",
}

const FILA = "grid gap-1 rounded-panel p-4 text-tinta transition-shadow duration-[var(--dur-corta)] ease-salida"

function clasesDeFila(disposicion: Disposicion, abierta: boolean): string {
  if (disposicion === "grilla") return cn(FILA, "h-full bg-piedra shadow-relieve active:shadow-hundido")
  return cn(FILA, abierta ? "bg-piedra shadow-relieve" : "hover:bg-piedra")
}

/** Name, count and last change, newest change first (the read already orders them). */
export function ListaDeColecciones({
  colecciones,
  actual,
  ahora,
  disposicion,
}: {
  colecciones: readonly ResumenDeColeccion[]
  actual: string | null
  ahora: number
  disposicion: Disposicion
}) {
  if (colecciones.length === 0)
    return (
      <Link href={RUTA_DE_BUSCAR} className={cn(clasesDeBoton({ variante: "callado" }), "w-fit")}>
        {T.vacia}
      </Link>
    )
  const lista = (
    <ul className={LISTA[disposicion]}>
      {colecciones.map((coleccion) => {
        const abierta = coleccion.id === actual
        return (
          <li key={coleccion.id} className="grid">
            <Link
              href={rutaDeColeccion(coleccion.id)}
              // The Biblioteca's tab is already the "page": this row is the current item of the list.
              aria-current={abierta ? "true" : undefined}
              className={clasesDeFila(disposicion, abierta)}
            >
              <span className="text-cuerpo font-semibold break-words">{coleccion.nombre}</span>
              <span className="text-meta text-apagado">
                {ideasEnPalabras(coleccion.ideas)} · {subidoHace(coleccion.actualizadaEn, ahora, ZONA_DE_LA_BIBLIOTECA)}
              </span>
            </Link>
          </li>
        )
      })}
    </ul>
  )
  // Alone on its page the tab already says «Colecciones»; beside a collection the list is a way between them.
  return disposicion === "columna" ? <nav aria-label={T.colecciones}>{lista}</nav> : lista
}
