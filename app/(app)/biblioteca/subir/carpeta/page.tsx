import { notFound } from "next/navigation"
import { listarAutores, listarFuentes } from "@/lib/datos/biblioteca"
import { leerPausasAbiertas } from "@/lib/datos/pausas"
import { carpetaAbierta } from "@/lib/dominio/material-de-lote/abierto"
import { textoDePausaDeBiblioteca } from "@/lib/dominio/pausas"
import { leerTarifasDeLote } from "@/lib/ingesta/tarifas-de-lote"
import { leerPresupuestoDelMes } from "@/lib/presupuesto/leer"
import { exigirConi } from "@/lib/sesion/coni"
import { SubirCarpeta } from "./subir-carpeta"

export default async function Carpeta() {
  if (!carpetaAbierta()) notFound()
  const { db } = await exigirConi()
  const [autores, fuentes, pausas, tarifas, presupuesto] = await Promise.all([
    listarAutores(db),
    listarFuentes(db),
    leerPausasAbiertas(db),
    leerTarifasDeLote(db),
    leerPresupuestoDelMes(db, Date.now()),
  ])
  return (
    <SubirCarpeta
      autores={autores}
      fuentes={fuentes}
      pausa={textoDePausaDeBiblioteca(pausas)}
      tarifas={tarifas}
      quedaUsd={Math.max(0, presupuesto.limite - presupuesto.usado)}
    />
  )
}
