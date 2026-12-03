import { CaretRight } from "@phosphor-icons/react/dist/ssr"
import Link from "next/link"
import { ICONO } from "@/components/ui/icono"
import {
  type ClaveDeLista,
  lineaDeNoCalzo,
  nombreDeLista,
  type ResumenDeListas,
  RUTA_DE_NO_CALZO,
  rutaDeLista,
  TEXTOS_DE_LISTAS,
} from "@/lib/dominio/listas"

const GRUPO = "divide-y divide-hilo rounded-panel bg-piedra px-[18px] shadow-relieve"

/** The eight lists and «Lo que no calzó» as rows that open them; the open one is the current page. */
export function NavDeListas({
  resumen,
  activa,
}: {
  resumen: ResumenDeListas
  activa: ClaveDeLista | "no-calzo" | null
}) {
  return (
    <div className="grid gap-4">
      <ul className={GRUPO}>
        {resumen.listas.map(({ lista, conBorrador }) => (
          <li key={lista.clave}>
            <FilaDeLista
              href={rutaDeLista(lista.clave)}
              activa={activa === lista.clave}
              nombre={nombreDeLista(lista)}
              detalle={conBorrador ? TEXTOS_DE_LISTAS.sinPublicar : null}
            />
          </li>
        ))}
      </ul>
      <ul className={GRUPO}>
        <li>
          <FilaDeLista
            href={RUTA_DE_NO_CALZO}
            activa={activa === "no-calzo"}
            nombre={TEXTOS_DE_LISTAS.noCalzo}
            detalle={lineaDeNoCalzo(resumen.noCalzo)}
          />
        </li>
      </ul>
    </div>
  )
}

function FilaDeLista({
  href,
  activa,
  nombre,
  detalle,
}: {
  href: string
  activa: boolean
  nombre: string
  detalle: string | null
}) {
  return (
    <Link
      href={href}
      aria-current={activa ? "page" : undefined}
      className="flex min-h-fila-baja items-center justify-between gap-3 py-2 text-cuerpo font-semibold text-tinta transition-colors duration-[var(--dur-corta)] active:bg-piedra-honda aria-[current=page]:font-bold motion-reduce:transition-none"
    >
      <span className="grid min-w-0">
        <span>{nombre}</span>
        {detalle ? <span className="text-meta font-medium text-apagado">{detalle}</span> : null}
      </span>
      <CaretRight aria-hidden="true" size={ICONO.medio} className="shrink-0 text-apagado" />
    </Link>
  )
}
