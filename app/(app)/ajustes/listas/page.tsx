import { SUPERFICIE_DE_PANEL } from "@/components/pagina-en-columnas"
import { Seccion } from "@/components/seccion"
import { Volver } from "@/components/ui/volver"
import { leerResumenDeListas } from "@/lib/datos/listas"
import { TEXTOS_DE_LISTAS } from "@/lib/dominio/listas"
import { exigirConi } from "@/lib/sesion/coni"
import { ListasEnColumnas } from "./columnas"
import { NavDeListas } from "./nav-de-listas"

/** Spec 6d: Ajustes › Listas. The lists, «Lo que no calzó», and how editing works. Coni only (Ajustes a la spec, 1). */
export default async function Listas() {
  const { db } = await exigirConi()
  const resumen = await leerResumenDeListas(db)
  return (
    <div>
      <Volver href="/ajustes">Ajustes</Volver>
      <h1 className="mt-5 text-pantalla text-balance">{TEXTOS_DE_LISTAS.titulo}</h1>
      <p className="mt-1.5 text-meta text-apagado md:max-w-[42rem]">{TEXTOS_DE_LISTAS.intro}</p>
      <ListasEnColumnas nav={<NavDeListas resumen={resumen} activa={null} />} navEnCelular>
        <div className={SUPERFICIE_DE_PANEL}>
          <Seccion titulo={TEXTOS_DE_LISTAS.comoFuncionaTitulo} id="listas-como-funciona" espacio="ninguno">
            <ul className="grid gap-2 text-cuerpo text-tinta">
              {TEXTOS_DE_LISTAS.comoFunciona.map((linea) => (
                <li key={linea}>{linea}</li>
              ))}
            </ul>
          </Seccion>
        </div>
      </ListasEnColumnas>
    </div>
  )
}
