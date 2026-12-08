"use client"

import { ArrowRight, CaretLeft } from "@phosphor-icons/react"
import { useRef, useState, useTransition } from "react"
import { BorradorRecuperado } from "@/components/borrador-recuperado"
import { Boton } from "@/components/ui/boton"
import { Casilla } from "@/components/ui/casilla"
import { Eleccion, FilaConValor } from "@/components/ui/filas"
import { Grupo } from "@/components/ui/grupo"
import { ICONO } from "@/components/ui/icono"
import { LineaDeEstado } from "@/components/ui/linea-de-estado"
import { CLASES_DE_VOLVER } from "@/components/ui/volver"
import { useBorrador } from "@/components/use-borrador"
import type { Resultado } from "@/lib/acciones/resultado"
import { costoDeAccion, textoDePrecio } from "@/lib/dominio/costo-de-accion"
import { type PilarDeEleccion, porRed } from "@/lib/dominio/pilares"
import { type Alerta, etiquetaDeAlerta, TIPOS_DE_ALERTA } from "@/lib/dominio/revision"
import type { PropuestaDeIdea } from "@/lib/proveedores/anthropic"

export const FORMATOS = ["Mito o realidad", "Tres señales", "Pregunta de la audiencia"]

const DESCRIPCION_DE_ALERTA: Record<(typeof TIPOS_DE_ALERTA)[number], string> = {
  "verificar dato": "Hay una cifra o un estudio que confirmar",
  "líneas de ayuda": "Toca violencia, abuso o salud mental",
  "no es terapia": "Roza el diagnóstico o un caso particular",
  nota: "Una indicación para quien escribe el guion",
}

/** What a tip says when Coni turns the alert on herself instead of taking Claude's. */
const TEXTO_POR_DEFECTO: Record<(typeof TIPOS_DE_ALERTA)[number], string> = {
  "verificar dato": "Confirmar las cifras o los estudios antes de usarlos.",
  "líneas de ayuda": "El tema toca violencia, abuso o salud mental: la publicación lleva las líneas de ayuda de Chile.",
  "no es terapia": "Mantener el encuadre educativo, sin diagnósticos ni consejos para casos particulares.",
  nota: "Idea propia de Coni.",
}

export interface IdeaConfirmada {
  gancho: string
  tema: string
  formato: string
  pilar: string
  /** The slug of her angle, or null. */
  angulo: string | null
  alertas: Alerta[]
}

interface PropiedadesDeIdeaPropia {
  proponer: (gancho: string, tema: string) => Promise<Resultado<{ propuesta: PropuestaDeIdea }>>
  crear: (idea: IdeaConfirmada) => Promise<Resultado<{ id: string }>>
  /** The active pillars, in order: the only ones she can file an idea under. */
  pilares: readonly PilarDeEleccion[]
  alGuardar: () => void
  alVolver: () => void
}

type Paso = "escribir" | "confirmar"

