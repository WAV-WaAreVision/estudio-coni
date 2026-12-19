import Link from "next/link"
import { clasesDeBoton } from "@/components/ui/clases-de-boton"
import { Panel } from "@/components/ui/panel"
import { leerFaltasDeAngulo } from "@/lib/datos/angulos"
import { leerUltimaRed, listarPilaresDeTemas, listarTemas } from "@/lib/datos/biblioteca"
import { contarBorradores } from "@/lib/datos/borradores"
import { contarPropuestasDeFusion } from "@/lib/datos/fusiones"
import { leerInteres } from "@/lib/datos/interes"
import { leerAciertos, leerAdivinanzas, leerCalificadosParaAdivinar } from "@/lib/datos/interes-adivinado"
import { leerPesos } from "@/lib/datos/interes-con-peso"
import { faltasPorPilar } from "@/lib/dominio/angulos"
import { ID_DEL_TITULO_DE_LA_LISTA } from "@/lib/dominio/biblioteca/borrado"
import { leerAviso } from "@/lib/dominio/biblioteca/borradores"
import {
  alternarCombinar,
  contarFiltros,
  filtrarTemas,
  hayFiltrosDeTemas,
  hrefDeTemas,
  leerFiltrosDeTemas,
} from "@/lib/dominio/biblioteca/fila-de-temas"
import { leerSeleccion } from "@/lib/dominio/biblioteca/filtros"
import { AVISO_TRAS_OCULTAR_LA_ULTIMA, leerIdeaOculta } from "@/lib/dominio/biblioteca/filtros-de-temas"
import { contarInteres, nivelesEnRed } from "@/lib/dominio/interes"
import {
  type Adivinanza,
  type AdivinanzasDeTema,
  lineaDeAciertos,
  lineaDePocosCalificados,
} from "@/lib/dominio/interes-adivinado"
import { anclasEn, type PesosDeTema } from "@/lib/dominio/interes-con-peso"
import { exigirConi } from "@/lib/sesion/coni"
import { AvisoDeIdeas } from "../aviso-de-ideas"
import { FocoDelPanel } from "../foco-del-panel"
import { NavDeBiblioteca } from "../nav-de-biblioteca"
import { TrasElAviso } from "../tras-el-aviso"
import { AvisosDeInteres } from "./avisos-de-interes"
import { EnlaceABorradores } from "./enlace-a-borradores"
import { EnlaceAFusiones } from "./enlace-a-fusiones"
import { FilaDeTemas } from "./fila-de-temas"
import { MasFiltrosDeTemas } from "./mas-filtros-de-temas"
import { ModoCombinar } from "./modo-combinar"
import { PanelDeTema } from "./panel-de-tema"
import { RecordarRed } from "./recordar-red"
import { TablaDeTemas } from "./tabla-de-temas"
import { TarjetaDeTema } from "./tarjeta-de-tema"

