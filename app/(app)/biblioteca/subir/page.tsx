import Link from "next/link"
import { clasesDeBoton } from "@/components/ui/clases-de-boton"
import { listarAutores, listarFuentes } from "@/lib/datos/biblioteca"
import { leerPausasAbiertas } from "@/lib/datos/pausas"
import { carpetaAbierta } from "@/lib/dominio/material-de-lote/abierto"
import { textoDePausaDeBiblioteca } from "@/lib/dominio/pausas"
import { leerTarifasDeLote } from "@/lib/ingesta/tarifas-de-lote"
import { exigirConi } from "@/lib/sesion/coni"
import { FormularioDeSubida } from "./formulario-de-subida"

// Not a tab of the section: the Materiales header and its empty state link here. Loading, error and not-found are the
// section's own (batch 1). The way back lives in the form: it goes inactive while a file is uploading.
export default async function Subir() {
  const { db } = await exigirConi()
  const [autores, fuentes, pausas, tarifas] = await Promise.all([
    listarAutores(db),
    listarFuentes(db),
    leerPausasAbiertas(db),
    leerTarifasDeLote(db),
  ])
  return (
    <div className="grid w-full gap-6">
      <FormularioDeSubida
        autores={autores}
        fuentes={fuentes}
        tarifas={tarifas}
        pausa={textoDePausaDeBiblioteca(pausas)}
        encabezado={
          <div className="flex flex-wrap items-center justify-between gap-4">
            <h1 className="text-pantalla text-balance">Subir material</h1>
            {carpetaAbierta() ? (
              <Link
                href="/biblioteca/subir/carpeta"
                className={clasesDeBoton({ variante: "secundario", tamano: "chico", className: "w-fit" })}
              >
                Subir una carpeta
              </Link>
            ) : null}
          </div>
        }
      />
    </div>
  )
}
