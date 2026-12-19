import { Suspense } from "react"
import { FilaNavegacion } from "@/components/ui/filas"
import { leerPresupuesto } from "@/lib/datos/pantallas"
import { destinosPorDefecto } from "@/lib/dominio/destinos"
import { esRitmoDeInteres, RITMO_POR_DEFECTO, type RitmoDeInteres } from "@/lib/dominio/interes-con-peso"
import { linkedinConectadoEn } from "@/lib/dominio/linkedin"
import { exigirConi } from "@/lib/sesion/coni"
import { cerrarSesionAccion } from "../acciones"
import {
  cambiarRitmoDeInteresAccion,
  enviarPruebaAccion,
  guardarAjusteAccion,
  guardarSuscripcionAccion,
  quitarSuscripcionAccion,
} from "./acciones"
import { AvisosDelCelular } from "./avisos-del-celular"
import { BloqueDeEstado } from "./bloque-de-estado"
import { CerrarSesion } from "./cerrar-sesion"
import { EditorDeAjustes } from "./editor-de-ajustes"
import { TuInteres } from "./tu-interes"
import { TuPresupuesto } from "./tu-presupuesto"
import { TusDatos } from "./tus-datos"
import { TusListas } from "./tus-listas"

// The column's check allows only these; a value it ever let through reads as the default instead of breaking the page.
const ritmo = (meses: number): RitmoDeInteres => (esRitmoDeInteres(meses) ? meses : RITMO_POR_DEFECTO)

export default async function Ajustes() {
  const { db } = await exigirConi()
  const { data: ajustes, error } = await db.from("ajustes").select("*").maybeSingle()
  if (error) throw new Error(`No pude leer los ajustes: ${error.message}`, { cause: error })
  if (!ajustes) throw new Error("Falta la fila de ajustes.")
  const presupuesto = await leerPresupuesto(db, Date.now())
  const { count: dispositivos, error: errorDeDispositivos } = await db
    .from("suscripciones_push")
    .select("id", { count: "exact", head: true })
  if (errorDeDispositivos) throw new Error(`No pude leer tus aparatos: ${errorDeDispositivos.message}`)
  // Read at request time on purpose: it is not a NEXT_PUBLIC variable, so the build does not freeze it.
  const claveVapid = process.env.VAPID_PUBLIC_KEY || null

  return (
    <div>
      <h1 className="text-pantalla">Ajustes</h1>

      {/* Two columns of sections on a computer (issue 103). On a phone each column's first margin folds through its
          box, so the spacing is the single column's. */}
      <div className="md:mt-6 md:grid md:grid-cols-2 md:items-start md:gap-x-8 lg:gap-x-12">
        <div data-testid="ajustes-izquierda" className="md:[&>:first-child]:mt-0">
          <div className="mt-6">
            <Suspense fallback={<EsqueletoDelBloque />}>
              <BloqueDeEstado zona={ajustes.zona} avisosActivos={(dispositivos ?? 0) > 0} mostrar="pendiente" />
            </Suspense>
          </div>

          <div className="mt-10">
            <EditorDeAjustes
              inicial={{
                meta: ajustes.meta === "talleres" || ajustes.meta === "marca" ? ajustes.meta : "consultas",
                dias: ajustes.dias_publicacion,
                hora: ajustes.hora_publicacion.slice(0, 5),
                avisosResumen: ajustes.avisos_resumen,
                avisosUrgentes: ajustes.avisos_urgentes,
                destinos: destinosPorDefecto(ajustes.destinos_por_defecto),
              }}
              acciones={{ guardar: guardarAjusteAccion }}
              linkedinConectado={linkedinConectadoEn(ajustes, Date.now())}
              paraWav={<FilaNavegacion href="/ajustes/cuentas">Cuentas conectadas</FilaNavegacion>}
              avisosDelCelular={
                <AvisosDelCelular
                  claveVapid={claveVapid}
                  acciones={{
                    guardar: guardarSuscripcionAccion,
                    quitar: quitarSuscripcionAccion,
                    probar: enviarPruebaAccion,
                  }}
                />
              }
            />
          </div>
        </div>

        <div data-testid="ajustes-derecha" className="md:[&>:first-child]:mt-0">
          <div className="mt-10">
            <TuPresupuesto usado={presupuesto.usado} tope={presupuesto.tope} />
          </div>

          <div className="mt-10">
            <TuInteres
              inicial={{
                instagram: ritmo(ajustes.ritmo_interes_instagram),
                linkedin: ritmo(ajustes.ritmo_interes_linkedin),
              }}
              cambiar={cambiarRitmoDeInteresAccion}
            />
          </div>

          <div className="mt-10">
            <TusListas />
          </div>

          <div className="mt-10">
            <TusDatos />
          </div>

          <div className="mt-6">
            <CerrarSesion cerrar={cerrarSesionAccion} />
          </div>
        </div>
      </div>
    </div>
  )
}

function EsqueletoDelBloque() {
  return (
    <output className="grid gap-3" aria-label="Revisando las cuentas">
      <div className="esqueleto h-3 w-2/3" />
      <div className="esqueleto h-3 w-4/5" />
    </output>
  )
}
