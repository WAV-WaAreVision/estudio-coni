import { Seccion } from "@/components/seccion"
import { leerPresupuesto } from "@/lib/datos/pantallas"
import { leerPausasAbiertas } from "@/lib/datos/pausas"
import { leerComun, listarTemasParaElegir } from "@/lib/datos/taller"
import { ESTIMADO_COMBINAR_USD } from "@/lib/dominio/estimados"
import { textoDePausa } from "@/lib/dominio/pausas"
import { SIN_AFIRMACIONES } from "@/lib/dominio/taller/comun"
import { origenDeLaDireccion, temasDeLaDireccion, validarSeleccion } from "@/lib/dominio/taller/seleccion"
import { TEXTO_LIMITE } from "@/lib/presupuesto/texto-limite"
import { exigirConi } from "@/lib/sesion/coni"
import { leerPanelDelTaller } from "@/lib/taller/panel"
import { NavDeBiblioteca } from "../nav-de-biblioteca"
import { BotonCombinar } from "./boton-combinar"
import { QueComparten } from "./que-comparten"
import { SeleccionDeTemas } from "./seleccion-de-temas"
import { SugerenciasDelTaller } from "./sugerencias"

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
  const [disponibles, comun, pausas, presupuesto, panel] = await Promise.all([
    listarTemasParaElegir(db, busqueda),
    temas.length > 0 ? leerComun(db, temas) : null,
    leerPausasAbiertas(db),
    leerPresupuesto(db, Date.now()),
    temas.length === 0 ? leerPanelDelTaller(db, Date.now()) : null,
  ])
  // `comun.temas` holds the resolved topics (a merged one is replaced by the one that survived).
  const elegidos = comun?.temas ?? []
  const listo = comun !== null && validarSeleccion(elegidos.map((t) => t.id)).ok
  const bloqueo =
    textoDePausa(pausas, "claude") ??
    (presupuesto.limite - presupuesto.usado < ESTIMADO_COMBINAR_USD ? TEXTO_LIMITE : null) ??
    (comun && !comun.puedeCombinar ? SIN_AFIRMACIONES : null)

  return (
    <div className="grid gap-5">
      <h1 className="text-pantalla">Biblioteca</h1>
      <NavDeBiblioteca actual="taller" />
      {panel ? <SugerenciasDelTaller panel={panel} /> : null}
      <div className="grid gap-8 md:grid-cols-2 md:items-start">
        <Seccion titulo="Elige dos o tres temas" id="taller-elegir" espacio="ninguno" className="min-w-0">
          <SeleccionDeTemas elegidos={elegidos} disponibles={disponibles} busqueda={busqueda} origen={origen} />
        </Seccion>
        <div className="grid min-w-0 gap-5">
          {comun && listo ? (
            <>
              <QueComparten comun={comun} />
              <BotonCombinar
                temas={elegidos.map((t) => t.id)}
                entrada={origen.entrada}
                ideaOrigen={origen.ideaOrigen}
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
