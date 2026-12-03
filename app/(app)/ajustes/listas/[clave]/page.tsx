import Link from "next/link"
import { notFound } from "next/navigation"
import { Volver } from "@/components/ui/volver"
import { leerLista, leerResumenDeListas } from "@/lib/datos/listas"
import {
  admiteValoresNuevos,
  ayudaDeLista,
  lineasDelBorrador,
  listaDeClave,
  nombreDeLista,
  RUTA_DE_LISTAS,
  rutaDeHistorial,
  TEXTOS_DE_LISTAS,
  vistaDeLista,
} from "@/lib/dominio/listas"
import { exigirConi } from "@/lib/sesion/coni"
import { ListasEnColumnas } from "../columnas"
import { NavDeListas } from "../nav-de-listas"
import { BannerDeBorrador } from "./banner-de-borrador"
import { EditorDeLista } from "./editor-de-lista"

/** Spec 6d: one closed list with its values (the draft's when there is one), its draft banner and its history. */
export default async function PaginaDeLista({ params }: { params: Promise<{ clave: string }> }) {
  const [{ db }, { clave }] = await Promise.all([exigirConi(), params])
  const lista = listaDeClave(clave)
  if (!lista) notFound()
  const [leida, resumen] = await Promise.all([leerLista(db, lista), leerResumenDeListas(db)])
  const ayuda = ayudaDeLista(lista.lista)
  return (
    <div>
      <Volver href={RUTA_DE_LISTAS}>{TEXTOS_DE_LISTAS.listas}</Volver>
      <h1 className="mt-5 text-pantalla text-balance">{nombreDeLista(lista)}</h1>
      {ayuda ? <p className="mt-1.5 text-meta text-apagado">{ayuda}</p> : null}
      <ListasEnColumnas nav={<NavDeListas resumen={resumen} activa={lista.clave} />} navEnCelular={false}>
        {leida.borrador ? (
          <BannerDeBorrador
            key={leida.borrador.id}
            clave={lista.clave}
            base={leida.borrador.cambios.length}
            lineas={lineasDelBorrador(lista.lista, leida.vigente.valores, leida.borrador, leida.usos)}
            motivoInicial={leida.borrador.motivo}
          />
        ) : null}
        <EditorDeLista
          clave={lista.clave}
          lista={lista.lista}
          base={leida.borrador?.cambios.length ?? 0}
          vista={vistaDeLista(lista.lista, leida.vigente.valores, leida.borrador, leida.usos)}
          conGrupos={lista.lista === "emocion"}
          admiteNuevos={admiteValoresNuevos(lista.lista)}
        />
        <Link
          href={rutaDeHistorial(lista.clave)}
          className="inline-flex min-h-objetivo items-center justify-self-start text-meta font-semibold text-tinta underline underline-offset-4"
        >
          {TEXTOS_DE_LISTAS.historial}
        </Link>
      </ListasEnColumnas>
    </div>
  )
}
