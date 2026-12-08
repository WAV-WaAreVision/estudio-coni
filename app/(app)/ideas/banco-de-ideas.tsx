"use client"

import { ArrowRight, MagnifyingGlass, Plus } from "@phosphor-icons/react"
import Link from "next/link"
import { useCallback, useEffect, useRef, useState, useTransition } from "react"
import { PRINCIPAL_Y_PANEL } from "@/components/pagina-en-columnas"
import { Aviso } from "@/components/ui/aviso"
import { Boton } from "@/components/ui/boton"
import { clasesDeBoton } from "@/components/ui/clases-de-boton"
import { HuecoFlotante } from "@/components/ui/hueco-flotante"
import { ICONO } from "@/components/ui/icono"
import { LineaDeEstado } from "@/components/ui/linea-de-estado"
import { MasOpciones } from "@/components/ui/mas-opciones"
import { VolverInteligente } from "@/components/ui/volver-inteligente"
import type { MotivoDeDescarte } from "@/lib/acciones/ideas"
import type { Resultado } from "@/lib/acciones/resultado"
import { costoDeAccion, textoDePrecio } from "@/lib/dominio/costo-de-accion"
import type { PilarDeEleccion } from "@/lib/dominio/pilares"
import { enlaceParaCombinar } from "@/lib/dominio/taller/seleccion"
import type { IdeaDeBanco } from "@/lib/ideas/mazo"
import type { PropuestaDeIdea } from "@/lib/proveedores/anthropic"
import { cn } from "@/lib/utils"
import { BusquedaDeIdeas } from "./busqueda-de-ideas"
import { CartaDeIdea } from "./carta-de-idea"
import { DescartarIdea } from "./descartar-idea"
import { type AccionesDeEleccion, EleccionDeIdeas } from "./eleccion-de-ideas"
import { ElegirAngulo } from "./elegir-angulo"
import { FormatoDeIdea, type FormatoDePieza } from "./formato-de-idea"
import { type IdeaConfirmada, IdeaPropia } from "./idea-propia"

export interface AccionesDelBanco extends AccionesDeEleccion {
  usar: (ideaId: string) => Promise<Resultado>
  quitar: (ideaId: string) => Promise<Resultado>
  descartar: (ideaId: string, motivo: MotivoDeDescarte) => Promise<Resultado>
  proponer: (gancho: string, tema: string) => Promise<Resultado<{ propuesta: PropuestaDeIdea }>>
  crear: (idea: IdeaConfirmada) => Promise<Resultado<{ id: string }>>
  /** "Hacer el carrusel": the idea becomes a LinkedIn carousel at once (design 2026-10-26). */
  hacerCarrusel: (ideaId: string) => Promise<Resultado<{ piezaId: string }>>
  /** The idea's angle (spec 15d), saved in place. */
  cambiarAngulo: (ideaId: string, anguloId: string | null) => Promise<Resultado>
}

type Vista = "mazo" | "buscar" | "propia" | "varias"

interface Mensaje {
  texto: string
  deshacer?: () => void
}

// "Usar esta" with its arrow wrapped inside a 151 px column at the 22 px inset: a tighter inset keeps it whole.
const PAR_DE_BOTONES = "gap-2 px-[18px] whitespace-nowrap"

/**
 * The idea bank: one idea at a time on the tint of its pillar, with "Después" and "Usar esta" as buttons (never only a
 * swipe), a switch to search, and a way to write an idea of her own. `ideas` arrives in the order the deck shows it.
 */
