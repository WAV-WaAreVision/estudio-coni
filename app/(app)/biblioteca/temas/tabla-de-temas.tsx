import Link from "next/link"
import { type FiltrosDeTemas, hrefDeTemas } from "@/lib/dominio/biblioteca/fila-de-temas"
import { PALABRAS } from "@/lib/dominio/biblioteca/palabras"
import type { TemaResumido } from "@/lib/dominio/biblioteca/temas"
import { type Calificacion, NOMBRE_DE_NIVEL } from "@/lib/dominio/interes"
import type { Adivinanza } from "@/lib/dominio/interes-adivinado"
import type { Peso } from "@/lib/dominio/interes-con-peso"
import { cn } from "@/lib/utils"
import { CalificarInteres } from "./calificar-interes"
import { Insignias } from "./insignias"
import { MarcaDeTerritorioNuevo } from "./linea-de-adivinanza"
import { MarcaDePeso } from "./marca-de-peso"

const COLUMNAS = [
  { nombre: "Tema", ancho: undefined },
  { nombre: PALABRAS.afirmaciones, ancho: "w-[8rem]" },
  { nombre: "Autores", ancho: "w-[6.5rem]" },
] as const
const CELDA = "px-2 py-3 text-cuerpo"
// From xl only: at 768 and 1024 three buttons would leave the topic's name about 6rem; the side panel rates there.
const SOLO_ANCHO = "hidden xl:table-cell"

interface Propiedades {
  temas: TemaResumido[]
  filtros: FiltrosDeTemas
  seleccion: string | null
  /** Change 3a: her rating in `filtros.red`, by topic. */
  calificaciones: ReadonlyMap<string, Calificacion>
  /** Change 3b: the guess in `filtros.red` of the topics she has not rated there. */
  adivinanzas?: ReadonlyMap<string, Adivinanza>
  /** Change 3c: the weight in `filtros.red`, for «Anclado» or «Se apaga» under the name. */
  pesos?: ReadonlyMap<string, Peso>
}

/** A guessed level, muted: the row has no room for the reason, which the side panel says. */
function Probablemente({ adivinanza, className }: { adivinanza: Adivinanza; className?: string }) {
  if (adivinanza.motivo !== "adivinado" || !adivinanza.nivel) return null
  return (
    <span className={cn("text-meta text-apagado", className)}>Probablemente {NOMBRE_DE_NIVEL[adivinanza.nivel]}</span>
  )
}

/** The computer's topics: each row is a link to `?t=<id>` that keeps the filters, so Back closes the panel. */
export function TablaDeTemas({
  temas,
  filtros,
  seleccion,
  calificaciones,
  adivinanzas = new Map(),
  pesos = new Map(),
}: Propiedades) {
  return (
    <table className="w-full table-fixed border-collapse text-left">
      <caption className="sr-only">Temas</caption>
      <colgroup>
        {COLUMNAS.map((columna) => (
          <col key={columna.nombre} className={columna.ancho} />
        ))}
      </colgroup>
      <thead>
        <tr className="border-b border-tinta">
          {COLUMNAS.map((columna) => (
            <th key={columna.nombre} scope="col" className="px-2 py-2 text-meta font-medium text-apagado">
              {columna.nombre}
            </th>
          ))}
          {/* Its width lives on the th: a `col` cannot be hidden. */}
          <th scope="col" className={cn(SOLO_ANCHO, "w-[14rem] px-2 py-2 text-meta font-medium text-apagado")}>
            Interés
          </th>
        </tr>
      </thead>
      <tbody>
        {temas.map((tema) => {
          const elegido = tema.id === seleccion
          const calificacion = calificaciones.get(tema.id) ?? null
          const adivinanza = calificacion ? null : (adivinanzas.get(tema.id) ?? null)
          return (
            <tr key={tema.id} className={cn("border-b border-hilo", elegido && "bg-piedra-alta")}>
              <th scope="row" className={cn(CELDA, "px-3 font-semibold")}>
                {/* The grid lives inside the cell: a grid on the th itself would take it out of the table's layout. */}
                <div className="grid gap-1.5">
                  <Link
                    href={hrefDeTemas(filtros, tema.id)}
                    scroll={false}
                    aria-current={elegido ? "true" : undefined}
                    data-abre-panel={tema.id}
                    className="w-fit text-balance text-tinta underline-offset-4 hover:underline"
                  >
                    {tema.nombre}
                  </Link>
                  <Insignias tema={tema} />
                  <MarcaDePeso peso={pesos.get(tema.id)} />
                  {adivinanza?.territorioNuevo ? <MarcaDeTerritorioNuevo /> : null}
                  {calificacion ? (
                    <span className="text-meta text-apagado xl:hidden">
                      Interés: {NOMBRE_DE_NIVEL[calificacion.nivel]}
                    </span>
                  ) : adivinanza ? (
                    <Probablemente adivinanza={adivinanza} className="xl:hidden" />
                  ) : null}
                </div>
              </th>
              <td className={`${CELDA} tabular-nums`}>{tema.ideas}</td>
              <td className={`${CELDA} tabular-nums`}>{tema.autores}</td>
              <td className={cn(SOLO_ANCHO, "px-2 py-3")}>
                {adivinanza ? <Probablemente adivinanza={adivinanza} className="mb-1.5 block" /> : null}
                <CalificarInteres
                  key={`${tema.id}:${filtros.red}`}
                  temaId={tema.id}
                  red={filtros.red}
                  calificacion={calificacion}
                  nombreDelTema={tema.nombre}
                />
              </td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}
