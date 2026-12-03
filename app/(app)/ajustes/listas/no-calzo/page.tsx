import { Volver } from "@/components/ui/volver"
import { leerNoCalzo, leerRevisionesDeBorradores } from "@/lib/datos/listas"
import { leerCatalogoDeEtiquetas } from "@/lib/datos/vocabulario"
import {
  agruparNoCalzo,
  opcionesDeLista,
  RUTA_DE_LISTAS,
  resumenDeListas,
  revisionDeBorrador,
  TEXTOS_DE_LISTAS,
} from "@/lib/dominio/listas"
import { exigirConi } from "@/lib/sesion/coni"
import { ListasEnColumnas } from "../columnas"
import { NavDeListas } from "../nav-de-listas"
import { GrupoQueNoCalzo } from "./grupo-que-no-calzo"

/** Spec 6d: the suggested-terms inbox. The otro and otra marks Coni has not decided, by list and network. */
export default async function NoCalzo() {
  const { db } = await exigirConi()
  // One read of the marks and one of the drafts feed the navigation and every group.
  const [filas, revisiones, catalogo] = await Promise.all([
    leerNoCalzo(db),
    leerRevisionesDeBorradores(db),
    leerCatalogoDeEtiquetas(db),
  ])
  const grupos = agruparNoCalzo(filas)
  return (
    <div>
      <Volver href={RUTA_DE_LISTAS}>{TEXTOS_DE_LISTAS.listas}</Volver>
      <h1 className="mt-5 text-pantalla text-balance">{TEXTOS_DE_LISTAS.noCalzo}</h1>
      <p className="mt-1.5 text-meta text-apagado md:max-w-[42rem]">{TEXTOS_DE_LISTAS.introNoCalzo}</p>
      <ListasEnColumnas
        nav={<NavDeListas resumen={resumenDeListas(revisiones, filas.length)} activa="no-calzo" />}
        navEnCelular={false}
      >
        {grupos.length === 0 ? (
          <p className="text-cuerpo text-apagado">{TEXTOS_DE_LISTAS.noCalzoVacio}</p>
        ) : (
          grupos.map((grupo) => (
            <GrupoQueNoCalzo
              key={grupo.lista.clave}
              grupo={grupo}
              opciones={opcionesDeLista(catalogo, grupo.lista)}
              // «Crear valor» edits the list's draft: it sends the draft it was shown, so a changed one is refused.
              revision={revisionDeBorrador(revisiones, grupo.lista.clave)}
            />
          ))
        )}
      </ListasEnColumnas>
    </div>
  )
}
