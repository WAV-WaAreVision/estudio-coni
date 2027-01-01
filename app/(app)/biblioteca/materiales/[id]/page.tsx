import { notFound } from "next/navigation"
import { z } from "zod"
import { AvisarAFederico } from "@/components/avisar-a-federico"
import { RefrescoAutomatico } from "@/components/refresco-automatico"
import { clasesDeBoton } from "@/components/ui/clases-de-boton"
import { DetalleParaWav } from "@/components/ui/detalle-para-wav"
import { LineaDeEstado } from "@/components/ui/linea-de-estado"
import { Volver } from "@/components/ui/volver"
import { leerIdeasDelMaterial, leerInsigniasDeIdeas } from "@/lib/datos/afirmaciones"
import { leerAvisoAFederico } from "@/lib/datos/aviso-a-federico"
import { leerMapaDelMaterial, leerMaterialConFicha, listarAutores, listarFuentes } from "@/lib/datos/biblioteca"
import { leerPausasAbiertas } from "@/lib/datos/pausas"
import { TEXTO_FICHA_ILEGIBLE } from "@/lib/dominio/avisar-a-federico"
import { lineasParaWav } from "@/lib/dominio/biblioteca/detalle"
import {
  avisoDeProceso,
  estaProcesando,
  REFRESCO_DE_LA_BIBLIOTECA_MS,
  sePuedeReintentar,
} from "@/lib/dominio/biblioteca/estado"
import { adaptacionDe } from "@/lib/dominio/biblioteca/ficha"
import { textosDeMinutosFaltantes } from "@/lib/dominio/biblioteca/minutos-faltantes"
import { esRol, etiquetaDeRol, etiquetaDeTipo } from "@/lib/dominio/biblioteca/modelo"
import { textoDePausaDeBiblioteca } from "@/lib/dominio/pausas"
import { maximoDePantalla } from "@/lib/ingesta/tarifas-de-lote"
import { exigirConi } from "@/lib/sesion/coni"
import { BotonBorrar } from "../../boton-borrar"
import { BotonReintentar } from "../../boton-reintentar"
import { EstadoDeMaterial } from "../../estado-de-material"
import { SeguirDesdeSuCarpeta } from "../../seguir-desde-su-carpeta"
import { BotonLeerPantalla } from "./boton-leer-pantalla"
import { BotonReprocesar } from "./boton-reprocesar"
import { EditarAutorYRol } from "./editar-autor-y-rol"
import { EventoDelMaterial } from "./evento-del-material"
import { FichaEditable } from "./ficha-editable"
import { MapaDelMaterial } from "./mapa-del-material"
import { OrigenDelAudio } from "./origen-del-audio"
import { VocesDelMaterial } from "./voces-del-material"

