import Link from "next/link"
import { AgendaDelCalendario } from "@/components/agenda-del-calendario"
import { FilaPieza } from "@/components/fila-pieza"
import { MesDelCalendario } from "@/components/mes-del-calendario"
import { PRINCIPAL_Y_PANEL } from "@/components/pagina-en-columnas"
import { RitmoDelCalendario } from "@/components/ritmo-del-calendario"
import { Seccion } from "@/components/seccion"
import { clasesDeBoton } from "@/components/ui/clases-de-boton"
import { Grupo } from "@/components/ui/grupo"
import { VolverInteligente } from "@/components/ui/volver-inteligente"
import { esVista, VistasDelCalendario } from "@/components/vistas-del-calendario"
import { construirCalendario } from "@/lib/calendario/modelo"
import { leerDatosDeCalendario } from "@/lib/datos/calendario"
import { exigirConi } from "@/lib/sesion/coni"
import { cn } from "@/lib/utils"
import { cambiarPropuestaAccion, repartirFechasAccion } from "./acciones"

// The page stays wide in every view so the header and the tabs never move when she switches (issue 103); only the month
// uses the width. The tabs, Agenda and Ritmo keep the reading width.
const LECTURA = "md:max-w-[42rem]"

export default async function Calendario({ searchParams }: { searchParams: Promise<{ vista?: string }> }) {
  const [{ db }, { vista: pedida }] = await Promise.all([exigirConi(), searchParams])
  const vista = esVista(pedida) ? pedida : "mes"
  const ahora = Date.now()
  const datos = await leerDatosDeCalendario(db, ahora)
  const calendario = construirCalendario({ ...datos, ahora })

  const conPanel = calendario.mes.porSubir.length > 0 || calendario.mes.proximos.length > 0

  return (
    <div data-ancho="pagina">
      <header className="grid gap-1">
        <VolverInteligente />
        <h1 data-snapshot="varia" className="text-pantalla capitalize">
          {calendario.mes.nombre}
        </h1>
      </header>

      <div className={cn("mt-4", LECTURA)}>
        <VistasDelCalendario activa={vista} />
      </div>

      {vista === "mes" ? (
        // On a computer (issue 103) the month is wide on the left, Para subir and Próximos a 20rem panel; with neither,
        // the month takes the whole width. On a phone each column's first margin folds through its box, so the spacing
        // is the single column's.
        <div className={cn("md:mt-6", conPanel && PRINCIPAL_Y_PANEL)}>
          <div data-testid="pagina-principal" className="md:[&>:first-child]:mt-0">
            <div className="mt-6">
              <MesDelCalendario celdas={calendario.mes.celdas} />
            </div>
            {calendario.mes.sinPublicaciones ? (
              <div className="mt-10 grid gap-2 py-1">
                <p className="text-cuerpo font-semibold">Nada programado este mes.</p>
                <Link
                  href="/ideas"
                  className={clasesDeBoton({ variante: "secundario", tamano: "chico", className: "w-fit" })}
                >
                  Elegir ideas
                </Link>
              </div>
            ) : null}
          </div>
          {conPanel ? (
            <div data-testid="pagina-panel" className="mt-8 md:mt-0">
              {calendario.mes.porSubir.length > 0 ? (
                <Seccion titulo="Para subir" id="por-subir" cifra={calendario.mes.porSubir.length}>
                  <Grupo lista>
                    {calendario.mes.porSubir.map((fila) => (
                      <FilaPieza
                        key={fila.piezaId}
                        titulo={fila.titulo}
                        estado={`Para subir a ${fila.pendientes} · ${fila.fecha}`}
                        pilar={fila.pilar}
                        href={`/video/${fila.piezaId}`}
                      />
                    ))}
                  </Grupo>
                </Seccion>
              ) : null}
              {calendario.mes.proximos.length > 0 ? (
                <Seccion titulo="Próximos" id="proximos" cifra={calendario.mes.proximos.length}>
                  <Grupo plano lista>
                    {calendario.mes.proximos.map((proxima) => (
                      <FilaPieza
                        key={proxima.piezaId}
                        titulo={proxima.titulo}
                        estado={proxima.fecha}
                        pilar={proxima.pilar}
                      />
                    ))}
                  </Grupo>
                </Seccion>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
      {vista === "agenda" ? (
        <div className={cn("mt-6", LECTURA)}>
          <AgendaDelCalendario
            semanas={calendario.agenda.semanas}
            porRepartir={calendario.agenda.porRepartir}
            alternativas={calendario.agenda.alternativas}
            acciones={{ repartir: repartirFechasAccion, cambiar: cambiarPropuestaAccion }}
          />
        </div>
      ) : null}
      {vista === "ritmo" ? (
        <div className={cn("mt-6", LECTURA)}>
          <RitmoDelCalendario ritmo={calendario.ritmo} />
        </div>
      ) : null}
    </div>
  )
}
