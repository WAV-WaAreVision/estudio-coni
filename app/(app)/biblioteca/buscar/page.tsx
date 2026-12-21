import { Suspense } from "react"
import { listarAutores } from "@/lib/datos/biblioteca"
import { leerPilares } from "@/lib/datos/pilares"
import { leerCatalogoDeEtiquetas } from "@/lib/datos/vocabulario"
import { opcionesDeFiltros } from "@/lib/dominio/buscador"
import { pilaresDeRedes } from "@/lib/dominio/pilares"
import { exigirConi } from "@/lib/sesion/coni"
import { NavDeBiblioteca } from "../nav-de-biblioteca"
import { BuscadorDeIdeas } from "./buscador-de-ideas"

/** Biblioteca › Buscar (change 1-A): the options of the filters; the client runs the searches. */
export default async function Buscar() {
  const { db } = await exigirConi()
  const [catalogo, pilares, autores] = await Promise.all([
    leerCatalogoDeEtiquetas(db),
    leerPilares(db),
    listarAutores(db),
  ])
  return (
    <div className="grid gap-5">
      <h1 className="text-pantalla">Biblioteca</h1>
      <NavDeBiblioteca actual="buscar" />
      {/* useSearchParams in a client component needs a boundary of its own. */}
      <Suspense fallback={null}>
        <BuscadorDeIdeas opciones={opcionesDeFiltros(catalogo, pilaresDeRedes(pilares), autores)} />
      </Suspense>
    </div>
  )
}
