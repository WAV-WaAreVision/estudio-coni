import { Suspense } from "react"
import { leerPerilla } from "@/lib/buscador/buscar"
import { listarAutores } from "@/lib/datos/biblioteca"
import { leerPilares } from "@/lib/datos/pilares"
import { leerCatalogoDeEtiquetas } from "@/lib/datos/vocabulario"
import { opcionesDeFiltros } from "@/lib/dominio/buscador"
import { pilaresDeRedes } from "@/lib/dominio/pilares"
import { exigirConi } from "@/lib/sesion/coni"
import { NavDeBiblioteca } from "../nav-de-biblioteca"
import { BuscadorDeIdeas } from "./buscador-de-ideas"

/** Biblioteca › Buscar (changes 1-A and 1-B): the options of the filters and the saved slider; the client runs the searches. */
export default async function Buscar() {
  const { db } = await exigirConi()
  const [catalogo, pilares, autores, perilla] = await Promise.all([
    leerCatalogoDeEtiquetas(db),
    leerPilares(db),
    listarAutores(db),
    leerPerilla(db),
  ])
  return (
    <div className="grid gap-5">
      <h1 className="text-pantalla">Biblioteca</h1>
      <NavDeBiblioteca actual="buscar" />
      {/* useSearchParams in a client component needs a boundary of its own. */}
      <Suspense fallback={null}>
        <BuscadorDeIdeas opciones={opcionesDeFiltros(catalogo, pilaresDeRedes(pilares), autores)} perilla={perilla} />
      </Suspense>
    </div>
  )
}
