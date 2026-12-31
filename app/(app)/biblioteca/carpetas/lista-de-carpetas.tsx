import Link from "next/link"
import { clasesDeBoton } from "@/components/ui/clases-de-boton"
import type { LoteDeLista } from "@/lib/datos/lotes"
import { subidoHace, ZONA_DE_LA_BIBLIOTECA } from "@/lib/dominio/biblioteca/fechas"
import { rutaDeCarpeta } from "@/lib/dominio/lotes/estado"
import { avanceEnPalabras, tituloDeCarpeta } from "@/lib/dominio/lotes/palabras"
import { EstadoDeCarpeta } from "./estado-de-carpeta"

/** Raised tiles that fill the width of a computer, as the collections do. */
export function ListaDeCarpetas({ carpetas, ahora }: { carpetas: readonly LoteDeLista[]; ahora: number }) {
  if (carpetas.length === 0)
    return (
      <div className="grid justify-items-start gap-3">
        <p className="text-cuerpo text-apagado">Aún no has subido una carpeta.</p>
        <Link
          href="/biblioteca/subir/carpeta"
          className={clasesDeBoton({ variante: "secundario", tamano: "chico", className: "w-fit" })}
        >
          Subir una carpeta
        </Link>
      </div>
    )
  return (
    <ul className="grid gap-3 md:grid-cols-[repeat(auto-fill,minmax(18rem,1fr))]">
      {carpetas.map(({ id, autor, creado_en, estado, avance }) => (
        <li key={id} className="grid">
          <Link
            href={rutaDeCarpeta(id)}
            className="grid h-full content-start gap-2 rounded-panel bg-piedra p-4 text-tinta shadow-relieve transition-shadow duration-[var(--dur-corta)] ease-salida active:shadow-hundido"
          >
            <span className="text-cuerpo font-semibold break-words">{tituloDeCarpeta(autor)}</span>
            <span className="text-meta text-apagado tabular-nums">{avanceEnPalabras(avance)}</span>
            <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <EstadoDeCarpeta estado={estado} />
              <span data-snapshot="varia" className="text-meta text-apagado">
                {subidoHace(creado_en, ahora, ZONA_DE_LA_BIBLIOTECA)}
              </span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  )
}