export default async function Temas({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const [{ db }, params] = await Promise.all([exigirConi(), searchParams])
  const [pilares, ultimaRed, borradores, fusiones, faltas] = await Promise.all([
    listarPilaresDeTemas(db),
    leerUltimaRed(db),
    contarBorradores(db),
    contarPropuestasDeFusion(db),
    leerFaltasDeAngulo(db, Date.now()),
  ])
  const filtros = leerFiltrosDeTemas(params, { pilares, ultimaRed })
  const seleccion = leerSeleccion(params, "t")
  // The network and the pillar narrow what is read; the switches split it, so their counts are the pillar's.
  // Change 3b: guesses and hits are a help, so a failure logs and the list shows without them (as in the Taller).
  const [temas, interes, adivinanzasDeTemas, aciertos, calificados, pesosDeTemas] = await Promise.all([
    listarTemas(db, { red: filtros.red, pilar: filtros.pilar }),
    leerInteres(db, { red: filtros.red }),
    leerAdivinanzas(db, { red: filtros.red }).catch((error: unknown) => {
      console.error("No pude leer las adivinanzas de interés para Temas", error)
      return new Map<string, AdivinanzasDeTema>()
    }),
    leerAciertos(db, filtros.red, Date.now()).catch((error: unknown) => {
      console.error("No pude leer los aciertos del mes", error)
      return { aciertos: 0, total: 0 }
    }),
    // The guess's own base (her own ratings of live topics, not a merge's inherited ones): null says nothing.
    leerCalificadosParaAdivinar(db, filtros.red).catch((error: unknown) => {
      console.error("No pude contar los temas calificados para adivinar", error)
      return null
    }),
    // Change 3c: anchors and fading are a help too; without them the list shows bare levels.
    leerPesos(db, { red: filtros.red }).catch((error: unknown) => {
      console.error("No pude leer el peso del interés para Temas", error)
      return new Map<string, PesosDeTema>()
    }),
  ])
  const adivinanzas = new Map(
    [...adivinanzasDeTemas].flatMap(([id, porRed]) => {
      const adivinanza = porRed[filtros.red]
      return adivinanza ? [[id, adivinanza] as const] : []
    }),
  )
  const adivinanzaDe = (temaId: string): Adivinanza | null => adivinanzas.get(temaId) ?? null
  const pesosEnRed = new Map(
    [...pesosDeTemas].flatMap(([id, porRed]) => {
      const peso = porRed[filtros.red]
      return peso ? [[id, peso] as const] : []
    }),
  )
  const anclasEnRed = anclasEn(pesosDeTemas, filtros.red)
  const ahora = Date.now()
  const nuevos = new Set([...adivinanzas].flatMap(([id, a]) => (a.territorioNuevo ? [id] : [])))
  const niveles = nivelesEnRed(interes, filtros.red)
  const visibles = filtrarTemas(temas, filtros, niveles, nuevos)
  const conteos = contarFiltros(temas)
  const conteosDeInteres = contarInteres(temas, niveles, nuevos)
  const pocos = calificados === null ? null : lineaDePocosCalificados(filtros.red, calificados)
  const lineaAciertos = lineaDeAciertos(filtros.red, aciertos)
  const calificacionDe = (temaId: string) => interes.get(temaId)?.[filtros.red] ?? null
  const calificaciones = new Map(
    visibles.flatMap((tema) => {
      const calificacion = calificacionDe(tema.id)
      return calificacion ? [[tema.id, calificacion] as const] : []
    }),
  )
  const elegido = seleccion ? (temas.find((tema) => tema.id === seleccion) ?? null) : null
  const ocultaLaUltima = leerIdeaOculta(params) !== null
  // A draft's form (15c) came back with its note; hiding a topic's last idea says its own instead.
  const aviso = ocultaLaUltima ? null : leerAviso(params)
  // Change 21a: `?combinar=1` swaps the cards and the table for boxes to mark two or three topics for the Taller.
  const combinando = filtros.combinar === true

  // Change 3a: the list's one toast about her interest. It outlives the row an «Interés» filter drops after she rates.
  return (
    <AvisosDeInteres>
      <div className="grid gap-5 md:grid-cols-[minmax(0,1fr)_20rem] md:items-start md:gap-8">
        <FocoDelPanel seleccion={seleccion} />
        <RecordarRed red={filtros.red} recordada={ultimaRed} />
        <div className="grid min-w-0 gap-5">
          <h1 id={ID_DEL_TITULO_DE_LA_LISTA} tabIndex={-1} className="text-pantalla outline-none">
            Biblioteca
          </h1>
          <AvisoDeIdeas texto={ocultaLaUltima ? AVISO_TRAS_OCULTAR_LA_ULTIMA : aviso} />
          {ocultaLaUltima ? <TrasElAviso parametro="oculta" /> : null}
          {/* Any `?aviso=` leaves the address, also one hiding's note took the place of, or one it does not know. */}
          {params.aviso === undefined ? null : <TrasElAviso parametro="aviso" />}
          <NavDeBiblioteca actual="temas" />
          {pocos ? <p className="text-meta text-apagado">{pocos}</p> : null}
          {lineaAciertos ? <p className="text-meta text-apagado">{lineaAciertos}</p> : null}
          <div className="grid min-w-0 gap-3">
            <Link
              href={hrefDeTemas(alternarCombinar(filtros))}
              className={clasesDeBoton({ variante: "secundario", tamano: "chico", className: "w-fit" })}
            >
              {combinando ? "Salir de combinar" : "Combinar"}
            </Link>
            <FilaDeTemas
              filtros={filtros}
              pilares={pilares}
              sinTratar={conteos.sinTratar}
              faltas={faltasPorPilar(faltas)}
            />
            <EnlaceABorradores cantidad={borradores} />
            <EnlaceAFusiones cantidad={fusiones} />
            <MasFiltrosDeTemas filtros={filtros} conteos={conteos} conteosDeInteres={conteosDeInteres} />
          </div>
          {visibles.length === 0 ? (
            <p className="text-cuerpo text-apagado">
              {hayFiltrosDeTemas(filtros)
                ? "Ningún tema coincide con esos filtros."
                : "Los temas aparecen solos cuando varias ideas sacadas hablan de lo mismo. Sube más material de distintos autores."}
            </p>
          ) : combinando ? (
            <ModoCombinar temas={visibles.map((tema) => ({ id: tema.id, nombre: tema.nombre }))} />
          ) : (
            <>
              <ul aria-label="Temas" className="grid gap-3 md:hidden">
                {visibles.map((tema) => (
                  <TarjetaDeTema
                    key={tema.id}
                    tema={tema}
                    red={filtros.red}
                    calificacion={calificacionDe(tema.id)}
                    adivinanza={adivinanzaDe(tema.id)}
                    peso={pesosEnRed.get(tema.id) ?? null}
                  />
                ))}
              </ul>
              <div className="hidden md:block">
                <TablaDeTemas
                  temas={visibles}
                  filtros={filtros}
                  seleccion={seleccion}
                  calificaciones={calificaciones}
                  adivinanzas={adivinanzas}
                  pesos={pesosEnRed}
                />
              </div>
            </>
          )}
        </div>
        <aside
          aria-label="Tema elegido"
          className="hidden md:sticky md:top-24 md:block md:max-h-[calc(100dvh-7rem)] md:overflow-y-auto"
        >
          {combinando ? (
            <Panel>
              <p className="text-cuerpo text-apagado">
                En el Taller verás gratis qué comparten los temas que marques. Solo pagas si pides opciones.
              </p>
            </Panel>
          ) : elegido ? (
            <PanelDeTema
              tema={elegido}
              filtros={filtros}
              calificacion={calificacionDe(elegido.id)}
              adivinanza={adivinanzaDe(elegido.id)}
              peso={pesosEnRed.get(elegido.id) ?? null}
              anclasEnRed={anclasEnRed}
              ahora={ahora}
            />
          ) : (
            <Panel>
              <p className="text-cuerpo text-apagado">
                {seleccion
                  ? "No encontré ese tema. Elige otro de la tabla."
                  : "Elige un tema de la tabla para ver aquí cuántas ideas sacadas tiene y de quiénes."}
              </p>
            </Panel>
          )}
        </aside>
      </div>
    </AvisosDeInteres>
  )
}