export function IdeaPropia({ proponer, crear, pilares, alGuardar, alVolver }: PropiedadesDeIdeaPropia) {
  const [paso, setPaso] = useState<Paso>("escribir")
  const [gancho, setGancho] = useState("")
  const [tema, setTema] = useState("")
  const [pilar, setPilar] = useState<string | null>(null)
  const [angulo, setAngulo] = useState<string | null>(null)
  const [formato, setFormato] = useState(FORMATOS[0] ?? "")
  const [alertas, setAlertas] = useState<Partial<Record<(typeof TIPOS_DE_ALERTA)[number], string>>>({})
  const [error, setError] = useState<string | null>(null)
  const [pendiente, empezar] = useTransition()
  const cajaDelGancho = useRef<HTMLTextAreaElement>(null)
  const cajaDelTema = useRef<HTMLTextAreaElement>(null)
  // A create form: "nuevo" clears on a saved idea, so the next one starts empty.
  const borradorDelGancho = useBorrador({
    campo: "idea-propia-gancho",
    id: "nuevo",
    valor: gancho,
    guardado: "",
    caja: cajaDelGancho,
  })
  const borradorDelTema = useBorrador({
    campo: "idea-propia-tema",
    id: "nuevo",
    valor: tema,
    guardado: "",
    caja: cajaDelTema,
  })

  const listaParaProponer = gancho.trim() !== ""

  function pedirPropuesta() {
    setError(null)
    empezar(async () => {
      const resultado = await proponer(gancho.trim(), tema.trim())
      if (!resultado.ok) {
        setError(resultado.error)
        return
      }
      const { propuesta } = resultado
      setPilar(propuesta.pilar)
      setAngulo(propuesta.angulo)
      setFormato(propuesta.formato)
      setAlertas(Object.fromEntries(propuesta.alertas.map((alerta) => [alerta.tipo, alerta.texto])))
      setPaso("confirmar")
    })
  }

  function alternarAlerta(tipo: (typeof TIPOS_DE_ALERTA)[number], puesta: boolean) {
    setAlertas((actuales) => {
      const { [tipo]: _quitada, ...resto } = actuales
      return puesta ? { ...resto, [tipo]: actuales[tipo] ?? TEXTO_POR_DEFECTO[tipo] } : resto
    })
  }

  // A new pillar keeps no angle of the old one: she picks again, or keeps «Sin ángulo».
  function elegirPilar(slug: string) {
    if (slug === pilar) return
    setPilar(slug)
    setAngulo(null)
  }

  const angulosDelElegido = pilares.find((candidato) => candidato.slug === pilar)?.angulos ?? []

  function guardar() {
    if (pilar === null || pendiente) return
    setError(null)
    empezar(async () => {
      const resultado = await crear({
        gancho: gancho.trim(),
        tema: tema.trim(),
        formato,
        pilar,
        angulo,
        alertas: TIPOS_DE_ALERTA.flatMap((tipo) => {
          const texto = alertas[tipo]
          return texto === undefined ? [] : [{ tipo, texto }]
        }),
      })
      if (!resultado.ok) {
        setError(resultado.error)
        return
      }
      // Plain limpiar: both boxes are off screen on the confirmation step, nothing can change while it saves.
      borradorDelGancho.limpiar()
      borradorDelTema.limpiar()
      alGuardar()
    })
  }

  const formatos = FORMATOS.includes(formato) ? FORMATOS : [...FORMATOS, formato]

  return (
    <div className="grid gap-4">
      <button type="button" onClick={alVolver} className={CLASES_DE_VOLVER}>
        <CaretLeft aria-hidden="true" size={ICONO.medio} />
        Volver a las ideas
      </button>
      <h1 className="text-pantalla text-balance">Tu idea</h1>

      {paso === "escribir" ? (
        <div className="grid gap-4">
          <div className="grid gap-2">
            <label className="text-meta font-semibold" htmlFor="idea-gancho">
              Tu idea
            </label>
            {borradorDelGancho.recuperado ? (
              <BorradorRecuperado
                recuperado={borradorDelGancho.recuperado}
                alUsar={() => setGancho(borradorDelGancho.usar())}
                alDescartar={borradorDelGancho.descartar}
              />
            ) : null}
            <textarea
              ref={cajaDelGancho}
              id="idea-gancho"
              value={gancho}
              onChange={(evento) => setGancho(evento.target.value)}
              aria-describedby="idea-gancho-ayuda"
              maxLength={220}
              className="campo min-h-24 text-cuerpo font-normal text-tinta"
            />
            <p id="idea-gancho-ayuda" className="text-meta text-apagado">
              La frase con que abrirías el reel, como la dirías tú.
            </p>
          </div>
          {borradorDelTema.recuperado ? (
            <BorradorRecuperado
              recuperado={borradorDelTema.recuperado}
              alUsar={() => setTema(borradorDelTema.usar())}
              alDescartar={borradorDelTema.descartar}
            />
          ) : null}
          <label className="grid gap-2 text-meta font-semibold" htmlFor="idea-tema">
            De qué trata (si quieres)
            <textarea
              ref={cajaDelTema}
              id="idea-tema"
              value={tema}
              onChange={(evento) => setTema(evento.target.value)}
              maxLength={600}
              className="campo min-h-24 text-cuerpo font-normal text-tinta"
            />
          </label>
          {error ? <LineaDeEstado tipo="error" titulo={error} /> : null}
          <Boton
            deshabilitado={!listaParaProponer}
            cargando={pendiente}
            icono={<ArrowRight aria-hidden="true" size={ICONO.medio} />}
            precio={textoDePrecio(costoDeAccion({ tipo: "clasificar" }))}
            onClick={pedirPropuesta}
          >
            Proponer pilar y alertas
          </Boton>
          {error ? (
            <Boton variante="callado" onClick={() => setPaso("confirmar")}>
              Elegir yo el pilar
            </Boton>
          ) : null}
          {!listaParaProponer ? <p className="text-meta text-apagado">Escribe tu idea primero.</p> : null}
        </div>
      ) : (
        <div className="grid gap-6">
          <p className="text-cuerpo font-semibold">{gancho.trim()}</p>
          <p className="text-cuerpo text-apagado">Esto propongo. Corrígelo si no calza.</p>

          <fieldset className="elecciones grid">
            <legend className="mb-1 text-meta font-semibold">Pilar</legend>
            {porRed(pilares).map((grupo) => (
              <fieldset key={grupo.red ?? "sin-red"} className="grid">
                <legend className="mt-2 text-meta text-apagado">{grupo.etiqueta}</legend>
                {grupo.pilares.map((candidato) => (
                  <Eleccion
                    key={candidato.slug}
                    nombre="pilar"
                    valor={candidato.slug}
                    elegido={pilar === candidato.slug}
                    etiqueta={candidato.nombre}
                    alElegir={() => elegirPilar(candidato.slug)}
                  />
                ))}
              </fieldset>
            ))}
          </fieldset>

          {angulosDelElegido.length > 0 ? (
            <fieldset className="elecciones grid">
              <legend className="mb-1 text-meta font-semibold">Ángulo</legend>
              {angulosDelElegido.map((opcion) => (
                <Eleccion
                  key={opcion.slug}
                  nombre="angulo"
                  valor={opcion.slug}
                  elegido={angulo === opcion.slug}
                  etiqueta={opcion.nombre}
                  alElegir={() => setAngulo(opcion.slug)}
                />
              ))}
              <Eleccion
                nombre="angulo"
                valor=""
                elegido={angulo === null}
                etiqueta="Sin ángulo"
                alElegir={() => setAngulo(null)}
              />
            </fieldset>
          ) : null}

          <Grupo>
            <FilaConValor
              etiqueta="Formato"
              valor={formato}
              opciones={formatos.map((opcion) => ({ valor: opcion, etiqueta: opcion }))}
              alCambiar={setFormato}
            />
          </Grupo>

          <fieldset className="grid">
            <legend className="mb-1 text-meta font-semibold">Alertas para el guion</legend>
            {TIPOS_DE_ALERTA.map((tipo) => (
              <Casilla
                key={tipo}
                etiqueta={etiquetaDeAlerta(tipo)}
                detalle={alertas[tipo] ?? DESCRIPCION_DE_ALERTA[tipo]}
                marcada={alertas[tipo] !== undefined}
                alCambiar={(puesta) => alternarAlerta(tipo, puesta)}
              />
            ))}
          </fieldset>

          {error ? <LineaDeEstado tipo="error" titulo={error} /> : null}
          <Boton
            deshabilitado={pilar === null}
            cargando={pendiente}
            icono={<ArrowRight aria-hidden="true" size={ICONO.medio} />}
            onClick={guardar}
          >
            Guardar idea
          </Boton>
          {pilar === null ? <p className="text-meta text-apagado">Elige el pilar para guardarla.</p> : null}
        </div>
      )}
    </div>
  )
}
