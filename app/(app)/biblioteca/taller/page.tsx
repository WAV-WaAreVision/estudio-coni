import { Seccion } from "@/components/seccion"
import { leerPresupuesto } from "@/lib/datos/pantallas"
import { leerPausasAbiertas } from "@/lib/datos/pausas"
import { leerComun, leerSugerenciaNueva, listarTemasParaElegir } from "@/lib/datos/taller"
import { ESTIMADO_COMBINAR_USD } from "@/lib/dominio/estimados"
import { textoDePausa } from "@/lib/dominio/pausas"
import { SIN_AFIRMACIONES } from "@/lib/dominio/taller/comun"
import {
  origenDeLaDireccion,
  sugerenciaDeLaDireccion,
  sugerenciaQueCalza,
  temasDeLaDireccion,
  validarSeleccion,
} from "@/lib/dominio/taller/seleccion"
import { TEXTO_LIMITE } from "@/lib/presupuesto/texto-limite"
import { exigirConi } from "@/lib/sesion/coni"
import { leerPanelDelTaller, type PanelDelTaller } from "@/lib/taller/panel"
import { NavDeBiblioteca } from "../nav-de-biblioteca"
import { BotonCombinar } from "./boton-combinar"
import { QueComparten } from "./que-comparten"
import { SeleccionDeTemas } from "./seleccion-de-temas"
import { SIN_SUGERENCIAS, SugerenciasDelTaller } from "./sugerencias"

type LecturaDelPanel = { estado: "listo"; panel: PanelDelTaller } | { estado: "error" }

/** A failed panel leaves one calm line and the picker keeps working; the error stays in the log for WAV. */
async function leerPanel(db: Parameters<typeof leerPanelDelTaller>[0]): Promise<LecturaDelPanel> {
  try {
    return { estado: "listo", panel: await leerPanelDelTaller(db, Date.now()) }
  } catch (error) {
    console.error("Las sugerencias del Taller no pudieron cargar", error)
    return { estado: "error" }
  }
}

/**
 * Change 21a: pick two or three topics, see for free what they share, and pay for options only with «Combinar».
 * Change 21b: with nothing picked, the week's suggestions and the month's balance.
 */
export default async function Taller({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const [{ db }, params] = await Promise.all([exigirConi(), searchParams])
  const temas = temasDeLaDireccion(params.temas)
  const origen = origenDeLaDireccion(params)
  const busqueda = typeof params.buscar === "string" ? params.buscar : ""
  const sugerenciaPedida = temas.length > 0 ? sugerenciaDeLaDireccion(params) : null
  // The panel is read with the rest, never streamed in after the picker: arriving later it pushed the picker down.
  const [disponibles, comun, pausas, presupuesto, sugerencia, lectura] = await Promise.all([
    listarTemasParaElegir(db, busqueda),
    temas.length > 0 ? leerComun(db, temas) : null,
    leerPausasAbiertas(db),
    leerPresupuesto(db, Date.now()),
    sugerenciaPedida ? leerSugerenciaNueva(db, sugerenciaPedida) : null,
    temas.length === 0 ? leerPanel(db) : null,
  ])
  // `comun.temas` holds the resolved topics (a merged one is replaced by the one that survived).
  const elegidos = comun?.temas ?? []
  // Only while it is still open and its two topics are picked (spec amendment 8); the RPC checks it again.
  const sugerenciaId = sugerenciaQueCalza(
    sugerencia,
    elegidos.map((t) => t.id),
  )
  const listo = comun !== null && validarSeleccion(elegidos.map((t) => t.id)).ok
  const bloqueo =
    textoDePausa(pausas, "claude") ??
    (presupuesto.limite - presupuesto.usado < ESTIMADO_COMBINAR_USD ? TEXTO_LIMITE : null) ??
    (comun && !comun.puedeCombinar ? SIN_AFIRMACIONES : null)

  return (
    <div className="grid gap-5">
      <h1 className="text-pantalla">Biblioteca</h1>
      <NavDeBiblioteca actual="taller" />
      {lectura?.estado === "listo" ? <SugerenciasDelTaller panel={lectura.panel} /> : null}
      {lectura?.estado === "error" ? <p className="text-cuerpo text-apagado">{SIN_SUGERENCIAS}</p> : null}
      <div className="grid gap-8 md:grid-cols-2 md:items-start">
        <Seccion titulo="Elige dos o tres temas" id="taller-elegir" espacio="ninguno" className="min-w-0">
          <SeleccionDeTemas
            elegidos={elegidos}
            disponibles={disponibles}
            busqueda={busqueda}
            origen={origen}
            sugerencia={sugerenciaId}
          />
        </Seccion>
        <div className="grid min-w-0 gap-5">
          {comun && listo ? (
            <>
              <QueComparten comun={comun} />
              <BotonCombinar
                temas={elegidos.map((t) => t.id)}
                entrada={origen.entrada}
                ideaOrigen={origen.ideaOrigen}
                sugerenciaId={sugerenciaId}
                bloqueo={bloqueo}
              />
            </>
          ) : (
            <p className="text-cuerpo text-apagado">
              {elegidos.length === 1
                ? "Suma un tema más para ver qué comparten."
                : "Cuando elijas dos temas verás qué comparten. Mirarlo no cuesta nada."}
            </p>
          )}
        </div>
      </div>
    </div>
  )
}
