import { RefrescoAutomatico } from "@/components/refresco-automatico"
import { Volver } from "@/components/ui/volver"
import { listarLotes } from "@/lib/datos/lotes"
import { REFRESCO_DE_LA_BIBLIOTECA_MS } from "@/lib/dominio/biblioteca/estado"
import { estaEnMarcha } from "@/lib/dominio/lotes/estado"
import { exigirConi } from "@/lib/sesion/coni"
import { ListaDeCarpetas } from "./lista-de-carpetas"

/** Biblioteca › Carpetas (8a-2): her folders, newest first. */
export default async function Carpetas() {
  const { db } = await exigirConi()
  const carpetas = await listarLotes(db)
  return (
    <div className="grid gap-5">
      <RefrescoAutomatico
        activo={carpetas.some(({ estado }) => estaEnMarcha(estado))}
        cadaMs={REFRESCO_DE_LA_BIBLIOTECA_MS}
      />
      <Volver href="/biblioteca">Materiales</Volver>
      <h1 className="text-pantalla">Carpetas</h1>
      <ListaDeCarpetas carpetas={carpetas} ahora={Date.now()} />
    </div>
  )
}
