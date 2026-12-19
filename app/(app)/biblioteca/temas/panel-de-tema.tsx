import Link from "next/link"
import { clasesDeBoton } from "@/components/ui/clases-de-boton"
import { cuentasDeTema } from "@/lib/dominio/biblioteca/cuentas"
import { type FiltrosDeTemas, hrefDeTemas } from "@/lib/dominio/biblioteca/fila-de-temas"
import { hrefDeTema } from "@/lib/dominio/biblioteca/filtros-de-temas"
import type { TemaResumido } from "@/lib/dominio/biblioteca/temas"
import type { Calificacion } from "@/lib/dominio/interes"
import type { Adivinanza } from "@/lib/dominio/interes-adivinado"
import type { Peso } from "@/lib/dominio/interes-con-peso"
import { AnclaDelTema } from "./ancla-del-tema"
import { CalificarInteres } from "./calificar-interes"
import { Insignias } from "./insignias"

/**
 * The computer's side panel of a topic, built from the list already read (D4); closing keeps the filters. It rates her
 * interest at every desktop width (change 3a): the table's own column shows only from xl.
 */
export function PanelDeTema({
  tema,
  filtros,
  calificacion,
  adivinanza = null,
  peso = null,
  anclasEnRed = 0,
  ahora = Date.now(),
}: {
  tema: TemaResumido
  filtros: FiltrosDeTemas
  calificacion: Calificacion | null
  /** Change 3b: the guess in `filtros.red`, with «Sin adivinar» too. */
  adivinanza?: Adivinanza | null
  /** Change 3c: the weight in `filtros.red`; null when unrated there or unread. */
  peso?: Peso | null
  /** Anchors that apply in `filtros.red`, for the limit. */
  anclasEnRed?: number
  /** The server's clock at render. */
  ahora?: number
}) {
  return (
    <section aria-labelledby="panel-titulo" className="grid gap-6 rounded-panel bg-piedra-alta p-5">
      <h2 id="panel-titulo" tabIndex={-1} className="text-pieza text-balance">
        {tema.nombre}
      </h2>
      {tema.descripcion ? <p className="text-cuerpo">{tema.descripcion}</p> : null}
      <p className="text-meta text-apagado">{cuentasDeTema(tema)}</p>
      <Insignias tema={tema} />
      <CalificarInteres
        key={`${tema.id}:${filtros.red}`}
        temaId={tema.id}
        red={filtros.red}
        calificacion={calificacion}
        conFecha
        adivinanza={adivinanza}
        adivinanzaCompleta
      />
      <AnclaDelTema
        key={`ancla:${tema.id}:${filtros.red}`}
        temaId={tema.id}
        red={filtros.red}
        peso={peso}
        anclasEnRed={anclasEnRed}
        ahora={ahora}
      />
      <Link href={hrefDeTema(tema.id)} className={clasesDeBoton({ variante: "callado" })}>
        Ver sus ideas
      </Link>
      <Link
        href={hrefDeTemas(filtros)}
        scroll={false}
        data-cierra-panel={tema.id}
        className={clasesDeBoton({ variante: "callado" })}
      >
        Cerrar el panel
      </Link>
    </section>
  )
}
