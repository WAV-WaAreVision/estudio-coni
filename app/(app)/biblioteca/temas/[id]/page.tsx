import Link from "next/link"
import { notFound, redirect } from "next/navigation"
import { z } from "zod"
import { INTRO_DE_PAGINA, PRINCIPAL_Y_PANEL } from "@/components/pagina-en-columnas"
import { Volver } from "@/components/ui/volver"
import { leerInsigniasDeIdeas } from "@/lib/datos/afirmaciones"
import { destinoDeTema, leerPilaresDeTema, leerTema, listarPilaresDeTemas } from "@/lib/datos/biblioteca"
import { leerOrigenDeTema } from "@/lib/datos/fusiones"
import { leerInteres } from "@/lib/datos/interes"
import { leerAdivinanzas } from "@/lib/datos/interes-adivinado"
import { leerPesos } from "@/lib/datos/interes-con-peso"
import { hrefDeAutor } from "@/lib/dominio/biblioteca/autores"
import { cuentasDeTema } from "@/lib/dominio/biblioteca/cuentas"
import {
  AVISO_TRAS_OCULTAR,
  hrefDeTema,
  hrefTrasOcultar,
  leerIdeaOculta,
  RUTA_DE_TEMAS,
} from "@/lib/dominio/biblioteca/filtros-de-temas"
import { subtemaDe, tambienSeLlamo } from "@/lib/dominio/fusiones"
import type { AdivinanzasDeTema } from "@/lib/dominio/interes-adivinado"
import { anclasEn, type PesosDeTema } from "@/lib/dominio/interes-con-peso"
import { exigirConi } from "@/lib/sesion/coni"
import { cn } from "@/lib/utils"
import { AvisoDeIdeas } from "../../aviso-de-ideas"
import { BotonOcultar } from "../../boton-ocultar"
import { ListaDeIdeas } from "../../lista-de-ideas"
import { TrasElAviso } from "../../tras-el-aviso"
import { InteresDelTema } from "./interes-del-tema"
import { PilaresDelTema } from "./pilares-del-tema"

/** One topic (ported from Ingesta's `temas/[id]/page.tsx`): her interest and its pillars per network, then its ideas by author, each with Ocultar. */
export default async function DetalleDeTema({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const [{ db }, { id }, consulta] = await Promise.all([exigirConi(), params, searchParams])
  const valido = z.uuid().safeParse(id)
  if (!valido.success) notFound()
  // A merged topic's address leads to the one that stayed; a missing one or a loop is not found.
  const destino = await destinoDeTema(db, valido.data)
  // Hiding what turned out to be its last idea (another tab, the nightly run) deleted the topic: the list says the note.
  const ideaOculta = leerIdeaOculta(consulta)
  if (destino === null && ideaOculta !== null) redirect(`${RUTA_DE_TEMAS}?oculta=${ideaOculta}`)
  if (destino === null) notFound()
  if (destino !== valido.data) redirect(hrefDeTema(destino))
  const [leido, pilares, opciones, origen, interes, adivinanzas, pesos] = await Promise.all([
    leerTema(db, destino),
    leerPilaresDeTema(db, destino),
    listarPilaresDeTemas(db),
    leerOrigenDeTema(db, destino),
    leerInteres(db, { tema: destino }),
    // Change 3b: a guess is a help; without it «Tu interés» still rates.
    leerAdivinanzas(db, { tema: destino }).catch((error: unknown) => {
      console.error("No pude leer las adivinanzas de interés del tema", error)
      return new Map<string, AdivinanzasDeTema>()
    }),
    // Change 3c: every topic's weights, since the limit counts each network's anchors. Without them it still rates.
    leerPesos(db).catch((error: unknown) => {
      console.error("No pude leer el peso del interés del tema", error)
      return new Map<string, PesosDeTema>()
    }),
  ])
  if (!leido) notFound()
  const { tema, ideas, autores } = leido
  const cuentas = cuentasDeTema({ ideas, autores: autores.length })
  const insignias = await leerInsigniasDeIdeas(
    db,
    autores.flatMap((grupo) => grupo.ideas),
  )

  const oculta = ideaOculta !== null
  // On a computer her interest and the pillars go to a 20rem panel beside the title and the ideas, which fill the main
  // area in two columns. On a phone they keep their place between the title and the ideas: the grid places the panel,
  // and the two halves of the main area are `contents` there (issue 103).
  return (
    <div className={cn("grid gap-6", PRINCIPAL_Y_PANEL, "md:grid-rows-[auto_1fr]")}>
      <div data-testid="pagina-principal" className="contents md:col-start-1 md:grid md:min-w-0 md:gap-6">
        <Volver href={RUTA_DE_TEMAS}>Temas</Volver>
        <header className={cn("grid gap-2", INTRO_DE_PAGINA)}>
          <h1 className="text-pantalla text-balance">{tema.nombre}</h1>
          {tema.descripcion ? <p className="text-cuerpo">{tema.descripcion}</p> : null}
          {cuentas ? <p className="text-meta text-apagado">{cuentas}</p> : null}
          {origen.alias.length > 0 ? <p className="text-meta text-apagado">{tambienSeLlamo(origen.alias)}</p> : null}
          {origen.subtemaDe ? (
            <p className="text-meta">
              <Link
                href={hrefDeTema(origen.subtemaDe.id)}
                className="inline-flex min-h-objetivo items-center underline decoration-1 underline-offset-4"
              >
                {subtemaDe(origen.subtemaDe.nombre)}
              </Link>
            </p>
          ) : null}
        </header>
      </div>
      <div data-testid="pagina-panel" className="grid content-start gap-8 md:col-start-2 md:row-span-2 md:row-start-1">
        <InteresDelTema
          temaId={tema.id}
          interes={interes.get(tema.id) ?? {}}
          adivinanzas={adivinanzas.get(tema.id) ?? {}}
          pesos={pesos.get(tema.id) ?? {}}
          anclas={{ instagram: anclasEn(pesos, "instagram"), linkedin: anclasEn(pesos, "linkedin") }}
          ahora={Date.now()}
        />
        <PilaresDelTema temaId={tema.id} pilares={pilares} opciones={opciones} />
      </div>
      <div className="contents md:col-start-1 md:grid md:min-w-0 md:content-start md:gap-6">
        <AvisoDeIdeas texto={oculta ? AVISO_TRAS_OCULTAR : null} />
        {oculta ? <TrasElAviso parametro="oculta" /> : null}

        {autores.map((grupo) => {
          const idDelTitulo = `autor-${grupo.autor.id}`
          return (
            <section key={grupo.autor.id} aria-labelledby={idDelTitulo} className="grid gap-3">
              <div className="grid gap-0.5">
                <h2 id={idDelTitulo} className="text-pieza text-balance">
                  <Link
                    href={hrefDeAutor(grupo.autor.id)}
                    className="inline-flex min-h-objetivo items-center underline decoration-1 underline-offset-4"
                  >
                    {grupo.autor.nombre}
                  </Link>
                </h2>
                {grupo.autor.credencial ? <p className="text-meta text-apagado">{grupo.autor.credencial}</p> : null}
              </div>
              <ListaDeIdeas
                etiqueta={`Ideas de ${grupo.autor.nombre}`}
                ideas={grupo.ideas}
                className="md:grid-cols-2"
                insignias={insignias}
                desde={hrefDeTema(tema.id)}
                accion={(idea) => (
                  <BotonOcultar ideaId={idea.id} oculta={false} despues={hrefTrasOcultar(tema.id, idea.id, ideas)} />
                )}
              />
            </section>
          )
        })}
      </div>
    </div>
  )
}
