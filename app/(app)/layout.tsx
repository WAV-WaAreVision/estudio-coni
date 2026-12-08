import { redirect } from "next/navigation"
import { BarraSinConexion } from "@/components/barra-sin-conexion"
import { IndicadorFueraDeInicio } from "@/components/indicador-fuera-de-inicio"
import { NavInferior } from "@/components/nav-inferior"
import { RastroDeNavegacion } from "@/components/rastro-de-navegacion"
import { leerIndicadorDeGasto } from "@/lib/datos/indicador-de-gasto"
import { leerSesion } from "@/lib/sesion/coni"
import { RUTA_DE_INGRESO } from "@/lib/sesion/rutas"
import { leerIndicadorAccion } from "./acciones"
import { SoloParaConi } from "./solo-para-coni"

// One centred column on every screen size; on a tablet or a computer the bar goes to the top (brandkit 5). The
// Biblioteca marks itself (data-ancho) so the column widens there on a computer, for its table and side panel; the four
// signing gates do too (gate 1 of a reel and of a carousel, gate 2 of a video and of a carousel), for what she reviews
// beside the signature; Inicio too, for its side column; every piece state with nothing to sign (EstadoSencillo),
// for the piece's card beside what is happening; and the pages of their own (Ideas, Métricas, Calendario, Ajustes:
// data-ancho=pagina), for their grids and side panels (components/pagina-en-columnas.ts). A gate that falls back to
// one column keeps 560 px itself (components/puerta-en-columnas.ts).
// The month's spend line sits at the top of main from 80% of the cap, except on Inicio (its own copy) and the budget
// panel, and hides where the page shows the limit text (data-sin-indicador).
// If cacheComponents is ever enabled, hidden routes keep their DOM and this marker would widen every other screen.
export default async function DisenoDeLaApp({ children }: Readonly<{ children: React.ReactNode }>) {
  const sesion = await leerSesion()
  if (sesion.estado === "sin_sesion") redirect(RUTA_DE_INGRESO)
  if (sesion.estado === "otra_persona") return <SoloParaConi />
  const indicador = await leerIndicadorDeGasto()

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-[560px] flex-col md:flex-col-reverse md:justify-end md:has-[[data-ancho=biblioteca]]:max-w-[76rem] md:has-[[data-ancho=puerta]]:max-w-[70rem] md:has-[[data-ancho=inicio]]:max-w-[70rem] md:has-[[data-ancho=pagina]]:max-w-[70rem]">
      <RastroDeNavegacion />
      <BarraSinConexion />
      <main className="group/main flex-1 px-5 pt-[max(1rem,env(safe-area-inset-top))] pb-[var(--final-pagina)]">
        {/* Inside main: the column is flex-col-reverse on a computer, so a sibling would land under the content. */}
        <IndicadorFueraDeInicio inicial={indicador} leer={leerIndicadorAccion} />
        {children}
      </main>
      <NavInferior />
    </div>
  )
}
