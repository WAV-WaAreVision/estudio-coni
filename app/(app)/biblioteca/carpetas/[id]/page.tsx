import { notFound } from "next/navigation"
import { z } from "zod"
import { RefrescoAutomatico } from "@/components/refresco-automatico"
import { LineaDeEstado } from "@/components/ui/linea-de-estado"
import { Volver } from "@/components/ui/volver"
import { leerLote } from "@/lib/datos/lotes"
import { leerPausasAbiertas } from "@/lib/datos/pausas"
import { REFRESCO_DE_LA_BIBLIOTECA_MS } from "@/lib/dominio/biblioteca/estado"
import { subidoHace, ZONA_DE_LA_BIBLIOTECA } from "@/lib/dominio/biblioteca/fechas"
import {
  contarAvance,
  contarPorBorrar,
  contarPorTerminar,
  estaEnMarcha,
  RUTA_DE_CARPETAS,
} from "@/lib/dominio/lotes/estado"
import { sinPartirMontos, textoDePausa, textoDeResumen, tituloDeCarpeta } from "@/lib/dominio/lotes/palabras"
import { resumirIdeas } from "@/lib/dominio/lotes/resumen"
import { textoDePausaDeBiblioteca } from "@/lib/dominio/pausas"
import { exigirConi } from "@/lib/sesion/coni"
import { AccionesDeCarpeta, ID_DEL_TITULO_DE_CARPETA } from "../acciones-de-carpeta"
import { CuentasDeCarpeta } from "../cuentas-de-carpeta"
import { EstadoDeCarpeta } from "../estado-de-carpeta"
import { MaterialesDeCarpeta } from "../materiales-de-carpeta"
import { ResumenDeCarpeta } from "../resumen-de-carpeta"

/** One folder (8a-2): how it goes, what she can do with it and, once it ends, what it left. */
export default async function PaginaDeCarpeta({ params }: { params: Promise<{ id: string }> }) {
  const [{ db }, { id }] = await Promise.all([exigirConi(), params])
  const valido = z.uuid().safeParse(id)
  if (!valido.success) notFound()
  const [leido, pausas] = await Promise.all([leerLote(db, valido.data), leerPausasAbiertas(db)])
  if (!leido) notFound()
  const { lote, materiales, gastado, ideas } = leido
  const avance = contarAvance(materiales)
  const acabo = lote.estado === "terminado" || lote.estado === "cancelado"
  // A run already going ends its step after a pause: the figures still move.
  const seMueve = estaEnMarcha(lote.estado) || avance.enProceso > 0

  // The phone reads state, actions, then the lists; a computer keeps state and actions beside them, always in view.
  return (
    <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_18rem] md:items-start md:gap-8 lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-10">
      <RefrescoAutomatico activo={seMueve} cadaMs={REFRESCO_DE_LA_BIBLIOTECA_MS} />
      <header className="grid gap-3 md:col-span-2">
        <Volver href={RUTA_DE_CARPETAS}>Carpetas</Volver>
        <h1 id={ID_DEL_TITULO_DE_CARPETA} tabIndex={-1} className="text-pantalla text-balance outline-none">
          {tituloDeCarpeta(lote.autor)}
        </h1>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <EstadoDeCarpeta estado={lote.estado} />
          <span data-snapshot="varia" className="text-meta text-apagado">
            {subidoHace(lote.creado_en, Date.now(), ZONA_DE_LA_BIBLIOTECA)}
          </span>
        </div>
      </header>
      <aside
        aria-label="Cómo va"
        className="grid min-w-0 gap-4 md:sticky md:top-24 md:col-start-2 md:row-start-2 md:-m-4 md:max-h-[calc(100dvh-7rem)] md:overflow-y-auto md:p-4"
      >
        {lote.motivoDePausa !== null && lote.estado === "pausado" ? (
          <LineaDeEstado
            tipo="aviso"
            titulo={sinPartirMontos(
              textoDePausa({
                motivo: lote.motivoDePausa,
                gastado,
                max: lote.estimado.max,
                enProceso: contarPorTerminar(materiales),
              }),
            )}
          />
        ) : null}
        <CuentasDeCarpeta avance={avance} gastado={gastado} estimado={lote.estimado} notas={textoDeResumen(lote)} />
        <AccionesDeCarpeta
          loteId={lote.id}
          estado={lote.estado}
          avance={avance}
          porBorrar={contarPorBorrar(materiales)}
          pausa={textoDePausaDeBiblioteca(pausas)}
        />
      </aside>
      <div className="grid min-w-0 gap-8 md:col-start-1 md:row-start-2">
        {acabo ? <ResumenDeCarpeta resumen={resumirIdeas(ideas, lote.creado_en)} /> : null}
        <MaterialesDeCarpeta materiales={materiales} />
        {materiales.length === 0 ? (
          <p className="text-cuerpo text-apagado">No queda material de esta carpeta en tu Biblioteca.</p>
        ) : null}
      </div>
    </div>
  )
}