export function BancoDeIdeas({
  ideas,
  pilares,
  acciones,
}: {
  ideas: readonly IdeaDeBanco[]
  pilares: readonly PilarDeEleccion[]
  acciones: AccionesDelBanco
}) {
  const [vista, setVista] = useState<Vista>("mazo")
  // Said "Después" to, in the order she did: they go to the back of the deck.
  const [aplazadas, setAplazadas] = useState<string[]>([])
  // Added to the week from this screen; the page refreshes behind them, but they are not offered again meanwhile.
  const [sumadas, setSumadas] = useState<string[]>([])
  // The idea she opened from the search, or brought back with Deshacer.
  const [frente, setFrente] = useState<string | null>(null)
  // Discarded from this screen; like the added ones they are not offered again while the page refreshes.
  const [descartadas, setDescartadas] = useState<string[]>([])
  // Started or discarded from Elegir varias; Deshacer takes them off this list.
  const [fuera, setFuera] = useState<string[]>([])
  const [enfocarCarta, setEnfocarCarta] = useState(false)
  // The format she chose on each card; an idea she has not touched is a reel, as before.
  const [formatos, setFormatos] = useState<Readonly<Record<string, FormatoDePieza>>>({})
  const carta = useRef<HTMLDivElement>(null)
  const titulo = useRef<HTMLHeadingElement>(null)
  const [mensaje, setMensaje] = useState<Mensaje | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pendiente, empezar] = useTransition()
  const cerrarMensaje = useCallback(() => setMensaje(null), [])

  // Her next idea takes the place of the one she discarded: the screen reader goes with it.
  useEffect(() => {
    if (!enfocarCarta) return
    carta.current?.focus()
    setEnfocarCarta(false)
  }, [enfocarCarta])

  const libres = ideas.filter(
    (idea) =>
      idea.estado === "idea" &&
      !sumadas.includes(idea.id) &&
      !descartadas.includes(idea.id) &&
      !fuera.includes(idea.id),
  )
  const seguidas = libres.filter((idea) => !aplazadas.includes(idea.id))
  const alFinal = aplazadas.flatMap((id) => libres.find((idea) => idea.id === id) ?? [])
  const actual = libres.find((idea) => idea.id === frente) ?? [...seguidas, ...alFinal][0]
  const posicion = actual ? libres.indexOf(actual) + 1 : 0
  const formato: FormatoDePieza = actual ? (formatos[actual.id] ?? "reel") : "reel"
  const combinarCon = actual ? enlaceParaCombinar(actual.id, actual.temasDeTeoria) : null
  const angulosDe = (slug: string) => pilares.find((pilar) => pilar.slug === slug)?.angulos ?? []

  function despues(idea: IdeaDeBanco) {
    setError(null)
    setFrente(null)
    setAplazadas((previas) => [...previas.filter((id) => id !== idea.id), idea.id])
  }

  function usar(idea: IdeaDeBanco) {
    setError(null)
    empezar(async () => {
      const resultado = await acciones.usar(idea.id)
      if (!resultado.ok) {
        setError(resultado.error)
        return
      }
      setSumadas((previas) => [...previas, idea.id])
      setFrente(null)
      setMensaje({ texto: "La sumé a las ideas de la semana.", deshacer: () => deshacer(idea.id) })
    })
  }

  function hacerCarrusel(idea: IdeaDeBanco) {
    setError(null)
    empezar(async () => {
      const resultado = await acciones.hacerCarrusel(idea.id)
      if (!resultado.ok) {
        setError(resultado.error)
        return
      }
      setFuera((previas) => [...previas, idea.id])
      setFrente(null)
      setEnfocarCarta(true)
      setMensaje({ texto: "Escribiendo el carrusel. Te aviso cuando esté." })
    })
  }

  function descartar(idea: IdeaDeBanco, motivo: MotivoDeDescarte) {
    setError(null)
    empezar(async () => {
      const resultado = await acciones.descartar(idea.id, motivo)
      if (!resultado.ok) {
        setError(resultado.error)
        return
      }
      setDescartadas((previas) => [...previas, idea.id])
      setFrente(null)
      setEnfocarCarta(true)
      setMensaje({ texto: "Descarté la idea." })
    })
  }

  function deshacer(ideaId: string) {
    empezar(async () => {
      const resultado = await acciones.quitar(ideaId)
      if (!resultado.ok) {
        setError(resultado.error)
        return
      }
      setSumadas((previas) => previas.filter((id) => id !== ideaId))
      setFrente(ideaId)
    })
  }

  function abrirPropia() {
    setError(null)
    setVista("propia")
  }

  if (vista === "propia") {
    return (
      <>
        <IdeaPropia
          proponer={acciones.proponer}
          crear={acciones.crear}
          pilares={pilares}
          alVolver={() => setVista("mazo")}
          alGuardar={() => {
            setVista("mazo")
            setMensaje({ texto: "Guardé tu idea y la sumé a las ideas de la semana." })
          }}
        />
        {mensaje ? <Aviso mensaje={mensaje.texto} alCerrar={cerrarMensaje} /> : null}
      </>
    )
  }

  const buscando = vista === "buscar"
  // The server gave her nothing free: the engine will. If she used the free ones up here, "Usaste todas" is the truth.
  const bancoVacio = ideas.every((idea) => idea.estado !== "idea")
  return (
    <div data-ancho="pagina" className="grid gap-4">
      <header className="grid gap-1">
        <VolverInteligente />
        <div className="flex items-center justify-between gap-3">
          <h1 ref={titulo} tabIndex={-1} className="text-pantalla outline-none">
            {vista === "varias" ? "Elegir varias" : buscando ? "Buscar ideas" : "Ideas"}
          </h1>
          <div className="flex shrink-0 items-center gap-4">
            {vista === "mazo" ? (
              <Boton variante="callado" tamano="chico" onClick={() => setVista("varias")} className="w-auto">
                Elegir varias
              </Boton>
            ) : null}
            {vista === "varias" ? (
              <Boton variante="callado" tamano="chico" onClick={() => setVista("mazo")} className="w-auto">
                Listo
              </Boton>
            ) : (
              <Boton
                variante="callado"
                tamano="chico"
                onClick={() => setVista(buscando ? "mazo" : "buscar")}
                className="w-auto"
              >
                {buscando ? (
                  "Una a la vez"
                ) : (
                  <>
                    <MagnifyingGlass aria-hidden="true" size={ICONO.medio} />
                    Buscar
                  </>
                )}
              </Boton>
            )}
          </div>
        </div>
      </header>

      {vista === "varias" ? (
        <EleccionDeIdeas
          ideas={libres}
          acciones={acciones}
          alSacar={(ids) => setFuera((previas) => [...previas, ...ids])}
          alDevolver={(ids) => setFuera((previas) => previas.filter((id) => !ids.includes(id)))}
          alEmpezar={() => titulo.current?.focus()}
        />
      ) : buscando ? (
        <BusquedaDeIdeas
          ideas={ideas}
          pilares={pilares}
          sumadas={sumadas}
          alAbrir={(ideaId) => {
            setFrente(ideaId)
            setVista("mazo")
          }}
          alEscribirPropia={abrirPropia}
        />
      ) : actual ? (
        // On a computer the card keeps reading width on the left; its count and Más go to a 20rem column (issue 103).
        <div
          className={cn(
            "grid gap-4",
            PRINCIPAL_Y_PANEL,
            "md:grid-cols-[minmax(0,40rem)_20rem] md:grid-rows-[auto_1fr] md:justify-between md:gap-y-4",
          )}
        >
          <div
            data-testid="idea-cuenta"
            className="flex items-baseline justify-between gap-4 text-meta md:col-start-2 md:row-start-1"
          >
            <span className="font-semibold">{actual.nueva ? "Nuevas de la semana" : null}</span>
            <span className="text-apagado" aria-live="polite">
              Idea {posicion} de {libres.length}
            </span>
          </div>
          <div
            ref={carta}
            tabIndex={-1}
            data-testid="idea-actual"
            className="outline-none md:col-start-1 md:row-span-2 md:row-start-1"
          >
            <CartaDeIdea key={actual.id} idea={actual}>
              {error ? <LineaDeEstado tipo="error" titulo={error} /> : null}
              <ElegirAngulo
                key={`angulo-${actual.id}`}
                ideaId={actual.id}
                angulos={angulosDe(actual.pilar)}
                elegido={actual.angulo ?? null}
                cambiar={acciones.cambiarAngulo}
              />
              <FormatoDeIdea
                elegido={formato}
                alElegir={(elegido) => setFormatos((previos) => ({ ...previos, [actual.id]: elegido }))}
              />
              {/* Side by side at 390 px, one per row at large text; neither label wraps inside its pill. "Hacer el
                  carrusel" is too long to sit beside "Después" at 390 px: one per row then. On a phone the pair floats
                  above the bottom nav while the card scrolls under it (change 28a; globals.css places it). */}
              <div
                data-barra-flotante
                className={cn(
                  "acciones-de-idea -my-2 bg-piedra py-2",
                  formato === "carrusel"
                    ? "grid gap-2"
                    : "grid grid-cols-[repeat(auto-fit,minmax(min(100%,8.5rem),1fr))] gap-2",
                )}
              >
                <HuecoFlotante />
                <Boton variante="secundario" className={PAR_DE_BOTONES} onClick={() => despues(actual)}>
                  Después
                </Boton>
                <Boton
                  className={PAR_DE_BOTONES}
                  cargando={pendiente}
                  icono={<ArrowRight aria-hidden="true" size={ICONO.medio} />}
                  precio={formato === "carrusel" ? textoDePrecio(costoDeAccion({ tipo: "carrusel" })) : undefined}
                  onClick={() => (formato === "carrusel" ? hacerCarrusel(actual) : usar(actual))}
                >
                  {formato === "carrusel" ? "Hacer el carrusel" : "Usar esta"}
                </Boton>
              </div>
            </CartaDeIdea>
          </div>
          {/* Two actions with the card; the rest folds under «Más». */}
          <div data-testid="idea-lateral" className="md:col-start-2 md:row-start-2 md:self-start">
            <MasOpciones forma="linea" titulo="Más">
              <DescartarIdea key={actual.id} ocupada={pendiente} alElegir={(motivo) => descartar(actual, motivo)} />
              {combinarCon ? (
                <Link href={combinarCon} className={clasesDeBoton({ variante: "callado" })}>
                  Combinar con otro tema
                </Link>
              ) : null}
              <BotonIdeaPropia alTocar={abrirPropia} />
            </MasOpciones>
          </div>
        </div>
      ) : bancoVacio ? (
        <div className="grid justify-items-start gap-3 py-1">
          <p className="text-cuerpo font-semibold">
            El motor propone ideas cada domingo a las 20:00. Mientras, sube material a tu Biblioteca.
          </p>
          <Link href="/biblioteca/subir" className={clasesDeBoton({ variante: "secundario", tamano: "chico" })}>
            Subir material
          </Link>
          <BotonIdeaPropia alTocar={abrirPropia} />
        </div>
      ) : (
        // On a computer the quiet button keeps its label's width instead of a 1080px target (issue 103).
        <div className="grid gap-3 py-1 md:justify-items-start">
          <p className="text-cuerpo font-semibold">Usaste todas las ideas del banco. Escribe una idea nueva.</p>
          <BotonIdeaPropia alTocar={abrirPropia} />
        </div>
      )}

      {mensaje ? <Aviso mensaje={mensaje.texto} alCerrar={cerrarMensaje} alDeshacer={mensaje.deshacer} /> : null}
    </div>
  )
}

function BotonIdeaPropia({ alTocar }: { alTocar: () => void }) {
  return (
    <Boton variante="callado" onClick={alTocar}>
      <Plus aria-hidden="true" size={ICONO.medio} />
      Escribir una idea mía
    </Boton>
  )
}
