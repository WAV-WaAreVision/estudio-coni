import Link from "next/link"
import type { ReactNode } from "react"
import { Seccion } from "@/components/seccion"
import { MasOpciones } from "@/components/ui/mas-opciones"
import { hrefDeAutor } from "@/lib/dominio/biblioteca/autores"
import { hrefDeTema } from "@/lib/dominio/biblioteca/filtros-de-temas"
import { ideasEnPalabras } from "@/lib/dominio/colecciones"
import { SIN_AGRUPAR } from "@/lib/dominio/lotes/palabras"
import type { ResumenDeIdeas } from "@/lib/dominio/lotes/resumen"

const A_LA_VISTA = 8
const ENLACE = "inline-flex min-h-objetivo items-center font-semibold underline decoration-1 underline-offset-4"

/** What the folder left once it ended: its ideas by topic and by author. */
export function ResumenDeCarpeta({ resumen }: { resumen: ResumenDeIdeas }) {
  const { total, sinTema, temas, autores } = resumen
  const plegados = temas.slice(A_LA_VISTA)
  return (
    <Seccion titulo="Lo que dejó" id="resumen-de-carpeta" cifra={ideasEnPalabras(total)} espacio="ninguno">
      {total === 0 ? (
        <p className="text-cuerpo text-apagado">Esta carpeta no dejó ideas.</p>
      ) : (
        <div className="grid gap-6 lg:grid-cols-2 lg:gap-10">
          <div className="grid content-start gap-2">
            <h3 className="text-meta font-medium text-apagado">Por tema</h3>
            <Temas temas={temas.slice(0, A_LA_VISTA)} />
            {plegados.length > 0 ? (
              <MasOpciones
                forma="linea"
                titulo={plegados.length === 1 ? "Ver 1 tema más" : `Ver ${plegados.length} temas más`}
              >
                <Temas temas={plegados} />
              </MasOpciones>
            ) : null}
            {sinTema > 0 ? (
              <p className="text-meta text-apagado">{`${ideasEnPalabras(sinTema)} sin tema. ${SIN_AGRUPAR}`}</p>
            ) : null}
          </div>
          <div className="grid content-start gap-2">
            <h3 className="text-meta font-medium text-apagado">Por autor</h3>
            <ul className="grid">
              {autores.map(({ id, nombre, ideas }) => (
                <Fila key={id ?? "sin-autor"} ideas={ideas}>
                  {id === null ? (
                    <span className="inline-flex min-h-objetivo items-center">Autor por confirmar</span>
                  ) : (
                    <Link href={hrefDeAutor(id)} className={ENLACE}>
                      {nombre}
                    </Link>
                  )}
                </Fila>
              ))}
            </ul>
          </div>
        </div>
      )}
    </Seccion>
  )
}

function Temas({ temas }: { temas: ResumenDeIdeas["temas"] }) {
  return (
    <ul className="grid">
      {temas.map(({ id, nombre, ideas, nuevo }) => (
        <Fila key={id} ideas={ideas}>
          <Link href={hrefDeTema(id)} className={ENLACE}>
            {nombre}
          </Link>
          {nuevo ? <span className="text-meta text-apagado">Nuevo</span> : null}
        </Fila>
      ))}
    </ul>
  )
}

function Fila({ ideas, children }: { ideas: number; children: ReactNode }) {
  return (
    <li className="flex items-center justify-between gap-4 border-b border-hilo text-cuerpo last:border-b-0">
      <span className="flex min-w-0 flex-wrap items-center gap-x-3 break-words">{children}</span>
      <span className="shrink-0 text-meta text-apagado tabular-nums">{ideasEnPalabras(ideas)}</span>
    </li>
  )
}
