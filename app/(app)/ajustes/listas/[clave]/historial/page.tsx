import { notFound } from "next/navigation"
import { Volver } from "@/components/ui/volver"
import { leerLista, leerResumenDeListas } from "@/lib/datos/listas"
import { ZONA_DE_LA_BIBLIOTECA } from "@/lib/dominio/biblioteca/fechas"
import {
  lineaDeVersion,
  lineasAlVolver,
  listaDeClave,
  nombreDeLista,
  rutaDeLista,
  TEXTOS_DE_LISTAS,
  tituloDeHistorial,
} from "@/lib/dominio/listas"
import { exigirConi } from "@/lib/sesion/coni"
import { ListasEnColumnas } from "../../columnas"
import { NavDeListas } from "../../nav-de-listas"
import { VolverAVersion } from "./volver-a-version"

/** Spec 6d: a list's versions with date, motivo and who published, newest first; an older one can come back. */
export default async function HistorialDeLista({ params }: { params: Promise<{ clave: string }> }) {
  const [{ db }, { clave }] = await Promise.all([exigirConi(), params])
  const lista = listaDeClave(clave)
  if (!lista) notFound()
  const [leida, resumen] = await Promise.all([leerLista(db, lista), leerResumenDeListas(db)])
  const nombre = nombreDeLista(lista)
  return (
    <div>
      <Volver href={rutaDeLista(lista.clave)}>{nombre}</Volver>
      <h1 className="mt-5 text-pantalla text-balance">{tituloDeHistorial(nombre)}</h1>
      <ListasEnColumnas nav={<NavDeListas resumen={resumen} activa={lista.clave} />} navEnCelular={false}>
        {leida.borrador ? <p className="text-meta text-apagado">{TEXTOS_DE_LISTAS.hayBorrador}</p> : null}
        <ol className="grid gap-3">
          {[leida.vigente, ...leida.anteriores].map((version) => (
            <li key={version.id} className="grid gap-2 rounded-panel bg-piedra-alta p-4">
              <p className="text-meta text-apagado">{lineaDeVersion(version, ZONA_DE_LA_BIBLIOTECA)}</p>
              <p className="text-cuerpo text-tinta">{version.motivo}</p>
              {version.estado === "vigente" ? (
                <p className="text-meta font-semibold text-tinta">{TEXTOS_DE_LISTAS.vigente}</p>
              ) : leida.borrador ? null : (
                <VolverAVersion
                  clave={lista.clave}
                  versionId={version.id}
                  lineas={lineasAlVolver(leida.vigente.valores, version.valores)}
                />
              )}
            </li>
          ))}
        </ol>
      </ListasEnColumnas>
    </div>
  )
}