export default async function DetalleDeMaterial({ params }: { params: Promise<{ id: string }> }) {
  const [{ db }, { id }] = await Promise.all([exigirConi(), params])
  const valido = z.uuid().safeParse(id)
  if (!valido.success) notFound()
  const leido = await leerMaterialConFicha(db, valido.data)
  if (!leido) notFound()
  const { material, ficha, fichaIlegible } = leido
  const conFicha = material.rol === "estrategia"
  // A card row that does not read is WAV's to fix (spec 2026-11-07, A11); no row at all is her change of role.
  const fallaDeFicha = conFicha && material.estado === "listo" && fichaIlegible ? TEXTO_FICHA_ILEGIBLE : null
  const [autores, fuentes, mapa, pausas, avisoDeFicha] = await Promise.all([
    listarAutores(db),
    listarFuentes(db),
    conFicha ? null : leerMapaDelMaterial(db, material.id),
    leerPausasAbiertas(db),
    fallaDeFicha && leido.ocurrenciaDeFicha
      ? leerAvisoAFederico(db, {
          tipo: "material",
          id: material.id,
          explicacion: fallaDeFicha,
          ocurrencia: leido.ocurrenciaDeFicha,
        })
      : null,
  ])
  // «Cada idea» of the map (spec 6c-1): only when the map has ideas, so a strategy material reads nothing more.
  const ideas = mapa && mapa.total > 0 ? await leerIdeasDelMaterial(db, material.id) : []
  const insignias = await leerInsigniasDeIdeas(db, ideas)
  // What was processed follows the role it had then: after "¿Quién es para ti?" changes, only reprocessing shows it the new way.
  const rol = esRol(material.rol) ? material.rol : "referente"
  const procesadoConOtroRol = conFicha
    ? ficha === null && !fichaIlegible && material.estado === "listo"
    : ficha !== null && (mapa?.total ?? 0) === 0

  const descarga = `/biblioteca/materiales/${material.id}/texto`
  const arrancar = sePuedeReintentar(material) ? (
    <BotonReintentar
      materialId={material.id}
      pausa={textoDePausaDeBiblioteca(pausas)}
      costoUsd={material.costo_estimado_usd}
    />
  ) : (
    <SeguirDesdeSuCarpeta material={material} />
  )
  const aviso = avisoDeProceso(material)
  const editar = (
    <EditarAutorYRol
      materialId={material.id}
      autores={autores}
      autorId={material.autor_id}
      rol={rol}
      conIdeas={(mapa?.total ?? 0) > 0 || ficha !== null}
    />
  )
  const evento = <EventoDelMaterial materialId={material.id} fuentes={fuentes} fuente={leido.fuente} />
  // Hidden when the material has no voices (a single speaker, or a document).
  const voces = <VocesDelMaterial voces={leido.voces} autores={autores} video={material.origen_url} />
  const reprocesar =
    material.estado === "listo" ? (
      <>
        {material.tipo === "video" && !material.leer_pantalla && !conFicha ? (
          <BotonLeerPantalla
            materialId={material.id}
            hastaUsd={maximoDePantalla(material.costo_estimado_usd ?? 0)}
            conSusIdeas={material.costo_estimado_usd !== null}
          />
        ) : null}
        <BotonReprocesar materialId={material.id} rol={rol} costoUsd={material.costo_estimado_usd} />
      </>
    ) : null
  const detalle = <DetalleParaWav lineas={lineasParaWav(material, mapa?.evidencia ?? {})} proveedor={null} />
  const borrar = <BotonBorrar tipo="material" id={material.id} />

  // The phone reads one column with the actions where they always were; a computer keeps the material in a readable
  // column and its actions in a side column (both live in the DOM, each shown on its own size: `contents md:hidden`
  // leaves the phone's layout as it was). The material comes first in the DOM, so a screen reader meets it first.
  return (
    <div className="grid gap-6 md:grid-cols-[minmax(0,42rem)_20rem] md:items-start md:justify-between md:gap-10">
      {/* A page opened before the task wrote its estimate would keep saying only «Lo estoy procesando.». */}
      <RefrescoAutomatico activo={estaProcesando(material)} cadaMs={REFRESCO_DE_LA_BIBLIOTECA_MS} />
      <div data-detalle="principal" className="grid min-w-0 gap-6">
        <Volver href="/biblioteca">Materiales</Volver>
        <header className="grid gap-2">
          <h1 className="text-pantalla text-balance">{material.titulo ?? "Sin título"}</h1>
          <p className="text-meta text-apagado">
            {`${etiquetaDeTipo(material.tipo)} · ${material.autor} · ${etiquetaDeRol(material.rol)}`}
          </p>
          <OrigenDelAudio origen={material.origen_del_audio} />
          <div>
            <EstadoDeMaterial material={material} />
          </div>
          {textosDeMinutosFaltantes(material.minutos_faltantes).map((texto) => (
            <p key={texto} className="text-meta text-apagado">
              {texto}
            </p>
          ))}
          {aviso ? <LineaDeEstado tipo="neutro" titulo={aviso} /> : null}
          <div className="contents md:hidden">{arrancar}</div>
        </header>

        <div className="contents md:hidden">
          {editar}
          {evento}
          {voces}
        </div>

        {procesadoConOtroRol ? (
          <LineaDeEstado tipo="aviso" titulo="Cambiaste quién es para ti: reprocesa el material para verlo así." />
        ) : mapa ? (
          <MapaDelMaterial
            mapa={mapa}
            estado={material.estado}
            cadaIdea={ideas.length > 0 ? { materialId: material.id, ideas, insignias } : undefined}
          />
        ) : ficha ? (
          <>
            <p className="rounded-bloque bg-piedra-honda p-3.5 text-meta text-tinta">
              {adaptacionDe(material.idioma_original)}
            </p>
            <FichaEditable materialId={material.id} ficha={ficha} />
          </>
        ) : fallaDeFicha ? (
          <div className="grid gap-3">
            <p className="text-cuerpo text-apagado">{fallaDeFicha}</p>
            <AvisarAFederico
              tipo="material"
              id={material.id}
              avisado={avisoDeFicha?.avisado ?? false}
              className="md:justify-self-start"
            />
          </div>
        ) : (
          <p className="text-cuerpo text-apagado">La ficha aparece cuando termina de procesarse.</p>
        )}

        <div className="contents md:hidden">
          {material.estado === "listo" ? (
            // A plain link (D12): a Link would prefetch the route handler and sign a download on every render.
            <a href={descarga} className={clasesDeBoton({ variante: "secundario" })}>
              Descargar texto original
            </a>
          ) : null}
          {reprocesar}
          {detalle}
          {borrar}
        </div>
      </div>

      <aside
        aria-label="Acciones del material"
        className="hidden md:sticky md:top-24 md:grid md:max-h-[calc(100dvh-7rem)] md:content-start md:justify-items-start md:gap-4 md:overflow-y-auto md:rounded-panel md:bg-piedra-alta md:p-5"
      >
        {arrancar}
        {material.estado === "listo" ? (
          <a href={descarga} className={clasesDeBoton({ variante: "secundario", tamano: "chico" })}>
            Descargar texto original
          </a>
        ) : null}
        {reprocesar}
        <div className="w-full">{editar}</div>
        <div className="w-full">{evento}</div>
        <div className="w-full">{voces}</div>
        <div className="w-full">{detalle}</div>
        {borrar}
      </aside>
    </div>
  )
}
