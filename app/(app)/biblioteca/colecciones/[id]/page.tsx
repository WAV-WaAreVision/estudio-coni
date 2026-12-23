import { notFound } from "next/navigation"
import { z } from "zod"
import { Volver } from "@/components/ui/volver"
import { leerColeccion, listarColecciones } from "@/lib/datos/colecciones"
import { RUTA_DE_COLECCIONES, TEXTOS_DE_COLECCIONES as T } from "@/lib/dominio/colecciones"
import { exigirConi } from "@/lib/sesion/coni"
import { NavDeBiblioteca } from "../../nav-de-biblioteca"
import { ColeccionAbierta } from "../detalle-de-coleccion"
import { ListaDeColecciones } from "../lista-de-colecciones"

/** One collection: beside the list from lg, alone with a way back below it (deviation 10). */
export default async function PaginaDeColeccion({ params }: { params: Promise<{ id: string }> }) {
  const [{ db }, { id }] = await Promise.all([exigirConi(), params])
  const valido = z.uuid().safeParse(id)
  if (!valido.success) notFound()
  const [colecciones, coleccion] = await Promise.all([listarColecciones(db), leerColeccion(db, valido.data)])
  if (!coleccion) notFound()
  return (
    <div className="grid gap-5">
      <h1 className="text-pantalla">Biblioteca</h1>
      <NavDeBiblioteca actual="colecciones" />
      <div className="grid gap-6 lg:grid-cols-[18rem_minmax(0,1fr)] lg:items-start lg:gap-8">
        <div className="hidden lg:sticky lg:top-24 lg:block lg:-m-3 lg:max-h-[calc(100dvh-7rem)] lg:overflow-y-auto lg:p-3">
          <ListaDeColecciones
            colecciones={colecciones}
            actual={coleccion.id}
            ahora={Date.now()}
            disposicion="columna"
          />
        </div>
        <div className="grid min-w-0 gap-4">
          <div className="lg:hidden">
            <Volver href={RUTA_DE_COLECCIONES}>{T.colecciones}</Volver>
          </div>
          <ColeccionAbierta coleccion={coleccion} />
        </div>
      </div>
    </div>
  )
}
