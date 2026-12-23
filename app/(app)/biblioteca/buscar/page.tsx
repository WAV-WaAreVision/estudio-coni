import { Suspense } from "react"
import { leerPerilla } from "@/lib/buscador/buscar"
import { listarAutores } from "@/lib/datos/biblioteca"
import { listarColecciones } from "@/lib/datos/colecciones"
import { leerPilares } from "@/lib/datos/pilares"
import { leerCatalogoDeEtiquetas } from "@/lib/datos/vocabulario"
import { opcionesDeFiltros } from "@/lib/dominio/buscador"
import type { ColeccionBreve } from "@/lib/dominio/colecciones"
import { pilaresDeRedes } from "@/lib/dominio/pilares"
import { exigirConi } from "@/lib/sesion/coni"
import { NavDeBiblioteca } from "../nav-de-biblioteca"
import { BuscadorDeIdeas } from "./buscador-de-ideas"

/** Saving is secondary to searching: a failed read leaves the picker with only «Nueva colección», logged for WAV. */
async function coleccionesParaGuardar(db: Parameters<typeof listarColecciones>[0]): Promise<ColeccionBreve[]> {
  try {
    return (await listarColecciones(db)).map(({ id, nombre }) => ({ id, nombre }))
  } catch (error) {
    console.error("No pude leer las colecciones para Buscar", error)
    return []
  }
}

/** Biblioteca › Buscar (changes 1-A, 1-B and 1-C): the options of the filters, the saved slider and her collections; the client runs the searches. */
export default async function Buscar() {
  const { db } = await exigirConi()
  const [catalogo, pilares, autores, perilla, colecciones] = await Promise.all([
    leerCatalogoDeEtiquetas(db),
    leerPilares(db),
    listarAutores(db),
    leerPerilla(db),
    coleccionesParaGuardar(db),
  ])
  return (
    <div className="grid gap-5">
      <h1 className="text-pantalla">Biblioteca</h1>
      <NavDeBiblioteca actual="buscar" />
      {/* useSearchParams in a client component needs a boundary of its own. */}
      <Suspense fallback={null}>
        <BuscadorDeIdeas
          colecciones={colecciones}
          opciones={opcionesDeFiltros(catalogo, pilaresDeRedes(pilares), autores)}
          perilla={perilla}
        />
      </Suspense>
    </div>
  )
}
