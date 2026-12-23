import { listarColecciones } from "@/lib/datos/colecciones"
import { exigirConi } from "@/lib/sesion/coni"
import { NavDeBiblioteca } from "../nav-de-biblioteca"
import { ListaDeColecciones } from "./lista-de-colecciones"

/** Biblioteca › Colecciones (change 1-C): her collections across the width; one opens beside the list from lg. */
export default async function Colecciones() {
  const { db } = await exigirConi()
  const colecciones = await listarColecciones(db)
  return (
    <div className="grid gap-5">
      <h1 className="text-pantalla">Biblioteca</h1>
      <NavDeBiblioteca actual="colecciones" />
      <ListaDeColecciones colecciones={colecciones} actual={null} ahora={Date.now()} disposicion="grilla" />
    </div>
  )
}
